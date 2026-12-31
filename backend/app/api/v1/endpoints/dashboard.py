"""Fresher-first Dashboard summary & batch reclassification endpoints."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter
from sqlalchemy import func, select
from sqlalchemy.orm import defer

from app.applied_guard import APPLIED_STATUSES, build_applied_index, is_job_suppressed
from app.classification import classify_job
from app.db import Application, Company, Job, Session, utcnow
from app.fresher import (
    classify_fresher_eligibility,
    classify_remote_eligibility,
    detect_company_region,
    parse_salary_lpa,
)

router = APIRouter(prefix="/api", tags=["dashboard"])


@router.post("/jobs/reclassify-fresher")
def reclassify_all_fresher():
    """Classify every stored job for fresher eligibility, remote-India eligibility, and LPA salary."""
    with Session() as db:
        jobs = db.scalars(select(Job)).all()
        fresher_count = 0
        india_remote_count = 0
        worldwide_count = 0
        company_locs: dict[str, list[str]] = {}

        for j in jobs:
            j.job_category = classify_job(j.title, j.description)
            f_cat, is_ff = classify_fresher_eligibility(j.title, j.description, j.experience_requirements)
            j.fresher_category = f_cat
            j.is_fresher_friendly = is_ff
            if is_ff:
                fresher_count += 1

            rem = classify_remote_eligibility(j.location, j.description, j.workplace_type)
            j.remote_eligibility = rem["remote_eligibility"]
            j.eligible_countries = rem["eligible_countries"]
            j.timezone_req = rem["timezone_req"]
            if rem["remote_eligibility"] == "india_eligible" and "remote" in (j.location + " " + j.workplace_type).lower():
                india_remote_count += 1
            elif rem["remote_eligibility"] == "worldwide_remote":
                worldwide_count += 1

            lo, hi, curr = parse_salary_lpa(j.salary)
            j.salary_min_lpa = lo
            j.salary_max_lpa = hi
            j.salary_currency = curr
            company_locs.setdefault(j.company, []).append(j.location or "")

        companies = db.scalars(select(Company)).all()
        for c in companies:
            c.region = detect_company_region(c.name, c.domain, c.official_website, company_locs.get(c.name, []))

        db.commit()
        return {
            "total_jobs": len(jobs),
            "fresher_friendly": fresher_count,
            "india_remote": india_remote_count,
            "worldwide_remote": worldwide_count,
            "companies_updated": len(companies),
        }


@router.get("/dashboard/summary")
def dashboard_summary():
    """Return 100% real database-backed KPIs and curated sections for a 2026 fresher."""
    with Session() as db:
        now = utcnow()
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        all_jobs = db.scalars(select(Job).options(defer(Job.description)).where(Job.active.is_(True))).all()
        applied_idx = build_applied_index(db)
        jobs = [j for j in all_jobs if not is_job_suppressed(j, applied_idx)[0]]
        applied_suppressed = len(all_jobs) - len(jobs)
        companies = db.scalars(select(Company)).all()
        apps = db.scalars(select(Application)).all()

        fresher_jobs = [j for j in jobs if j.is_fresher_friendly]
        new_today = [
            j for j in jobs
            if (j.first_seen.replace(tzinfo=timezone.utc) if j.first_seen.tzinfo is None else j.first_seen) >= today_start
        ]
        bengaluru_jobs = [j for j in jobs if any(k in (j.location or "").lower() for k in ("bengaluru", "bangalore"))]
        tumakuru_jobs = [j for j in jobs if any(k in (j.location or "").lower() for k in ("tumakuru", "tumkur"))]
        remote_india_jobs = [
            j for j in jobs
            if j.remote_eligibility in ("worldwide_remote", "india_eligible", "asia_eligible")
            and "remote" in f"{j.location} {j.workplace_type}".lower()
        ]

        def _mini(j: Job):
            return {
                "id": j.id,
                "title": j.title,
                "company": j.company,
                "location": j.location,
                "url": j.apply_url or j.url,
                "ats": j.ats,
                "fresher_category": j.fresher_category,
                "is_fresher_friendly": j.is_fresher_friendly,
                "remote_eligibility": j.remote_eligibility,
                "job_category": j.job_category,
                "posted": (j.posted_at or j.first_seen).isoformat(),
            }

        def _comp_mini(c: Company):
            count = sum(1 for j in jobs if j.company == c.name)
            ff_count = sum(1 for j in fresher_jobs if j.company == c.name)
            return {
                "id": c.id,
                "name": c.name,
                "domain": c.domain,
                "careers_url": c.careers_url,
                "ats": c.ats,
                "verification": c.verification,
                "region": c.region,
                "logo_url": c.logo_url,
                "open_jobs": count,
                "fresher_jobs": ff_count,
                "last_scan": c.last_scan.isoformat() if c.last_scan else None,
            }

        bl_companies = [_comp_mini(c) for c in companies if c.region == "bengaluru" or any(j.company == c.name for j in bengaluru_jobs)]
        tk_companies = [_comp_mini(c) for c in companies if c.region == "tumakuru" or any(j.company == c.name for j in tumakuru_jobs)]

        return {
            "stats": {
                "total_jobs": len(jobs),
                "fresher_friendly_jobs": len(fresher_jobs),
                "new_jobs_today": len(new_today),
                "bengaluru_jobs": len(bengaluru_jobs),
                "tumakuru_jobs": len(tumakuru_jobs),
                "remote_india_eligible": len(remote_india_jobs),
                "companies_discovered": len(companies),
                "companies_verified": sum(1 for c in companies if c.verification == "verified"),
                "companies_scanned": sum(1 for c in companies if c.last_scan is not None),
                "companies_with_fresher": len({j.company for j in fresher_jobs}),
                "applications_submitted": sum(1 for a in apps if a.status in APPLIED_STATUSES),
                "applied_suppressed": applied_suppressed,
                "upcoming_interviews": sum(1 for a in apps if a.status == "interview_scheduled"),
                "saved_jobs": sum(1 for a in apps if a.status == "saved"),
            },
            "latest_fresher": [_mini(j) for j in sorted(fresher_jobs, key=lambda x: (x.posted_at or x.first_seen), reverse=True)[:8]],
            "remote_india_list": [_mini(j) for j in sorted(remote_india_jobs, key=lambda x: (x.is_fresher_friendly, x.posted_at or x.first_seen), reverse=True)[:8]],
            "bengaluru_companies": sorted(bl_companies, key=lambda x: x["fresher_jobs"], reverse=True)[:6],
            "tumakuru_companies": sorted(tk_companies, key=lambda x: x["open_jobs"], reverse=True)[:6],
            "recommended_companies": sorted([_comp_mini(c) for c in companies if c.verification == "verified"], key=lambda x: x["fresher_jobs"], reverse=True)[:6],
        }
