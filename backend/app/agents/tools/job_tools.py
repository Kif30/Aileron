"""Job discovery & company scanning tools for the JobPilot AI Agent."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select

from app.agents.tool_registry import registry
from app.classification import classify_job
from app.db import Company, Job, Resume, Session, Candidate
from app.discovery import discover_new_companies, verify_company_source
from app.matching import compute_job_match
from app.preferences import DEFAULT_PREFERENCES


def _get_resume_skills(db, resume_id: int | None = None) -> tuple[list[str], str, int | None, str]:
    if resume_id:
        r = db.get(Resume, int(resume_id))
        if r:
            return r.skills or [], r.summary or "", r.id, r.name
    def_r = db.scalar(select(Resume).where(Resume.is_default.is_(True)).limit(1))
    if def_r:
        return def_r.skills or [], def_r.summary or "", def_r.id, def_r.name
    cand = db.get(Candidate, 1)
    return (cand.skills if cand else []), (cand.summary if cand else ""), None, (cand.source_resume if cand else "Profile")


def search_jobs(query: str = "", location: str = "", mode: str = "all", resume_id: int | None = None, limit: int = 8) -> dict[str, Any]:
    with Session() as db:
        skills, summary, rid, rname = _get_resume_skills(db, resume_id)
        rows = db.scalars(select(Job).where(Job.active == True)).all()  # noqa: E712
        ql = (query or "").strip().lower()
        ll = (location or "").strip().lower()
        matched = []
        for j in rows:
            cat = j.job_category or classify_job(j.title, j.description)
            if mode in ("technical", "non_technical") and cat != mode:
                continue
            if ql and ql not in f"{j.title} {j.company} {j.location} {j.description[:2000]}".lower():
                continue
            if ll and ll not in (j.location or "").lower():
                continue
            m = compute_job_match(j, skills, summary, DEFAULT_PREFERENCES, mode=mode, resume_id=rid, resume_name=rname)
            matched.append({
                "id": j.id,
                "title": j.title,
                "company": j.company,
                "location": j.location,
                "workplace_type": j.workplace_type,
                "job_category": cat,
                "ats": j.ats,
                "url": j.url,
                "apply_url": j.apply_url or j.url,
                "score": m["score"],
                "matched_skills": m["matched_skills"][:6],
                "missing_skills": m["missing_required_skills"][:4],
                "explanation": m["explanation"],
            })
        matched.sort(key=lambda x: x["score"], reverse=True)
        return {
            "total_found": len(matched),
            "mode": mode,
            "resume_used": rname,
            "jobs": matched[: max(1, min(int(limit or 8), 20))],
        }


def filter_jobs(mode: str = "all", workplace: str = "", ats: str = "", min_score: int = 0, resume_id: int | None = None, limit: int = 8) -> dict[str, Any]:
    with Session() as db:
        skills, summary, rid, rname = _get_resume_skills(db, resume_id)
        rows = db.scalars(select(Job).where(Job.active == True)).all()  # noqa: E712
        wl = (workplace or "").lower()
        al = (ats or "").lower()
        out = []
        for j in rows:
            cat = j.job_category or classify_job(j.title, j.description)
            if mode in ("technical", "non_technical") and cat != mode:
                continue
            if wl and wl not in f"{j.workplace_type} {j.location}".lower():
                continue
            if al and al != (j.ats or "").lower():
                continue
            m = compute_job_match(j, skills, summary, DEFAULT_PREFERENCES, mode=mode, resume_id=rid, resume_name=rname)
            if m["score"] < int(min_score or 0):
                continue
            out.append({"id": j.id, "title": j.title, "company": j.company, "location": j.location, "score": m["score"], "url": j.url, "job_category": cat})
        out.sort(key=lambda x: x["score"], reverse=True)
        return {"total_found": len(out), "jobs": out[: max(1, min(int(limit or 8), 20))]}


async def discover_companies(limit: int = 6) -> dict[str, Any]:
    return await discover_new_companies(limit=max(1, min(int(limit or 6), 15)), verify=True)


async def verify_company(company_id: int) -> dict[str, Any]:
    with Session() as db:
        c = db.get(Company, int(company_id))
        if not c:
            return {"error": f"Company #{company_id} not found"}
        name, url, site, ats = c.name, c.careers_url, c.official_website, c.ats
    check = await verify_company_source(name, url, official_website=site, ats_hint=ats)
    with Session() as db:
        c = db.get(Company, int(company_id))
        c.verification = check["verification"]
        c.ats = check["ats"]
        c.evidence = check["evidence"]
        c.integration_health = check["integration_health"]
        c.last_error = check["error"]
        db.commit()
    return check


async def scan_company(company_id: int) -> dict[str, Any]:
    from app.main import scan
    return await scan(company_ids=[int(company_id)])


async def scan_all_companies() -> dict[str, Any]:
    from app.main import scan
    return await scan()


async def retry_failed_scans() -> dict[str, Any]:
    from app.main import retry_failed_sources
    return await retry_failed_sources()


def register_job_tools() -> None:
    registry.register("search_jobs", "Search and rank active job postings against the active resume.", "job_discovery", search_jobs, optional_args=["query", "location", "mode", "resume_id", "limit"])
    registry.register("filter_jobs", "Filter jobs by category mode, workplace type, ATS provider, and minimum match score.", "job_discovery", filter_jobs, optional_args=["mode", "workplace", "ats", "min_score", "resume_id", "limit"])
    registry.register("discover_companies", "Discover new companies from public ATS directories & verify their career pages.", "job_discovery", discover_companies, optional_args=["limit"], is_async=True)
    registry.register("verify_company", "Verify a company's official career page and ATS accessibility.", "job_discovery", verify_company, required_args=["company_id"], is_async=True)
    registry.register("scan_company", "Scan a single verified company's career board for open jobs.", "job_discovery", scan_company, required_args=["company_id"], is_async=True)
    registry.register("scan_all_companies", "Scan all verified company career boards for new/updated/closed postings.", "job_discovery", scan_all_companies, is_async=True)
    registry.register("retry_failed_scans", "Retry scanning all failed or errored company sources.", "job_discovery", retry_failed_scans, is_async=True)
