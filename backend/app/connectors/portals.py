"""Permitted public job portal connectors (no login/CAPTCHA/ToS bypassing)."""

from __future__ import annotations

from typing import Any

import feedparser

from app.connectors.base import NormalizedJob, fetch_with_retries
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


def _norm_portal_job(
    *,
    provider: str,
    raw_id: str,
    title: str,
    company: str,
    url: str,
    apply_url: str = "",
    location: str = "",
    description_raw: str = "",
    salary: str = "",
    employment_type: str = "",
    posted_at=None,
) -> NormalizedJob:
    desc_html = sanitize_job_html(description_raw)
    desc_flat = plain_text(desc_html)
    clean_url = canonicalize_url(url)
    clean_apply = canonicalize_url(apply_url or url)
    req, pref = split_required_preferred_skills(title, desc_html)
    return NormalizedJob(
        source_id=f"{provider}:{raw_id}",
        title=title.strip()[:300],
        company=(company or "Unknown Employer").strip()[:180],
        url=clean_url,
        apply_url=clean_apply,
        location=(location or "Remote").strip()[:300],
        workplace_type=infer_workplace(location, desc_flat, "Remote"),
        employment_type=(employment_type or "").strip()[:100],
        experience_requirements=infer_experience(desc_flat, title),
        description=desc_html,
        required_skills=req,
        preferred_skills=pref,
        education_requirements=infer_education(desc_flat),
        salary=infer_salary(desc_flat, salary),
        posted_at=posted_at,
        ats=provider,
        original_source=clean_url,
    )


async def fetch_remoteok(limit: int = 80) -> list[NormalizedJob]:
    """Remote OK official public JSON feed."""
    resp, _ = await fetch_with_retries("GET", "https://remoteok.com/api", timeout=20.0, max_attempts=2)
    data = resp.json()
    items = [x for x in (data if isinstance(data, list) else []) if isinstance(x, dict) and x.get("position")]
    jobs: list[NormalizedJob] = []
    for x in items[:limit]:
        sal = ""
        if x.get("salary_min") or x.get("salary_max"):
            sal = f"USD {x.get('salary_min', '')}-{x.get('salary_max', '')}".strip("-")
        jobs.append(
            _norm_portal_job(
                provider="remoteok",
                raw_id=str(x.get("id") or x.get("slug") or x.get("url")),
                title=x.get("position", ""),
                company=x.get("company", ""),
                url=x.get("url") or x.get("apply_url") or "",
                apply_url=x.get("apply_url") or x.get("url") or "",
                location=x.get("location") or "Remote - Worldwide",
                description_raw=x.get("description") or "",
                salary=sal,
                posted_at=parse_posted(x.get("date")),
            )
        )
    return jobs


async def fetch_weworkremotely(limit: int = 80) -> list[NormalizedJob]:
    """We Work Remotely official public RSS feed."""
    resp, _ = await fetch_with_retries("GET", "https://weworkremotely.com/remote-jobs.rss", timeout=20.0, max_attempts=2)
    feed = feedparser.parse(resp.text)
    jobs: list[NormalizedJob] = []
    for entry in feed.entries[:limit]:
        raw_title = str(entry.get("title") or "")
        if ":" in raw_title:
            company, title = [p.strip() for p in raw_title.split(":", 1)]
        else:
            company, title = "Unknown", raw_title
        link = str(entry.get("link") or "")
        if not title or not link:
            continue
        region = str(entry.get("region") or "Remote")
        jobs.append(
            _norm_portal_job(
                provider="weworkremotely",
                raw_id=str(entry.get("id") or link),
                title=title,
                company=company,
                url=link,
                apply_url=link,
                location=region,
                description_raw=str(entry.get("summary") or ""),
                posted_at=parse_posted(entry.get("published")),
            )
        )
    return jobs


async def fetch_himalayas(limit: int = 60) -> list[NormalizedJob]:
    """Himalayas official public JSON jobs API."""
    resp, _ = await fetch_with_retries("GET", f"https://himalayas.app/jobs/api?limit={min(limit, 50)}", timeout=20.0, max_attempts=2)
    data = resp.json()
    items = data.get("jobs", []) if isinstance(data, dict) else []
    jobs: list[NormalizedJob] = []
    for x in items[:limit]:
        title = x.get("title") or ""
        link = x.get("applicationLink") or x.get("guid") or ""
        if not title or not link:
            continue
        locs = x.get("locationRestrictions") or []
        loc = ", ".join(locs) if isinstance(locs, list) and locs else "Remote - Worldwide"
        sal = ""
        if x.get("minSalary") or x.get("maxSalary"):
            sal = f"{x.get('currency', 'USD')} {x.get('minSalary', '')}-{x.get('maxSalary', '')}".strip()
        jobs.append(
            _norm_portal_job(
                provider="himalayas",
                raw_id=str(x.get("guid") or link),
                title=title,
                company=x.get("companyName") or "",
                url=link,
                apply_url=x.get("applicationLink") or link,
                location=loc,
                description_raw=x.get("description") or x.get("excerpt") or "",
                salary=sal,
                employment_type=x.get("employmentType") or "",
                posted_at=parse_posted(x.get("pubDate")),
            )
        )
    return jobs


async def fetch_arbeitnow(limit: int = 60) -> list[NormalizedJob]:
    """Arbeitnow official public JSON API."""
    resp, _ = await fetch_with_retries("GET", "https://www.arbeitnow.com/api/job-board-api", timeout=20.0, max_attempts=2)
    data = resp.json()
    items = data.get("data", []) if isinstance(data, dict) else []
    jobs: list[NormalizedJob] = []
    for x in items[:limit]:
        title = x.get("title") or ""
        link = x.get("url") or ""
        if not title or not link:
            continue
        jobs.append(
            _norm_portal_job(
                provider="arbeitnow",
                raw_id=str(x.get("slug") or link),
                title=title,
                company=x.get("company_name") or "",
                url=link,
                apply_url=link,
                location=x.get("location") or ("Remote" if x.get("remote") else ""),
                description_raw=x.get("description") or "",
                employment_type=", ".join(x.get("job_types") or []),
                posted_at=parse_posted(x.get("created_at")),
            )
        )
    return jobs


async def fetch_jobicy(limit: int = 50) -> list[NormalizedJob]:
    """Jobicy official public remote jobs API."""
    resp, _ = await fetch_with_retries("GET", f"https://jobicy.com/api/v2/remote-jobs?count={min(limit, 50)}", timeout=20.0, max_attempts=2)
    data = resp.json()
    items = data.get("jobs", []) if isinstance(data, dict) else []
    jobs: list[NormalizedJob] = []
    for x in items[:limit]:
        title = x.get("jobTitle") or ""
        link = x.get("url") or ""
        if not title or not link:
            continue
        sal = ""
        if x.get("annualSalaryMin") or x.get("annualSalaryMax"):
            sal = f"{x.get('salaryCurrency', 'USD')} {x.get('annualSalaryMin', '')}-{x.get('annualSalaryMax', '')}".strip()
        jobs.append(
            _norm_portal_job(
                provider="jobicy",
                raw_id=str(x.get("id") or link),
                title=title,
                company=x.get("companyName") or "",
                url=link,
                apply_url=link,
                location=x.get("jobGeo") or "Remote",
                description_raw=x.get("jobDescription") or x.get("jobExcerpt") or "",
                salary=sal,
                employment_type=", ".join(x.get("jobType") or []) if isinstance(x.get("jobType"), list) else str(x.get("jobType") or ""),
                posted_at=parse_posted(x.get("pubDate")),
            )
        )
    return jobs


PORTAL_HANDLERS: dict[str, Any] = {
    "remoteok": fetch_remoteok,
    "weworkremotely": fetch_weworkremotely,
    "himalayas": fetch_himalayas,
    "arbeitnow": fetch_arbeitnow,
    "jobicy": fetch_jobicy,
}

# Complete catalog of permitted + restricted portals (honest, never bypassing ToS/CAPTCHA)
SOURCE_CATALOG: list[dict[str, str]] = [
    {"key": "remoteok", "name": "Remote OK", "source_type": "portal", "access_method": "Public JSON API", "status": "supported", "notes": "Official public feed at remoteok.com/api."},
    {"key": "weworkremotely", "name": "We Work Remotely", "source_type": "portal", "access_method": "Public RSS Feed", "status": "supported", "notes": "Official RSS feed at weworkremotely.com/remote-jobs.rss."},
    {"key": "himalayas", "name": "Himalayas", "source_type": "portal", "access_method": "Public JSON API", "status": "supported", "notes": "Official public API at himalayas.app/jobs/api."},
    {"key": "arbeitnow", "name": "Arbeitnow", "source_type": "portal", "access_method": "Public JSON API", "status": "supported", "notes": "Official public API at arbeitnow.com/api/job-board-api."},
    {"key": "jobicy", "name": "Jobicy", "source_type": "portal", "access_method": "Public JSON API", "status": "supported", "notes": "Official public API at jobicy.com/api/v2/remote-jobs."},
    # Restricted / non-permitted portals (documented honestly; no scraping/bypassing)
    {"key": "linkedin", "name": "LinkedIn Jobs", "source_type": "portal", "access_method": "Restricted", "status": "unsupported", "notes": "Prohibits automated scraping and requires login/API partnership. Use official company ATS boards instead."},
    {"key": "indeed", "name": "Indeed", "source_type": "portal", "access_method": "Restricted", "status": "unsupported", "notes": "Anti-bot/CAPTCHA protected; public publisher API deprecated for general job scraping."},
    {"key": "naukri", "name": "Naukri", "source_type": "portal", "access_method": "Restricted", "status": "unsupported", "notes": "Requires authentication and prohibits unauthorized automated extraction."},
    {"key": "foundit", "name": "Foundit", "source_type": "portal", "access_method": "Restricted", "status": "unsupported", "notes": "No public unauthenticated API; terms restrict automated scraping."},
    {"key": "instahyre", "name": "Instahyre", "source_type": "portal", "access_method": "Restricted", "status": "unsupported", "notes": "Login-gated candidate portal with no public jobs API."},
    {"key": "cutshort", "name": "Cutshort", "source_type": "portal", "access_method": "Restricted", "status": "unsupported", "notes": "Login-gated portal with no public jobs API."},
    {"key": "hirist", "name": "Hirist", "source_type": "portal", "access_method": "Restricted", "status": "unsupported", "notes": "No public unauthenticated jobs feed or API."},
    {"key": "wellfound", "name": "Wellfound", "source_type": "portal", "access_method": "Restricted", "status": "unsupported", "notes": "Protected by anti-bot/login controls; no open public jobs API."},
    {"key": "internshala", "name": "Internshala", "source_type": "portal", "access_method": "Restricted", "status": "unsupported", "notes": "No official public API; automated scraping restricted by terms."},
    {"key": "glassdoor", "name": "Glassdoor", "source_type": "portal", "access_method": "Restricted", "status": "unsupported", "notes": "Anti-bot/CAPTCHA protected and prohibits automated scraping."},
    # Search providers
    {"key": "public_ats_directory", "name": "Public ATS Directory", "source_type": "search", "access_method": "Built-in verified directory", "status": "supported", "notes": "Zero-config company discovery verified live against official ATS endpoints."},
    {"key": "bing_search", "name": "Bing Web Search v7", "source_type": "search", "access_method": "API Key required", "status": "requires_key", "notes": "Set BING_SEARCH_KEY or COMPANY_SEARCH_URL + COMPANY_SEARCH_KEY in .env."},
]
