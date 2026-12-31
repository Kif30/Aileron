"""Public ATS platform connectors."""

from __future__ import annotations

import asyncio
from urllib.parse import urlparse

from app.connectors.ats_detect import detect_ats
from app.connectors.base import BaseConnector, ConnectorResult, NormalizedJob, fetch_with_retries
from app.normalize import (
    canonicalize_url,
    infer_education,
    infer_experience,
    infer_salary,
    infer_workplace,
    parse_posted,
    plain_text,
    sanitize_job_html,
    split_required_preferred_skills,
)


def _enrich_job(
    *,
    source_id: str,
    title: str,
    company: str,
    url: str,
    apply_url: str = "",
    location: str = "",
    workplace_explicit: str = "",
    employment_type: str = "",
    description_raw: str = "",
    salary_explicit: str = "",
    posted_at=None,
    updated_at_source=None,
    ats: str = "",
    original_source: str = "",
) -> NormalizedJob:
    desc_html = sanitize_job_html(description_raw)
    desc_flat = plain_text(desc_html)
    clean_url = canonicalize_url(url)
    clean_apply = canonicalize_url(apply_url or url)
    req_skills, pref_skills = split_required_preferred_skills(title, desc_html)
    return NormalizedJob(
        source_id=str(source_id),
        title=title.strip()[:300],
        company=company.strip()[:180],
        url=clean_url,
        apply_url=clean_apply,
        location=(location or "").strip()[:300],
        workplace_type=infer_workplace(location, desc_flat, workplace_explicit),
        employment_type=(employment_type or "").strip()[:100],
        experience_requirements=infer_experience(desc_flat, title),
        description=desc_html,
        required_skills=req_skills,
        preferred_skills=pref_skills,
        education_requirements=infer_education(desc_flat),
        salary=infer_salary(desc_flat, salary_explicit),
        posted_at=posted_at,
        updated_at_source=updated_at_source,
        ats=ats,
        original_source=original_source,
    )


class GreenhouseConnector(BaseConnector):
    name = "greenhouse"
    display_name = "Greenhouse"
    status = "public_api_supported"

    async def fetch(self, company_name: str, careers_url: str, token: str = "") -> ConnectorResult:
        tok = token or detect_ats(careers_url)[1]
        if not tok:
            raise RuntimeError(f"Could not extract Greenhouse board token from {careers_url}")
        endpoint = f"https://boards-api.greenhouse.io/v1/boards/{tok}/jobs?content=true"
        resp, retries = await fetch_with_retries("GET", endpoint)
        data = resp.json()
        items = data.get("jobs", []) if isinstance(data, dict) else []
        jobs: list[NormalizedJob] = []
        for j in items:
            title = j.get("title") or ""
            link = j.get("absolute_url") or ""
            if not title or not link:
                continue
            loc = (j.get("location") or {}).get("name") or ""
            meta = j.get("metadata") or []
            emp = ""
            if isinstance(meta, dict):
                emp = meta.get("employment_type") or ""
            elif isinstance(meta, list):
                for m in meta:
                    if isinstance(m, dict) and "type" in str(m.get("name", "")).lower():
                        emp = str(m.get("value") or "")
                        break
            jobs.append(
                _enrich_job(
                    source_id=f"gh:{tok}:{j.get('id') or link}",
                    title=title,
                    company=company_name,
                    url=link,
                    apply_url=link,
                    location=loc,
                    employment_type=emp,
                    description_raw=j.get("content") or "",
                    posted_at=parse_posted(j.get("first_published") or j.get("updated_at")),
                    updated_at_source=parse_posted(j.get("updated_at")),
                    ats="greenhouse",
                    original_source=endpoint,
                )
            )
        return ConnectorResult(jobs=jobs, ats="greenhouse", method="greenhouse_api", retries=retries)


class LeverConnector(BaseConnector):
    name = "lever"
    display_name = "Lever"
    status = "public_api_supported"

    async def fetch(self, company_name: str, careers_url: str, token: str = "") -> ConnectorResult:
        tok = token or detect_ats(careers_url)[1]
        if not tok:
            raise RuntimeError(f"Could not extract Lever board token from {careers_url}")
        host = urlparse(careers_url).hostname or ""
        api_host = "api.eu.lever.co" if "eu.lever.co" in host else "api.lever.co"
        endpoint = f"https://{api_host}/v0/postings/{tok}?mode=json"
        resp, retries = await fetch_with_retries("GET", endpoint)
        items = resp.json() if isinstance(resp.json(), list) else []
        jobs: list[NormalizedJob] = []
        for j in items:
            title = j.get("text") or ""
            link = j.get("hostedUrl") or j.get("applyUrl") or ""
            if not title or not link:
                continue
            cats = j.get("categories") or {}
            loc = cats.get("location") or ""
            salary_obj = j.get("salaryRange") or {}
            salary_str = ""
            if isinstance(salary_obj, dict) and (salary_obj.get("min") or salary_obj.get("max")):
                curr = salary_obj.get("currency", "")
                salary_str = f"{curr} {salary_obj.get('min', '')}-{salary_obj.get('max', '')} {salary_obj.get('interval', '')}".strip()
            desc_parts = [
                j.get("description") or j.get("descriptionPlain") or "",
                "\n".join(
                    f"<h3>{lst.get('text', '')}</h3><ul>{lst.get('content', '')}</ul>"
                    if "<li" not in str(lst.get("content", "")).lower()
                    else f"<h3>{lst.get('text', '')}</h3>{lst.get('content', '')}"
                    for lst in (j.get("lists") or [])
                    if isinstance(lst, dict) and lst.get("content")
                ),
                j.get("additional") or j.get("additionalPlain") or "",
            ]
            desc_html_raw = "\n".join(p for p in desc_parts if p and p.strip())
            jobs.append(
                _enrich_job(
                    source_id=f"lever:{tok}:{j.get('id') or link}",
                    title=title,
                    company=company_name,
                    url=link,
                    apply_url=j.get("applyUrl") or link,
                    location=loc,
                    workplace_explicit=j.get("workplaceType") or "",
                    employment_type=cats.get("commitment") or "",
                    description_raw=desc_html_raw,
                    salary_explicit=salary_str,
                    posted_at=parse_posted(j.get("createdAt")),
                    ats="lever",
                    original_source=endpoint,
                )
            )
        return ConnectorResult(jobs=jobs, ats="lever", method="lever_api", retries=retries)


class AshbyConnector(BaseConnector):
    name = "ashby"
    display_name = "Ashby"
    status = "public_api_supported"

    async def fetch(self, company_name: str, careers_url: str, token: str = "") -> ConnectorResult:
        tok = token or detect_ats(careers_url)[1]
        if not tok:
            raise RuntimeError(f"Could not extract Ashby board token from {careers_url}")
        endpoint = f"https://api.ashbyhq.com/posting-api/job-board/{tok}?includeCompensation=true"
        resp, retries = await fetch_with_retries("GET", endpoint)
        data = resp.json()
        items = data.get("jobs", []) if isinstance(data, dict) else []
        jobs: list[NormalizedJob] = []
        for j in items:
            title = j.get("title") or ""
            job_url = j.get("jobUrl") or j.get("applyUrl") or ""
            if not title or not job_url:
                continue
            comp = j.get("compensation") or {}
            salary_str = ""
            if isinstance(comp, dict):
                salary_str = str(comp.get("compensationTierSummary") or "").strip()
            wp = j.get("workplaceType") or ("Remote" if j.get("isRemote") else "")
            jobs.append(
                _enrich_job(
                    source_id=str(j.get("id") or job_url),
                    title=title,
                    company=company_name,
                    url=job_url,
                    apply_url=j.get("applyUrl") or job_url,
                    location=j.get("location") or "",
                    workplace_explicit=wp,
                    employment_type=j.get("employmentType") or "",
                    description_raw=j.get("descriptionHtml") or j.get("descriptionPlain") or "",
                    salary_explicit=salary_str,
                    posted_at=parse_posted(j.get("publishedAt")),
                    ats="ashby",
                    original_source=endpoint,
                )
            )
        return ConnectorResult(jobs=jobs, ats="ashby", method="ashby_api", retries=retries)


class WorkdayConnector(BaseConnector):
    name = "workday"
    display_name = "Workday"
    status = "public_unauthenticated_api_supported"

    async def fetch(self, company_name: str, careers_url: str, token: str = "") -> ConnectorResult:
        parsed = urlparse(careers_url)
        host = parsed.hostname or ""
        parts = [x for x in parsed.path.split("/") if x]
        if "myworkdayjobs.com" not in host or not parts:
            raise RuntimeError("Workday URL must be a public myworkdayjobs.com board URL.")
        tenant = host.split(".")[0]
        site = parts[-1]
        endpoint = f"{parsed.scheme}://{parsed.netloc}/wday/cxs/{tenant}/{site}/jobs"
        items: list[dict] = []
        offset = 0
        total_retries = 0
        while offset < 500:
            resp, retries = await fetch_with_retries(
                "POST",
                endpoint,
                json_body={"limit": 50, "offset": offset, "searchText": ""},
                headers={"Content-Type": "application/json"},
            )
            total_retries += retries
            data = resp.json()
            batch = data.get("jobPostings", [])
            items.extend(batch)
            total = int(data.get("total", 0))
            if not batch or offset + len(batch) >= total:
                break
            offset += len(batch)
        sem = asyncio.Semaphore(4)

        async def _build_wd_job(j: dict) -> NormalizedJob | None:
            title = j.get("title") or ""
            external = j.get("externalPath") or ""
            link = f"{parsed.scheme}://{parsed.netloc}{external}" if external.startswith("/") else careers_url
            if not title:
                return None
            desc_raw = str(j.get("jobDescription") or "")
            if not desc_raw and external.startswith("/"):
                async with sem:
                    try:
                        det_resp, _ = await fetch_with_retries(
                            "GET",
                            f"{parsed.scheme}://{parsed.netloc}/wday/cxs/{tenant}/{site}{external}",
                            timeout=12.0,
                            max_attempts=1,
                        )
                        info = det_resp.json().get("jobPostingInfo") or {}
                        desc_raw = str(info.get("jobDescription") or "")
                    except Exception:
                        pass
            return _enrich_job(
                source_id=f"wd:{tenant}:{site}:{external or title}",
                title=title,
                company=company_name,
                url=link,
                apply_url=link,
                location=j.get("locationsText") or "",
                description_raw=desc_raw,
                posted_at=parse_posted(j.get("postedOn")),
                ats="workday",
                original_source=endpoint,
            )

        results = await asyncio.gather(*[_build_wd_job(j) for j in items[:150]])
        jobs = [r for r in results if r is not None]
        return ConnectorResult(jobs=jobs, ats="workday", method="workday_cxs", retries=total_retries)


class SmartRecruitersConnector(BaseConnector):
    name = "smartrecruiters"
    display_name = "SmartRecruiters"
    status = "public_api_supported"

    async def fetch(self, company_name: str, careers_url: str, token: str = "") -> ConnectorResult:
        tok = token or detect_ats(careers_url)[1]
        if not tok:
            raise RuntimeError(f"Could not extract SmartRecruiters company identifier from {careers_url}")
        items: list[dict] = []
        endpoint = f"https://api.smartrecruiters.com/v1/companies/{tok}/postings?limit=100"
        total_retries = 0
        offset = 0
        while offset < 300:
            page_url = f"https://api.smartrecruiters.com/v1/companies/{tok}/postings?limit=100&offset={offset}"
            resp, r_cnt = await fetch_with_retries("GET", page_url)
            total_retries += r_cnt
            data = resp.json()
            batch = data.get("content", []) if isinstance(data, dict) else []
            items.extend(batch)
            total_found = int(data.get("totalFound", len(items))) if isinstance(data, dict) else len(items)
            if not batch or offset + len(batch) >= total_found:
                break
            offset += 100
        retries = total_retries
        def _format_sr_sections(secs: dict) -> str:
            ordered = ["jobDescription", "qualifications", "additionalInformation", "companyDescription"]
            parts: list[str] = []
            for key in ordered:
                sec = secs.get(key)
                if isinstance(sec, dict) and str(sec.get("text") or "").strip():
                    sec_title = str(sec.get("title") or key).strip()
                    parts.append(f"<h3>{sec_title}</h3>\n{sec.get('text')}")
            for key, sec in secs.items():
                if key not in ordered and isinstance(sec, dict) and str(sec.get("text") or "").strip():
                    parts.append(f"<h3>{sec.get('title') or key}</h3>\n{sec.get('text')}")
            return "\n".join(parts)

        sem = asyncio.Semaphore(5)

        async def _build_sr_job(j: dict) -> NormalizedJob | None:
            title = j.get("name") or ""
            jid = j.get("id") or ""
            if not title or not jid:
                return None
            loc_obj = j.get("location") or {}
            loc_parts = [loc_obj.get("city"), loc_obj.get("region"), loc_obj.get("country")]
            loc = ", ".join(p for p in loc_parts if p)
            wp = "Remote" if loc_obj.get("remote") else ("Hybrid" if loc_obj.get("hybrid") else "")
            emp = (j.get("typeOfEmployment") or {}).get("label") or ""
            link = f"https://jobs.smartrecruiters.com/{tok}/{jid}"
            desc_raw = ""
            if isinstance(j.get("jobAd"), dict):
                secs = j["jobAd"].get("sections") or {}
                desc_raw = _format_sr_sections(secs) if isinstance(secs, dict) else str(secs)
            # Fetch detail endpoint politely for ALL postings omitting descriptions (removed idx < 40 cap!)
            if not desc_raw:
                async with sem:
                    try:
                        det_resp, _ = await fetch_with_retries(
                            "GET",
                            f"https://api.smartrecruiters.com/v1/companies/{tok}/postings/{jid}",
                            timeout=12.0,
                            max_attempts=1,
                        )
                        secs = (det_resp.json().get("jobAd") or {}).get("sections") or {}
                        if isinstance(secs, dict):
                            desc_raw = _format_sr_sections(secs)
                    except Exception:
                        pass
            return _enrich_job(
                source_id=f"sr:{tok}:{jid}",
                title=title,
                company=company_name,
                url=link,
                apply_url=link,
                location=loc,
                workplace_explicit=wp,
                employment_type=emp,
                description_raw=desc_raw,
                posted_at=parse_posted(j.get("releasedDate")),
                ats="smartrecruiters",
                original_source=endpoint,
            )

        results = await asyncio.gather(*[_build_sr_job(j) for j in items])
        jobs = [r for r in results if r is not None]
        return ConnectorResult(jobs=jobs, ats="smartrecruiters", method="smartrecruiters_api", retries=retries)


class RecruiteeConnector(BaseConnector):
    name = "recruitee"
    display_name = "Recruitee"
    status = "public_api_supported"

    async def fetch(self, company_name: str, careers_url: str, token: str = "") -> ConnectorResult:
        tok = token or detect_ats(careers_url)[1]
        if not tok:
            raise RuntimeError(f"Could not extract Recruitee subdomain from {careers_url}")
        endpoint = f"https://{tok}.recruitee.com/api/offers/"
        resp, retries = await fetch_with_retries("GET", endpoint)
        data = resp.json()
        items = data.get("offers", []) if isinstance(data, dict) else []
        jobs: list[NormalizedJob] = []
        for j in items:
            if j.get("status") and j.get("status") != "published":
                continue
            title = j.get("title") or ""
            link = j.get("careers_url") or j.get("careers_apply_url") or ""
            if not title or not link:
                continue
            loc = j.get("location") or ", ".join(p for p in [j.get("city"), j.get("country")] if p)
            wp = "Remote" if j.get("remote") else ("Hybrid" if j.get("hybrid") else "")
            desc_parts = []
            if j.get("description"):
                desc_parts.append(f"<h3>Job Description</h3>\n{j['description']}")
            if j.get("requirements"):
                desc_parts.append(f"<h3>Requirements</h3>\n{j['requirements']}")
            if j.get("benefits"):
                desc_parts.append(f"<h3>Benefits</h3>\n{j['benefits']}")
            jobs.append(
                _enrich_job(
                    source_id=f"recruitee:{tok}:{j.get('id') or link}",
                    title=title,
                    company=company_name,
                    url=link,
                    apply_url=j.get("careers_apply_url") or link,
                    location=loc,
                    workplace_explicit=wp,
                    employment_type=j.get("employment_type_code") or "",
                    description_raw="\n".join(desc_parts),
                    posted_at=parse_posted(j.get("published_at") or j.get("created_at")),
                    ats="recruitee",
                    original_source=endpoint,
                )
            )
        return ConnectorResult(jobs=jobs, ats="recruitee", method="recruitee_api", retries=retries)


class BreezyHRConnector(BaseConnector):
    name = "breezyhr"
    display_name = "Breezy HR"
    status = "public_api_supported"

    async def fetch(self, company_name: str, careers_url: str, token: str = "") -> ConnectorResult:
        tok = token or detect_ats(careers_url)[1]
        if not tok:
            raise RuntimeError(f"Could not extract Breezy HR subdomain from {careers_url}")
        endpoint = f"https://{tok}.breezy.hr/json"
        resp, retries = await fetch_with_retries("GET", endpoint)
        items = resp.json() if isinstance(resp.json(), list) else []
        jobs: list[NormalizedJob] = []
        for j in items:
            title = j.get("name") or ""
            link = j.get("url") or ""
            if not title or not link:
                continue
            loc_obj = j.get("location") or {}
            loc = loc_obj.get("name") or "" if isinstance(loc_obj, dict) else str(loc_obj)
            wp = "Remote" if isinstance(loc_obj, dict) and loc_obj.get("is_remote") else ""
            emp = (j.get("type") or {}).get("name") or "" if isinstance(j.get("type"), dict) else ""
            jobs.append(
                _enrich_job(
                    source_id=f"breezy:{tok}:{j.get('id') or link}",
                    title=title,
                    company=company_name,
                    url=link,
                    apply_url=link,
                    location=loc,
                    workplace_explicit=wp,
                    employment_type=emp,
                    description_raw=j.get("description") or "",
                    salary_explicit=str(j.get("salary") or ""),
                    posted_at=parse_posted(j.get("published_date")),
                    ats="breezyhr",
                    original_source=endpoint,
                )
            )
        return ConnectorResult(jobs=jobs, ats="breezyhr", method="breezyhr_json", retries=retries)


class WorkableConnector(BaseConnector):
    name = "workable"
    display_name = "Workable"
    status = "public_api_supported"

    async def fetch(self, company_name: str, careers_url: str, token: str = "") -> ConnectorResult:
        tok = token or detect_ats(careers_url)[1]
        if not tok:
            raise RuntimeError(f"Could not extract Workable account slug from {careers_url}")
        endpoint = f"https://apply.workable.com/api/v3/accounts/{tok}/jobs"
        resp, retries = await fetch_with_retries(
            "POST",
            endpoint,
            json_body={"query": "", "location": [], "department": [], "worktype": [], "remote": []},
            headers={"Content-Type": "application/json"},
        )
        data = resp.json()
        items = data.get("results", []) if isinstance(data, dict) else []
        sem = asyncio.Semaphore(4)

        async def _build_wk_job(j: dict) -> NormalizedJob | None:
            title = j.get("title") or ""
            shortcode = j.get("shortcode") or ""
            link = f"https://apply.workable.com/{tok}/j/{shortcode}/" if shortcode else careers_url
            if not title:
                return None
            loc_obj = j.get("location") or {}
            loc_parts = [loc_obj.get("city"), loc_obj.get("region"), loc_obj.get("country")]
            loc = ", ".join(p for p in loc_parts if p)
            wp = "Remote" if j.get("remote") or j.get("workplace") == "remote" else str(j.get("workplace") or "")
            desc_parts: list[str] = []
            if j.get("description"):
                desc_parts.append(str(j["description"]))
            if not desc_parts and shortcode:
                async with sem:
                    try:
                        det_resp, _ = await fetch_with_retries(
                            "GET",
                            f"https://apply.workable.com/api/v2/accounts/{tok}/jobs/{shortcode}",
                            timeout=12.0,
                            max_attempts=1,
                        )
                        det = det_resp.json()
                        if det.get("description"):
                            desc_parts.append(f"<h3>Job Description</h3>\n{det['description']}")
                        if det.get("requirements"):
                            desc_parts.append(f"<h3>Requirements</h3>\n{det['requirements']}")
                        if det.get("benefits"):
                            desc_parts.append(f"<h3>Benefits</h3>\n{det['benefits']}")
                    except Exception:
                        pass
            return _enrich_job(
                source_id=f"workable:{tok}:{shortcode or j.get('id') or link}",
                title=title,
                company=company_name,
                url=link,
                apply_url=link,
                location=loc,
                workplace_explicit=wp,
                employment_type=j.get("type") or "",
                description_raw="\n".join(desc_parts),
                posted_at=parse_posted(j.get("published")),
                ats="workable",
                original_source=endpoint,
            )

        results = await asyncio.gather(*[_build_wk_job(j) for j in items])
        jobs = [r for r in results if r is not None]
        return ConnectorResult(jobs=jobs, ats="workable", method="workable_api", retries=retries)


class UnsupportedATSConnector(BaseConnector):
    """Explicit placeholder for ATS platforms lacking stable unauthenticated public APIs."""

    def __init__(self, name: str, display_name: str, reason: str):
        self.name = name
        self.display_name = display_name
        self.status = "unsupported_without_public_feed"
        self.reason = reason

    async def fetch(self, company_name: str, careers_url: str, token: str = "") -> ConnectorResult:
        raise RuntimeError(self.reason)
