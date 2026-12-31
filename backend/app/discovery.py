"""Automated company career-site discovery and multi-signal ownership verification."""

from __future__ import annotations

import logging
import os
import re
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup
from sqlalchemy import select

from app.connectors.ats_detect import detect_ats
from app.connectors.base import USER_AGENT, is_allowed_by_robots
from app.connectors.registry import fetch_company_jobs
from app.db import Company, Session, utcnow
from app.normalize import extract_domain
from app.preferences import DEFAULT_PREFERENCES

log = logging.getLogger("jobpilot.discovery")

# Public company directory of legitimate AI, SaaS, and engineering organizations
# known to hire in Bengaluru / India or remote globally. Each entry is ONLY kept
# as verified after live probing of its official website and public ATS board.
PUBLIC_DIRECTORY: list[dict[str, str]] = [
    {"name": "Razorpay", "official_website": "https://razorpay.com", "careers_url": "https://boards.greenhouse.io/razorpaysoftwareprivatelimited", "ats": "greenhouse"},
    {"name": "CRED", "official_website": "https://cred.club", "careers_url": "https://jobs.lever.co/cred", "ats": "lever"},
    {"name": "Meesho", "official_website": "https://www.meesho.io", "careers_url": "https://jobs.lever.co/meesho", "ats": "lever"},
    {"name": "Groww", "official_website": "https://groww.in", "careers_url": "https://boards.greenhouse.io/groww", "ats": "greenhouse"},
    {"name": "BrowserStack", "official_website": "https://www.browserstack.com", "careers_url": "https://jobs.lever.co/browserstack", "ats": "lever"},
    {"name": "Postman", "official_website": "https://www.postman.com", "careers_url": "https://job-boards.greenhouse.io/postman", "ats": "greenhouse"},
    {"name": "Stripe", "official_website": "https://stripe.com", "careers_url": "https://boards.greenhouse.io/stripe", "ats": "greenhouse"},
    {"name": "Databricks", "official_website": "https://www.databricks.com", "careers_url": "https://boards.greenhouse.io/databricks", "ats": "greenhouse"},
    {"name": "Anthropic", "official_website": "https://www.anthropic.com", "careers_url": "https://boards.greenhouse.io/anthropic", "ats": "greenhouse"},
    {"name": "Scale AI", "official_website": "https://scale.com", "careers_url": "https://boards.greenhouse.io/scaleai", "ats": "greenhouse"},
    {"name": "Cohere", "official_website": "https://cohere.com", "careers_url": "https://jobs.ashbyhq.com/cohere", "ats": "ashby"},
    {"name": "Ashby", "official_website": "https://www.ashbyhq.com", "careers_url": "https://jobs.ashbyhq.com/ashby", "ats": "ashby"},
    {"name": "Linear", "official_website": "https://linear.app", "careers_url": "https://jobs.ashbyhq.com/linear", "ats": "ashby"},
    {"name": "Notion", "official_website": "https://www.notion.so", "careers_url": "https://jobs.ashbyhq.com/notion", "ats": "ashby"},
    {"name": "Mistral AI", "official_website": "https://mistral.ai", "careers_url": "https://jobs.ashbyhq.com/mistral", "ats": "ashby"},
    {"name": "Kraken", "official_website": "https://www.kraken.com", "careers_url": "https://jobs.ashbyhq.com/kraken.com", "ats": "ashby"},
    {"name": "Swiggy", "official_website": "https://careers.swiggy.com", "careers_url": "https://boards.greenhouse.io/swiggy", "ats": "greenhouse"},
    {"name": "PhonePe", "official_website": "https://www.phonepe.com", "careers_url": "https://boards.greenhouse.io/phonepe", "ats": "greenhouse"},
    {"name": "Atlassian", "official_website": "https://www.atlassian.com", "careers_url": "https://www.atlassian.com/company/careers/all-jobs", "ats": "auto"},
    {"name": "Coinbase", "official_website": "https://www.coinbase.com", "careers_url": "https://boards.greenhouse.io/coinbase", "ats": "greenhouse"},
    {"name": "Figma", "official_website": "https://www.figma.com", "careers_url": "https://boards.greenhouse.io/figma", "ats": "greenhouse"},
    {"name": "Airtable", "official_website": "https://www.airtable.com", "careers_url": "https://boards.greenhouse.io/airtable", "ats": "greenhouse"},
    {"name": "Hugging Face", "official_website": "https://huggingface.co", "careers_url": "https://apply.workable.com/huggingface/", "ats": "workable"},
    {"name": "Palantir", "official_website": "https://www.palantir.com", "careers_url": "https://jobs.lever.co/palantir", "ats": "lever"},
    {"name": "Wise", "official_website": "https://wise.com", "careers_url": "https://jobs.smartrecruiters.com/Wise", "ats": "smartrecruiters"},
    {"name": "Canva", "official_website": "https://www.canva.com", "careers_url": "https://jobs.smartrecruiters.com/Canva", "ats": "smartrecruiters"},
    {"name": "PhonePe", "official_website": "https://www.phonepe.com", "careers_url": "https://boards.greenhouse.io/phonepe", "ats": "greenhouse"},
    {"name": "Slice", "official_website": "https://www.sliceit.com", "careers_url": "https://boards.greenhouse.io/slice", "ats": "greenhouse"},
    {"name": "Plivo", "official_website": "https://www.plivo.com", "careers_url": "https://jobs.lever.co/plivo", "ats": "lever"},
    {"name": "Hevo Data", "official_website": "https://hevodata.com", "careers_url": "https://jobs.lever.co/hevodata", "ats": "lever"},
    {"name": "Chargebee", "official_website": "https://www.chargebee.com", "careers_url": "https://jobs.lever.co/chargebee", "ats": "lever"},
    {"name": "Hasura", "official_website": "https://hasura.io", "careers_url": "https://jobs.ashbyhq.com/hasura", "ats": "ashby"},
    {"name": "GitLab", "official_website": "https://about.gitlab.com", "careers_url": "https://boards.greenhouse.io/gitlab", "ats": "greenhouse"},
    {"name": "Canonical", "official_website": "https://canonical.com", "careers_url": "https://boards.greenhouse.io/canonical", "ats": "greenhouse"},
    {"name": "Automattic", "official_website": "https://automattic.com", "careers_url": "https://boards.greenhouse.io/automattic", "ats": "greenhouse"},
    {"name": "Grafana Labs", "official_website": "https://grafana.com", "careers_url": "https://boards.greenhouse.io/grafanalabs", "ats": "greenhouse"},
    {"name": "Remote", "official_website": "https://remote.com", "careers_url": "https://boards.greenhouse.io/remotecom", "ats": "greenhouse"},
    {"name": "Supabase", "official_website": "https://supabase.com", "careers_url": "https://jobs.ashbyhq.com/supabase", "ats": "ashby"},
    {"name": "Vercel", "official_website": "https://vercel.com", "careers_url": "https://boards.greenhouse.io/vercel", "ats": "greenhouse"},
    {"name": "Cloudflare", "official_website": "https://www.cloudflare.com", "careers_url": "https://boards.greenhouse.io/cloudflare", "ats": "greenhouse"},
    # Verified high-signal India / Bengaluru / Fresher hiring employers
    {"name": "Rubrik", "official_website": "https://www.rubrik.com", "careers_url": "https://boards.greenhouse.io/rubrik", "ats": "greenhouse"},
    {"name": "Paytm", "official_website": "https://paytm.com", "careers_url": "https://jobs.lever.co/paytm", "ats": "lever"},
    {"name": "Glean", "official_website": "https://www.glean.com", "careers_url": "https://boards.greenhouse.io/gleanwork", "ats": "greenhouse"},
    {"name": "MongoDB", "official_website": "https://www.mongodb.com", "careers_url": "https://boards.greenhouse.io/mongodb", "ats": "greenhouse"},
    {"name": "Fampay", "official_website": "https://famapp.in", "careers_url": "https://jobs.lever.co/fampay", "ats": "lever"},
    {"name": "Zeta", "official_website": "https://www.zeta.tech", "careers_url": "https://jobs.lever.co/zeta", "ats": "lever"},
    {"name": "Twilio", "official_website": "https://www.twilio.com", "careers_url": "https://boards.greenhouse.io/twilio", "ats": "greenhouse"},
    {"name": "Sutherland", "official_website": "https://www.sutherlandglobal.com", "careers_url": "https://jobs.smartrecruiters.com/Sutherland", "ats": "smartrecruiters"},
    {"name": "Okta", "official_website": "https://www.okta.com", "careers_url": "https://boards.greenhouse.io/okta", "ats": "greenhouse"},
    {"name": "Roblox", "official_website": "https://corp.roblox.com", "careers_url": "https://boards.greenhouse.io/roblox", "ats": "greenhouse"},
    {"name": "OpenAI", "official_website": "https://openai.com", "careers_url": "https://jobs.ashbyhq.com/openai", "ats": "ashby"},
    {"name": "Elastic", "official_website": "https://www.elastic.co", "careers_url": "https://boards.greenhouse.io/elastic", "ats": "greenhouse"},
    {"name": "Harness", "official_website": "https://www.harness.io", "careers_url": "https://boards.greenhouse.io/harnessinc", "ats": "greenhouse"},
    {"name": "Freshworks", "official_website": "https://www.freshworks.com", "careers_url": "https://jobs.smartrecruiters.com/Freshworks", "ats": "smartrecruiters"},
    {"name": "Samsara", "official_website": "https://www.samsara.com", "careers_url": "https://boards.greenhouse.io/samsara", "ats": "greenhouse"},
    {"name": "Snowflake", "official_website": "https://www.snowflake.com", "careers_url": "https://jobs.ashbyhq.com/snowflake", "ats": "ashby"},
    {"name": "Atlan", "official_website": "https://atlan.com", "careers_url": "https://jobs.ashbyhq.com/atlan", "ats": "ashby"},
    {"name": "Eurofins", "official_website": "https://www.eurofins.in", "careers_url": "https://jobs.smartrecruiters.com/Eurofins", "ats": "smartrecruiters"},
    {"name": "Observe.AI", "official_website": "https://www.observe.ai", "careers_url": "https://boards.greenhouse.io/observeai", "ats": "greenhouse"},
    {"name": "Mindtickle", "official_website": "https://www.mindtickle.com", "careers_url": "https://jobs.lever.co/mindtickle", "ats": "lever"},
    {"name": "ElevenLabs", "official_website": "https://elevenlabs.io", "careers_url": "https://jobs.ashbyhq.com/elevenlabs", "ats": "ashby"},
]


def _favicon_url(official_website: str, domain: str) -> str:
    dom = domain or extract_domain(official_website)
    return f"https://www.google.com/s2/favicons?domain={dom}&sz=64" if dom else ""


async def _find_career_link_on_site(official_website: str) -> tuple[str, str, str]:
    """Inspect a company's official website for links to its careers page or ATS board."""
    if not official_website:
        return "", "", ""
    base = official_website if official_website.startswith("http") else f"https://{official_website}"
    try:
        async with httpx.AsyncClient(
            timeout=12.0, follow_redirects=True, headers={"User-Agent": USER_AGENT}
        ) as client:
            if not await is_allowed_by_robots(base, client):
                return "", "", "robots.txt disallows fetching official homepage"
            r = await client.get(base)
            html = r.text[:400000]
    except httpx.HTTPError as exc:
        return "", "", f"Official site fetch failed: {exc}"

    detected, token = detect_ats(str(r.url), html)
    if detected != "unknown" and token:
        return str(r.url), f"{detected}:{token}", f"Homepage links directly to {detected} board '{token}'"

    soup = BeautifulSoup(html, "html.parser")
    for a in soup.find_all("a", href=True):
        href = str(a["href"])
        label = (a.get_text(" ", strip=True) or "").lower()
        if any(k in href.lower() for k in ("careers", "jobs", "greenhouse.io", "lever.co", "ashbyhq.com", "smartrecruiters.com", "workable.com", "myworkdayjobs.com", "recruitee.com", "breezy.hr")) or label in ("careers", "jobs", "we're hiring", "join us", "open roles"):
            full = urljoin(str(r.url), href)
            d, t = detect_ats(full)
            if d != "unknown":
                return full, f"{d}:{t}", f"Official site links to {d} board at {full}"
            return full, "", f"Official site links to careers page at {full}"
    return "", "", "Official site reachable; no obvious careers link found in homepage HTML"


async def verify_company_source(
    name: str,
    careers_url: str,
    official_website: str = "",
    ats_hint: str = "auto",
) -> dict[str, Any]:
    """Verify a company's career URL using multiple independent ownership signals."""
    evidence_parts: list[str] = []
    ownership_confirmed = False
    domain = extract_domain(official_website) or extract_domain(careers_url)
    final_careers_url = careers_url
    detected_ats, token = detect_ats(careers_url)
    ats = detected_ats if ats_hint in ("auto", "unknown", "") else ats_hint.lower()

    # Signal 1: Direct host match between careers URL and official domain
    careers_domain = extract_domain(careers_url)
    if official_website and domain and careers_domain and (careers_domain == domain or careers_domain.endswith("." + domain)):
        ownership_confirmed = True
        evidence_parts.append(f"Careers host ({careers_domain}) matches official domain ({domain}).")

    # Signal 2: Cross-link check from official website
    if official_website and not ownership_confirmed:
        found_url, found_ats_tok, note = await _find_career_link_on_site(official_website)
        if note:
            evidence_parts.append(note)
        if found_ats_tok and ":" in found_ats_tok:
            f_ats, f_tok = found_ats_tok.split(":", 1)
            if f_ats == detected_ats and f_tok.lower() == (token or "").lower():
                ownership_confirmed = True
                evidence_parts.append(f"Ownership confirmed: official website cross-links to {f_ats} board '{f_tok}'.")
            elif not token and f_tok:
                final_careers_url = found_url
                ats, token = f_ats, f_tok
                ownership_confirmed = True
        elif found_url and extract_domain(found_url) == careers_domain:
            ownership_confirmed = True

    # Signal 3: Name / board token match for well-known public ATS boards
    norm_name = re.sub(r"[^a-z0-9]", "", name.lower())
    norm_tok = re.sub(r"[^a-z0-9]", "", (token or "").lower())
    if not ownership_confirmed and norm_name and norm_tok and (norm_name == norm_tok or norm_name in norm_tok or norm_tok in norm_name):
        evidence_parts.append(f"ATS board slug '{token}' matches company name '{name}'.")

    # Signal 4: Actually test fetching public job listings (not just HTTP 200!)
    jobs_accessible = False
    job_count = 0
    fetch_error = ""
    try:
        res = await fetch_company_jobs(name, final_careers_url, ats=ats)
        ats = res.ats if res.ats and res.ats != "unknown" else ats
        job_count = len(res.jobs)
        if job_count > 0:
            jobs_accessible = True
            evidence_parts.append(f"Public listings verified via {res.method}: {job_count} open postings retrieved.")
        else:
            evidence_parts.append(f"Endpoint responded via {res.method} but returned 0 open postings.")
    except Exception as exc:
        fetch_error = str(exc)
        evidence_parts.append(f"Public listing check failed: {fetch_error}")

    # Determine verification state strictly (HTTP 200 alone is never enough!)
    if jobs_accessible and ownership_confirmed:
        verification = "verified"
        health = "healthy"
    elif jobs_accessible and norm_name and norm_tok and (norm_name in norm_tok or norm_tok in norm_name):
        verification = "verified"
        health = "healthy"
    elif jobs_accessible:
        verification = "needs_review"
        health = "degraded"
        evidence_parts.append("Public jobs are accessible, but official domain ownership needs manual confirmation.")
    elif ownership_confirmed and not fetch_error:
        verification = "needs_review"
        health = "empty"
    else:
        verification = "failed"
        health = "error"

    return {
        "name": name,
        "domain": domain,
        "official_website": official_website,
        "careers_url": final_careers_url,
        "ats": ats or "unknown",
        "board_token": token,
        "verification": verification,
        "integration_health": health,
        "jobs_found": job_count,
        "error": fetch_error,
        "logo_url": _favicon_url(official_website, domain),
        "evidence": " ".join(evidence_parts)[:4000],
    }


async def search_provider_companies(roles: list[str] | None = None, locations: list[str] | None = None) -> dict[str, Any]:
    """Query a configured permitted search API (Bing or custom JSON endpoint)."""
    key = os.getenv("COMPANY_SEARCH_KEY") or os.getenv("BING_SEARCH_KEY")
    endpoint = os.getenv(
        "COMPANY_SEARCH_URL",
        "https://api.bing.microsoft.com/v7.0/search" if os.getenv("BING_SEARCH_KEY") else "",
    )
    if not key or not endpoint:
        return {"configured": False, "provider": None, "candidates": [], "error": ""}

    role_list = roles or DEFAULT_PREFERENCES["roles"]
    loc_list = locations or DEFAULT_PREFERENCES["locations"]
    query = " OR ".join(role_list[:4])[:220]
    loc_text = " OR ".join(loc_list[:2])[:100]
    headers = {"Ocp-Apim-Subscription-Key": key} if "bing.com" in endpoint else {"X-API-Key": key}

    candidates: list[dict[str, str]] = []
    try:
        async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
            r = await client.get(
                endpoint,
                params={"q": f"({query}) ({loc_text}) careers jobs", "count": 40},
                headers=headers,
            )
            r.raise_for_status()
            data = r.json()
    except (httpx.HTTPError, ValueError) as exc:
        log.exception("search_provider_failed")
        return {"configured": True, "provider": urlparse(endpoint).hostname, "candidates": [], "error": str(exc)}

    results = (data.get("webPages") or {}).get("value", []) or data.get("web", {}).get("results", []) or data.get("results", [])
    for res in results[:40]:
        link = res.get("url") or res.get("link") or ""
        if not link.startswith("https://"):
            continue
        host = (urlparse(link).hostname or "").lower()
        if any(bad in host for bad in ("linkedin.", "indeed.", "glassdoor.", "naukri.", "foundit.", "instahyre.")):
            continue
        detected, token = detect_ats(link)
        if detected != "unknown" and token:
            candidates.append({
                "name": token.replace("-", " ").replace("_", " ").title(),
                "careers_url": link,
                "official_website": "",
                "ats": detected,
                "discovery_source": f"search_api:{urlparse(endpoint).hostname}",
            })
    return {
        "configured": True,
        "provider": urlparse(endpoint).hostname,
        "candidates": candidates,
        "error": "",
    }


async def discover_new_companies(
    *,
    limit: int = 12,
    roles: list[str] | None = None,
    locations: list[str] | None = None,
    verify: bool = True,
) -> dict[str, Any]:
    """Automatically discover new companies from permitted search API + public ATS directory."""
    search_res = await search_provider_companies(roles=roles, locations=locations)
    candidates: list[dict[str, str]] = list(search_res["candidates"])

    # Always supplement with the public ATS directory for companies not yet in DB
    with Session() as db:
        existing_names = {c.name.lower() for c in db.scalars(select(Company)).all()}
        existing_urls = {c.careers_url.lower().rstrip("/") for c in db.scalars(select(Company)).all()}

    for entry in PUBLIC_DIRECTORY:
        if entry["name"].lower() in existing_names:
            continue
        if entry["careers_url"].lower().rstrip("/") in existing_urls:
            continue
        candidates.append({**entry, "discovery_source": "public_ats_directory"})

    # Deduplicate candidates by careers_url
    seen_urls: set[str] = set()
    unique_candidates: list[dict[str, str]] = []
    for c in candidates:
        key = c["careers_url"].lower().rstrip("/")
        if key in seen_urls or key in existing_urls:
            continue
        seen_urls.add(key)
        unique_candidates.append(c)

    selected = unique_candidates[:limit]
    discovered_count = 0
    verified_count = 0
    failed_count = 0
    results: list[dict[str, Any]] = []

    for cand in selected:
        if verify:
            check = await verify_company_source(
                cand["name"],
                cand["careers_url"],
                official_website=cand.get("official_website", ""),
                ats_hint=cand.get("ats", "auto"),
            )
        else:
            check = {
                "name": cand["name"],
                "domain": extract_domain(cand.get("official_website") or cand["careers_url"]),
                "official_website": cand.get("official_website", ""),
                "careers_url": cand["careers_url"],
                "ats": cand.get("ats", "auto"),
                "verification": "verification_pending",
                "integration_health": "unknown",
                "jobs_found": 0,
                "error": "",
                "logo_url": _favicon_url(cand.get("official_website", ""), ""),
                "evidence": f"Discovered via {cand.get('discovery_source', 'directory')}; pending ownership verification.",
            }

        with Session() as db:
            existing = db.scalar(select(Company).where(Company.name == check["name"]))
            if not existing:
                existing = Company(
                    name=check["name"],
                    domain=check["domain"],
                    official_website=check["official_website"],
                    careers_url=check["careers_url"],
                    ats=check["ats"],
                    verification=check["verification"],
                    evidence=check["evidence"],
                    logo_url=check["logo_url"],
                    discovery_source=cand.get("discovery_source", "public_ats_directory"),
                    integration_health=check["integration_health"],
                    last_error=check["error"],
                    created_at=utcnow(),
                )
                db.add(existing)
                db.commit()
                db.refresh(existing)
                discovered_count += 1
            else:
                if existing.verification != "verified":
                    existing.verification = check["verification"]
                    existing.evidence = check["evidence"]
                    existing.ats = check["ats"]
                    existing.careers_url = check["careers_url"]
                    existing.integration_health = check["integration_health"]
                    existing.last_error = check["error"]
                    db.commit()

            if check["verification"] == "verified":
                verified_count += 1
            elif check["verification"] == "failed":
                failed_count += 1

            results.append({
                "company_id": existing.id,
                "name": existing.name,
                "ats": existing.ats,
                "careers_url": existing.careers_url,
                "verification": existing.verification,
                "jobs_found": check["jobs_found"],
                "discovery_source": cand.get("discovery_source", "public_ats_directory"),
                "error": check["error"],
            })

    return {
        "provider": search_res["provider"] or "public_ats_directory",
        "search_api_configured": search_res["configured"],
        "search_api_error": search_res["error"],
        "companies_discovered": discovered_count,
        "companies_verified": verified_count,
        "companies_failed": failed_count,
        "items": results,
    }
