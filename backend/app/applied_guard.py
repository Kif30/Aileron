"""Backend/DB-level applied-job exclusion and confidence-based cross-source deduplication.

Guarantees:
1. Any vacancy marked as Applied (or Assessment, Interview Scheduled, Interview Completed,
   Offer, Rejected, Withdrawn) is suppressed from Discover Jobs, Best Matches, All Jobs,
   AI Matches, Overview recommendations, discovery results, and new-job notifications.
2. Cross-source duplicates (e.g., official careers site + Greenhouse + Lever + portal)
   are suppressed using canonical domain, ATS requisition ID, canonical URL, normalized
   title/location/employment type, and description fingerprint / token overlap.
3. Genuinely DIFFERENT vacancies at the same company with the same title (different
   requisition IDs or distinct descriptions) are NEVER wrongly suppressed.
4. Only explicit undo / removal of applied status restores a vacancy to discovery.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import parse_qs, urlparse

from sqlalchemy import select
from sqlalchemy.orm import defer

from app.db import Application, Company, Job, JobSource
from app.normalize import canonicalize_url, extract_domain

APPLIED_STATUSES: frozenset[str] = frozenset({
    "applied",
    "assessment",
    "interview_scheduled",
    "interview_completed",
    "offer",
    "rejected",
    "withdrawn",
})

GENERIC_JOB_HOSTS: frozenset[str] = frozenset({
    "greenhouse.io",
    "boards.greenhouse.io",
    "job-boards.greenhouse.io",
    "job-boards.eu.greenhouse.io",
    "lever.co",
    "jobs.lever.co",
    "jobs.eu.lever.co",
    "ashbyhq.com",
    "jobs.ashbyhq.com",
    "smartrecruiters.com",
    "jobs.smartrecruiters.com",
    "workable.com",
    "apply.workable.com",
    "recruitee.com",
    "breezy.hr",
    "myworkdayjobs.com",
    "icims.com",
    "remotive.com",
    "remoteok.com",
    "himalayas.app",
    "weworkremotely.com",
    "arbeitnow.com",
    "jobicy.com",
    "linkedin.com",
    "indeed.com",
    "naukri.com",
    "glassdoor.com",
    "wellfound.com",
    "internshala.com",
    "instahyre.com",
    "cutshort.io",
    "foundit.in",
    "hirist.tech",
})

_STOPWORDS = frozenset({
    "the", "and", "for", "with", "that", "this", "from", "will", "your", "you",
    "are", "our", "have", "has", "not", "but", "all", "can", "about", "into",
    "who", "what", "when", "where", "role", "team", "work", "company", "experience",
})


def _norm_text(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def _norm_location(loc: str) -> str:
    t = _norm_text(loc)
    t = re.sub(r"\bbangalore\b", "bengaluru", t)
    t = re.sub(r"\btumkur\b", "tumakuru", t)
    t = re.sub(r"\bgurgaon\b", "gurugram", t)
    t = re.sub(r"\b(?:india|karnataka|ka|in)\b", "", t)
    return re.sub(r"\s+", " ", t).strip()


def _norm_employment(emp: str) -> str:
    t = _norm_text(emp)
    if not t:
        return ""
    if "intern" in t:
        return "internship"
    if "part" in t:
        return "part_time"
    if "contract" in t or "freelance" in t:
        return "contract"
    if "full" in t or "permanent" in t:
        return "full_time"
    return t


def _desc_tokens(desc: str) -> frozenset[str]:
    if not desc or len(desc.strip()) < 100:
        return frozenset()
    words = re.findall(r"[a-z0-9+#]{3,}", desc.lower()[:4000])
    return frozenset(w for w in words if w not in _STOPWORDS)


def _token_jaccard(a: frozenset[str], b: frozenset[str]) -> float:
    if not a or not b:
        return 0.0
    inter = len(a & b)
    if inter == 0:
        return 0.0
    return inter / float(len(a | b))


def _is_generic_host(host: str) -> bool:
    h = (host or "").lower().strip(".")
    if not h:
        return True
    if h in GENERIC_JOB_HOSTS:
        return True
    return any(h.endswith("." + g) for g in GENERIC_JOB_HOSTS)


_REQ_PREFIX_ALIAS = {
    "gh": "gh",
    "greenhouse": "gh",
    "gh_jid": "gh",
    "lever": "lever",
    "ashby": "ashby",
    "ashby_jid": "ashby",
    "sr": "sr",
    "smartrecruiters": "sr",
    "wk": "wk",
    "workable": "wk",
    "recruitee": "recruitee",
    "breezyhr": "breezyhr",
    "workday": "wd",
    "wd": "wd",
}


def extract_requisition_id(source_id: str = "", url: str = "", apply_url: str = "") -> str:
    """Extract a canonically prefixed ATS requisition/job ID when reliably present (never fabricate one)."""
    sid = (source_id or "").strip()
    if sid:
        parts = sid.split(":")
        p0 = parts[0].lower()
        # Known ATS formats: gh:<slug>:<id>, lever:<slug>:<uuid>, ashby:<slug>:<uuid>, sr:<slug>:<id>, wk:<slug>:<id>
        if len(parts) >= 3 and p0 in ("gh", "greenhouse", "lever", "ashby", "sr", "smartrecruiters", "wk", "workable", "recruitee", "breezyhr"):
            req = parts[-1].strip().lower()
            if req and len(req) >= 3:
                return f"{_REQ_PREFIX_ALIAS[p0]}:{req}"
        if len(parts) >= 2 and p0 in ("workday", "wd"):
            req = parts[-1].strip().lower()
            if req and len(req) >= 3:
                return f"wd:{req}"

    for raw in (apply_url, url):
        if not raw:
            continue
        try:
            p = urlparse(raw)
            qs = {k.lower(): v[0] for k, v in parse_qs(p.query).items() if v}
            for key in ("gh_jid", "ashby_jid", "jobid", "requisitionid", "req_id", "reqid", "jid"):
                if key in qs and qs[key].strip():
                    prefix = _REQ_PREFIX_ALIAS.get(key, key)
                    return f"{prefix}:{qs[key].strip().lower()}"
        except ValueError:
            continue
    return ""


def normalize_company_domain(
    company: str,
    url: str = "",
    apply_url: str = "",
    company_domain_map: dict[str, str] | None = None,
) -> str:
    """Resolve canonical company domain, falling back to normalized company slug."""
    cname_key = _norm_text(company)
    if company_domain_map and cname_key in company_domain_map and company_domain_map[cname_key]:
        return company_domain_map[cname_key]
    for raw in (apply_url, url):
        dom = extract_domain(raw)
        if dom and not _is_generic_host(dom):
            return dom
    return f"company:{cname_key}" if cname_key else ""


def build_company_domain_map(db) -> dict[str, str]:
    rows = db.execute(select(Company.name, Company.domain, Company.official_website)).all()
    out: dict[str, str] = {}
    for name, domain, website in rows:
        key = _norm_text(name)
        dom = (domain or "").strip().lower() or extract_domain(website or "")
        if key and dom:
            out[key] = dom[4:] if dom.startswith("www.") else dom
    return out


@dataclass
class _AppliedSignature:
    job_id: int
    company_domain: str
    norm_title: str
    norm_location: str
    norm_employment: str
    req_id: str
    fingerprint: str
    desc_tokens: frozenset[str]


@dataclass
class AppliedIndex:
    exact_job_ids: set[int] = field(default_factory=set)
    exact_source_ids: set[str] = field(default_factory=set)
    canonical_urls: set[str] = field(default_factory=set)
    domain_req_keys: set[tuple[str, str]] = field(default_factory=set)
    domain_fp_keys: set[tuple[str, str]] = field(default_factory=set)
    signatures_by_domain_title: dict[tuple[str, str], list[_AppliedSignature]] = field(default_factory=dict)
    company_domain_map: dict[str, str] = field(default_factory=dict)

    @property
    def is_empty(self) -> bool:
        return not self.exact_job_ids


def build_applied_index(db) -> AppliedIndex:
    """Build an in-memory index of all applied/post-applied vacancies for fast DB-query exclusion."""
    idx = AppliedIndex()
    app_job_ids = list(
        db.scalars(
            select(Application.job_id).where(Application.status.in_(APPLIED_STATUSES))
        ).all()
    )
    if not app_job_ids:
        return idx

    idx.exact_job_ids = set(app_job_ids)
    idx.company_domain_map = build_company_domain_map(db)

    applied_jobs = db.scalars(select(Job).where(Job.id.in_(idx.exact_job_ids))).all()
    source_rows = db.scalars(select(JobSource).where(JobSource.job_id.in_(idx.exact_job_ids))).all()

    for s in source_rows:
        cu = canonicalize_url(s.source_url)
        if cu:
            idx.canonical_urls.add(cu)

    for j in applied_jobs:
        if j.source_id:
            idx.exact_source_ids.add(j.source_id)
        for u in (j.url, j.apply_url, getattr(j, "canonical_apply_url", ""), j.original_source):
            cu = canonicalize_url(u or "")
            if cu:
                idx.canonical_urls.add(cu)

        dom = (getattr(j, "canonical_domain", "") or "").strip().lower() or normalize_company_domain(
            j.company, j.url, j.apply_url, idx.company_domain_map
        )
        req_id = (getattr(j, "requisition_id", "") or "").strip().lower() or extract_requisition_id(
            j.source_id, j.url, j.apply_url
        )
        if dom and req_id:
            idx.domain_req_keys.add((dom, req_id))
        if dom and j.fingerprint and len((j.description or "").strip()) >= 120:
            idx.domain_fp_keys.add((dom, j.fingerprint))

        sig = _AppliedSignature(
            job_id=j.id,
            company_domain=dom,
            norm_title=_norm_text(j.title),
            norm_location=_norm_location(j.location),
            norm_employment=_norm_employment(j.employment_type),
            req_id=req_id,
            fingerprint=j.fingerprint or "",
            desc_tokens=_desc_tokens(j.description or ""),
        )
        if dom and sig.norm_title:
            idx.signatures_by_domain_title.setdefault((dom, sig.norm_title), []).append(sig)

    return idx


def _match_against_index(
    idx: AppliedIndex,
    *,
    job_id: int | None = None,
    source_id: str = "",
    title: str = "",
    company: str = "",
    location: str = "",
    employment_type: str = "",
    url: str = "",
    apply_url: str = "",
    fingerprint: str = "",
    description: str = "",
    req_id: str = "",
    canonical_domain: str = "",
) -> tuple[bool, str]:
    if idx.is_empty:
        return False, ""

    # 1. Exact job_id
    if job_id is not None and job_id in idx.exact_job_ids:
        return True, "exact_job_id"

    # 2. Exact source_id
    if source_id and source_id in idx.exact_source_ids:
        return True, "exact_source_id"

    # 3. Canonical URL / apply URL match
    for raw_u in (url, apply_url):
        cu = canonicalize_url(raw_u or "")
        if cu and cu in idx.canonical_urls:
            return True, "canonical_url"

    dom = (canonical_domain or "").strip().lower() or normalize_company_domain(
        company, url, apply_url, idx.company_domain_map
    )
    eff_req = (req_id or "").strip().lower() or extract_requisition_id(source_id, url, apply_url)

    # 4. Same company domain + same ATS requisition ID (strongest cross-source key)
    if dom and eff_req and (dom, eff_req) in idx.domain_req_keys:
        return True, "domain_requisition_id"

    # 5. Check confidence-based title/location/employment/description matching
    norm_t = _norm_text(title)
    candidates = idx.signatures_by_domain_title.get((dom, norm_t), []) if (dom and norm_t) else []
    if candidates:
        norm_l = _norm_location(location)
        norm_e = _norm_employment(employment_type)
        cand_toks = _desc_tokens(description) if description else frozenset()

        for sig in candidates:
            # CRITICAL SAFETY: If BOTH sides have explicit ATS requisition IDs and they DIFFER,
            # this is a genuinely different opening with the same title — NEVER suppress!
            if eff_req and sig.req_id and eff_req != sig.req_id:
                continue

            # Exact description fingerprint match (non-empty descriptions only)
            if fingerprint and sig.fingerprint and fingerprint == sig.fingerprint and (cand_toks or not description):
                return True, "domain_title_fingerprint"

            # Location compatibility check
            loc_match = (
                (not norm_l and not sig.norm_location)
                or (norm_l == sig.norm_location)
                or (norm_l and sig.norm_location and (norm_l in sig.norm_location or sig.norm_location in norm_l))
            )
            if not loc_match:
                continue

            # Employment type compatibility (allow blank on one side)
            emp_match = (not norm_e) or (not sig.norm_employment) or (norm_e == sig.norm_employment)
            if not emp_match:
                continue

            # If both sides have descriptions, require strong overlap so distinct same-title openings stay visible!
            if cand_toks and sig.desc_tokens:
                if _token_jaccard(cand_toks, sig.desc_tokens) >= 0.72:
                    return True, "domain_title_location_description"
                continue

            # If descriptions weren't loaded (fast deferred list query), fall back to fingerprint or exact url/req_id;
            # only match solely on (domain + exact title + exact non-empty location + matching employment) when
            # there is NO conflicting requisition ID and neither side is a generic stub.
            if not description and fingerprint and sig.fingerprint and fingerprint == sig.fingerprint:
                return True, "domain_title_fingerprint"
            if not eff_req and not sig.req_id and norm_l and norm_l == sig.norm_location:
                return True, "domain_title_location"

    # 6. Same domain + identical full fingerprint even if title punctuation changed
    if dom and fingerprint and (dom, fingerprint) in idx.domain_fp_keys:
        return True, "domain_fingerprint"

    return False, ""


def is_job_suppressed(job: Job, idx: AppliedIndex) -> tuple[bool, str]:
    """Check whether a Job ORM instance (even with deferred description) matches any applied vacancy."""
    desc = ""
    try:
        from sqlalchemy import inspect as _sa_inspect
        st = _sa_inspect(job)
        if "description" not in st.unloaded:
            desc = job.description or ""
    except Exception:
        desc = getattr(job, "description", "") or ""
    return _match_against_index(
        idx,
        job_id=job.id,
        source_id=job.source_id or "",
        title=job.title or "",
        company=job.company or "",
        location=job.location or "",
        employment_type=job.employment_type or "",
        url=job.url or "",
        apply_url=job.apply_url or "",
        fingerprint=job.fingerprint or "",
        description=desc,
        req_id=getattr(job, "requisition_id", "") or "",
        canonical_domain=getattr(job, "canonical_domain", "") or "",
    )


def is_candidate_suppressed_by_applied(
    db,
    *,
    source_id: str = "",
    title: str = "",
    company: str = "",
    location: str = "",
    employment_type: str = "",
    url: str = "",
    apply_url: str = "",
    fingerprint: str = "",
    description: str = "",
) -> tuple[bool, str]:
    """Convenience check for ingestion pipelines & notification guards."""
    idx = build_applied_index(db)
    return _match_against_index(
        idx,
        source_id=source_id,
        title=title,
        company=company,
        location=location,
        employment_type=employment_type,
        url=url,
        apply_url=apply_url,
        fingerprint=fingerprint,
        description=description,
    )


def populate_job_dedup_keys(job: Job, company_domain_map: dict[str, str] | None = None) -> None:
    """Populate additive dedup columns on a Job record."""
    job.requisition_id = extract_requisition_id(job.source_id or "", job.url or "", job.apply_url or "")
    job.canonical_domain = normalize_company_domain(
        job.company or "", job.url or "", job.apply_url or "", company_domain_map
    )
    job.canonical_apply_url = canonicalize_url(job.apply_url or job.url or "")
