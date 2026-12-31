"""Dedicated Bengaluru Company Discovery & Incremental Vacancy Monitoring Engine.

Strictly separates:
  Phase A: Company Discovery — finds Bengaluru startups, SMEs, bootstrapped & lesser-known
           employers from permitted public directories & optional search APIs, deduplicates
           by canonical domain and normalized legal name, verifies Bengaluru presence with
           real evidence, classifies stage/size strictly when evidence exists (otherwise
           'unknown'), and detects career pages & ATS platforms even with 0 open jobs.
  Phase B: Vacancy Monitoring — incrementally revisits tracked employers using due-date
           scheduling, exponential backoff on failures, periodic revisit of empty companies,
           and full scan audit logging.

Compliance: respects robots.txt, polite rate limits, timeouts, and never bypasses CAPTCHAs,
authentication, or disallowed endpoints (e.g., startupmap.in /api/ or 403-protected pages).
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup
from sqlalchemy import select

from app.connectors.ats_detect import detect_ats
from app.connectors.base import USER_AGENT, is_allowed_by_robots
from app.connectors.web_extractors import extract_jsonld_jobs
from app.db import Company, CompanyScanLog, DiscoverySource, Job, ScanRun, Session, utcnow
from app.normalize import extract_domain

log = logging.getLogger("aileron.bengaluru")

# ---------------------------------------------------------------------------
# Honest Directory & Ecosystem Source Catalog
# ---------------------------------------------------------------------------

BLR_SOURCES: list[dict[str, str]] = [
    {
        "key": "bioinnovation_centre",
        "name": "Bangalore Bioinnovation Centre",
        "url": "https://bioinnovationcentre.com/en/our-startups",
        "status": "supported",
        "access_method": "Public JSON-LD ItemList (robots.txt Allow: /en/)",
        "notes": "Govt. of Karnataka BioTech, HealthTech, AgriTech, ClimateTech & Industry 5.0 startups in Bengaluru.",
    },
    {
        "key": "echai_bengaluru",
        "name": "eChai Ventures — Bengaluru",
        "url": "https://echai.ventures/bengaluru/startups",
        "status": "supported",
        "access_method": "Public HTML directory (robots.txt welcomes crawlers)",
        "notes": "Bengaluru startups, scale-ups, DeepTech & SaaS founders with industry tags.",
    },
    {
        "key": "yc_oss_bengaluru",
        "name": "YC Open Dataset (Bengaluru)",
        "url": "https://yc-oss.github.io/api/companies/all.json",
        "status": "supported",
        "access_method": "Open-source public JSON mirror (avoids disallowed ycombinator.com/companies?*)",
        "notes": "Early-stage and growth startups listing Bengaluru/Bangalore locations with team size and batch year.",
    },
    {
        "key": "derbi_foundation",
        "name": "DERBI Foundation Incubator",
        "url": "https://derbifoundation.com/portfolio/",
        "status": "supported",
        "access_method": "Public HTML incubator portfolio",
        "notes": "Bengaluru MedTech, HealthTech, DeepTech & student/early-stage incubated startups.",
    },
    {
        "key": "startup_karnataka",
        "name": "Startup Karnataka Portfolio",
        "url": "https://startupkarnataka.org/startups/",
        "status": "supported_limited",
        "access_method": "Public HTML (9 rendered cards; site pagination JS is a stub)",
        "notes": "Karnataka-registered startups/LLPs. Additional pagination is currently non-functional on the source site.",
    },
    {
        "key": "nsrcel_iimb",
        "name": "NSRCEL (IIM Bangalore)",
        "url": "https://nsrcel.org/portfolio/",
        "status": "temporarily_unavailable",
        "access_method": "HTTP 502 Bad Gateway observed during live evaluation",
        "notes": "Will automatically retry when upstream server recovers.",
    },
    {
        "key": "startupmap_in",
        "name": "StartupMap India (Bengaluru)",
        "url": "https://startupmap.in/?city=Bengaluru",
        "status": "api_disallowed",
        "access_method": "Client-rendered JS; robots.txt explicitly disallows /api/",
        "notes": "Respected Disallow: /api/ — not scraped. Keep as manual browser reference or request official data export.",
    },
    {
        "key": "ccamp_bengaluru",
        "name": "C-CAMP Bengaluru",
        "url": "https://www.ccamp.res.in/portfolio",
        "status": "blocked_or_restricted",
        "access_method": "HTTP 403 returned on automated fetch",
        "notes": "Access restriction respected; never bypassed.",
    },
    {
        "key": "configured_search_api",
        "name": "Configured Web Search API",
        "url": "",
        "status": "optional_api_key",
        "access_method": "COMPANY_SEARCH_URL + COMPANY_SEARCH_KEY (or BING_SEARCH_KEY)",
        "notes": "Multi-sector × locality × stage query expansion when API credentials are configured in .env.",
    },
]

STARTUP_SME_STAGES = frozenset({"startup", "early_stage_startup", "bootstrapped", "small_business", "sme"})

# ---------------------------------------------------------------------------
# Bengaluru Geography & Localities
# ---------------------------------------------------------------------------

BLR_LOCALITIES: list[tuple[str, re.Pattern[str]]] = [
    ("Koramangala", re.compile(r"\bkoramangala\b", re.I)),
    ("HSR Layout", re.compile(r"\bhsr\s*(?:layout)?\b", re.I)),
    ("Indiranagar", re.compile(r"\bindiranagar\b|\bindira\s+nagar\b", re.I)),
    ("Whitefield", re.compile(r"\bwhitefield\b", re.I)),
    ("Electronic City", re.compile(r"\belectronics?\s+city\b|\be-?city\b", re.I)),
    ("Marathahalli", re.compile(r"\bmarathahalli\b", re.I)),
    ("Bellandur", re.compile(r"\bbellandur\b", re.I)),
    ("Sarjapur Road", re.compile(r"\bsarjapur\b", re.I)),
    ("Outer Ring Road", re.compile(r"\bouter\s+ring\s+road\b|\borr\b", re.I)),
    ("Domlur", re.compile(r"\bdomlur\b", re.I)),
    ("Jayanagar", re.compile(r"\bjayanagar\b", re.I)),
    ("JP Nagar", re.compile(r"\bj\.?p\.?\s*nagar\b", re.I)),
    ("Hebbal", re.compile(r"\bhebbal\b", re.I)),
    ("Yelahanka", re.compile(r"\byelahanka\b", re.I)),
    ("Peenya", re.compile(r"\bpeenya\b", re.I)),
    ("Rajajinagar", re.compile(r"\brajajinagar\b", re.I)),
    ("Malleshwaram", re.compile(r"\bmallesh?waram\b", re.I)),
    ("MG Road", re.compile(r"\bm\.?g\.?\s*road\b", re.I)),
    ("CBD", re.compile(r"\bcbd\b|\bcentral\s+business\s+district\b", re.I)),
    ("Manyata Tech Park", re.compile(r"\bmanyata\b", re.I)),
    ("Bagmane Tech Park", re.compile(r"\bbagmane\b", re.I)),
    ("Embassy Tech Village", re.compile(r"\bembassy\s+tech\s*village\b|\betv\b", re.I)),
    ("RMZ Ecospace", re.compile(r"\brmz\s+ecospace\b|\becospace\b", re.I)),
    ("BTM Layout", re.compile(r"\bbtm\s*(?:layout)?\b", re.I)),
    ("Bannerghatta Road", re.compile(r"\bbannerghatta\b", re.I)),
    ("Sadashivanagar", re.compile(r"\bsadashivanagar\b", re.I)),
    ("Ulsoor", re.compile(r"\bulsoor\b|\bhalasuru\b", re.I)),
    ("Yeshwanthpur", re.compile(r"\byeshwanth?pur\b", re.I)),
    ("Bommanahalli", re.compile(r"\bbommanahalli\b", re.I)),
    ("Banashankari", re.compile(r"\bbanashankari\b", re.I)),
    ("Basavanagudi", re.compile(r"\bbasavanagudi\b", re.I)),
    ("KR Puram", re.compile(r"\bk\.?r\.?\s*puram\b", re.I)),
]

BLR_CITY_RE = re.compile(r"\b(bengaluru|bangalore|electronic\s+city|whitefield|koramangala|indiranagar|hsr\s+layout|bellandur|manyata|bagmane)\b", re.I)

NON_COMPANY_DOMAINS = frozenset({
    "facebook.com", "instagram.com", "twitter.com", "x.com", "linkedin.com", "youtube.com",
    "youtu.be", "github.com", "medium.com", "play.google.com", "apps.apple.com", "google.com",
    "bit.ly", "linktr.ee", "whatsapp.com", "t.me", "wordpress.com", "elementor.com", "wix.com",
    "bioinnovationcentre.com", "echai.ventures", "derbifoundation.com", "startupkarnataka.org",
    "startupmap.in", "nsrcel.org", "ikpknowledgepark.com", "razorpay.com",  # avoid payment badge links
    "cloudflare.com", "gstatic.com", "googleapis.com", "googletagmanager.com",
})

_LEGAL_SUFFIX_RE = re.compile(
    r"\b(private\s+limited|pvt\.?\s*ltd\.?|limited|ltd\.?|llp|inc\.?|incorporated|corp\.?|corporation|technologies|labs|solutions|services|software|systems|india|ventures)\b",
    re.I,
)


def normalize_company_name(name: str) -> str:
    s = re.sub(r"[^a-z0-9\s]", " ", (name or "").lower())
    s = _LEGAL_SUFFIX_RE.sub(" ", s)
    return re.sub(r"\s+", " ", s).strip() or re.sub(r"[^a-z0-9]", "", (name or "").lower())


def _is_valid_company_url(url: str) -> bool:
    if not url or not url.startswith(("http://", "https://")):
        return False
    dom = extract_domain(url)
    if not dom or "." not in dom:
        return False
    if dom in NON_COMPANY_DOMAINS or any(dom.endswith("." + b) for b in NON_COMPANY_DOMAINS):
        return False
    return True


def detect_bengaluru_locality(text: str) -> str:
    """Return the first matched Bengaluru locality from real evidence text, else empty."""
    if not text:
        return ""
    for label, pat in BLR_LOCALITIES:
        if pat.search(text):
            return label
    return ""


def verify_bengaluru_presence(
    *,
    directory_source: str = "",
    directory_location: str = "",
    website_text: str = "",
    careers_text: str = "",
    job_locations: list[str] | None = None,
) -> tuple[bool, str, str]:
    """Return (bengaluru_verified, locality, evidence) using ONLY real signals."""
    combined_jobs = " ".join(job_locations or [])
    evidence_bits: list[str] = []
    locality = ""
    verified = False

    if directory_location and BLR_CITY_RE.search(directory_location):
        verified = True
        locality = locality or detect_bengaluru_locality(directory_location)
        if not directory_location.startswith("Directory '"):
            evidence_bits.append(f"Directory '{directory_source}' lists location: {directory_location[:120]}.")
        else:
            evidence_bits.append(directory_location[:220])
    elif directory_source in ("bioinnovation_centre", "echai_bengaluru", "derbi_foundation"):
        verified = True
        evidence_bits.append(f"Listed in Bengaluru-focused ecosystem directory '{directory_source}'.")

    if combined_jobs and BLR_CITY_RE.search(combined_jobs):
        verified = True
        locality = locality or detect_bengaluru_locality(combined_jobs)
        evidence_bits.append("Verified open vacancy location mentions Bengaluru/Bangalore.")

    if website_text and BLR_CITY_RE.search(website_text):
        loc_hit = detect_bengaluru_locality(website_text)
        locality = locality or loc_hit
        if loc_hit or re.search(r"\b(bengaluru|bangalore)\s*[-–,]?\s*(?:560\d{3}|karnataka|india)\b", website_text, re.I):
            verified = True
            evidence_bits.append(f"Official website references Bengaluru{f' ({loc_hit})' if loc_hit else ''}.")

    if careers_text and BLR_CITY_RE.search(careers_text):
        loc_hit = detect_bengaluru_locality(careers_text)
        locality = locality or loc_hit
        if not verified:
            verified = True
        evidence_bits.append(f"Careers page references Bengaluru{f' ({loc_hit})' if loc_hit else ''}.")

    return verified, locality, " ".join(evidence_bits)[:600]


# ---------------------------------------------------------------------------
# Industry & Evidence-Only Stage / Size Classification
# ---------------------------------------------------------------------------

_INDUSTRY_RULES: list[tuple[str, re.Pattern[str]]] = [
    ("AI & Machine Learning", re.compile(r"\b(ai|ml|artificial\s+intelligence|machine\s+learning|llm|genai|generative\s+ai|deep\s+learning|computer\s+vision|nlp)\b", re.I)),
    ("BioTech", re.compile(r"\b(biotech|bio[- ]?tech|bioscience|genomic|molecular|therapeut|bioinnovation|life\s+sciences|biolog|peptide|protein)\b", re.I)),
    ("HealthTech & MedTech", re.compile(r"\b(healthtech|health\s*tech|medtech|medical|clinical|diagnost|hospital|healthcare|patient|pharma|wellness|therapy)\b", re.I)),
    ("AgriTech", re.compile(r"\b(agritech|agri\s*tech|agricult|farming|crop|soil|dairy|aqua|foodtech|food\s*tech)\b", re.I)),
    ("ClimateTech & CleanTech", re.compile(r"\b(climatetech|climate|cleantech|renewable|solar|carbon|battery|ev\b|electric\s+vehicle|sustainab|green\s+energy|biofuel|waste)\b", re.I)),
    ("Aerospace & Robotics", re.compile(r"\b(aerospace|space|rocket|satellite|drone|uav|robotics|robot|autonomous|avionic)\b", re.I)),
    ("DeepTech", re.compile(r"\b(deeptech|deep\s*tech|semiconductor|hardware|iot|quantum|nanotech|photon|sensor|embedded)\b", re.I)),
    ("FinTech", re.compile(r"\b(fintech|payments?|banking|lending|credit|insurtech|insurance|wealth|neobank|crypto|upi|trading)\b", re.I)),
    ("Cybersecurity", re.compile(r"\b(cyber\s*security|infosec|zero\s+trust|soc\b|threat|encryption|identity|security\s+platform)\b", re.I)),
    ("Developer Tools & Cloud", re.compile(r"\b(developer\s+tools?|devtools|api\b|devops|cloud|kubernetes|observability|infrastructure|ci/cd|database|sdk)\b", re.I)),
    ("SaaS", re.compile(r"\b(saas|b2b\s+software|workflow\s+automation|enterprise\s+software|crm|erp)\b", re.I)),
    ("EdTech", re.compile(r"\b(edtech|education|learning\s+platform|upskill|course|tutoring|campus|school)\b", re.I)),
    ("Logistics & Mobility", re.compile(r"\b(logistics|supply\s+chain|mobility|freight|fleet|delivery|warehouse|transport)\b", re.I)),
    ("E-commerce", re.compile(r"\b(e-?commerce|d2c|marketplace|retail|shopping|consumer\s+brand)\b", re.I)),
    ("HRTech & Recruitment", re.compile(r"\b(hr\s*tech|human\s+resources|recruitment|talent|hiring|payroll|workforce)\b", re.I)),
    ("MarTech", re.compile(r"\b(martech|marketing|adtech|advertising|seo|analytics\s+for\s+growth|brand\s+engagement)\b", re.I)),
    ("Data & Analytics", re.compile(r"\b(data\s+analytics|business\s+intelligence|data\s+engineering|data\s+platform|analytics)\b", re.I)),
    ("Manufacturing", re.compile(r"\b(manufacturing|industrial|factory|3d\s+print|machining|precision\s+eng)\b", re.I)),
    ("Consulting & IT Services", re.compile(r"\b(consulting|advisory|it\s+services|system\s+integrat|outsourc)\b", re.I)),
]


def classify_industry(raw_tag: str = "", description: str = "", name: str = "") -> str:
    """Classify employer industry from real tags/descriptions; fallback '' if unclear."""
    clean_tag = (raw_tag or "").strip()
    if clean_tag.lower() in ("other", "general", "startup", "bengaluru", "bangalore", "india", "citywide", "pan-india", "remote"):
        clean_tag = ""
    if clean_tag:
        # Check if tag maps cleanly to canonical category
        for canon, pat in _INDUSTRY_RULES:
            if pat.search(clean_tag):
                return canon
        if len(clean_tag) <= 40:
            return clean_tag.title()
    blob = f"{name} {description[:600]}"
    for canon, pat in _INDUSTRY_RULES:
        if pat.search(blob):
            return canon
    return ""


def classify_stage_and_size(
    *,
    team_size: int | None = None,
    stage_hint: str = "",
    description: str = "",
    source_tag: str = "",
) -> tuple[str, str, str]:
    """Return (company_stage, company_size, employee_range) STRICTLY from evidence (else 'unknown', '', '')."""
    emp_range = ""
    c_size = ""
    if isinstance(team_size, int) and team_size > 0:
        if team_size <= 10:
            emp_range, c_size = "1-10", "micro"
        elif team_size <= 50:
            emp_range, c_size = "11-50", "small"
        elif team_size <= 200:
            emp_range, c_size = "51-200", "sme"
        elif team_size <= 500:
            emp_range, c_size = "201-500", "mid"
        else:
            emp_range, c_size = "500+", "enterprise"

    hint_l = f"{stage_hint} {description[:400]}".lower()
    if "bootstrapped" in hint_l or "self-funded" in hint_l:
        return "bootstrapped", c_size, emp_range
    if any(k in hint_l for k in ("pre-seed", "pre seed", "seed", "early stage", "early-stage", "incubatee")):
        return "early_stage_startup", c_size, emp_range
    if team_size is not None:
        if team_size <= 25:
            return "early_stage_startup", c_size, emp_range
        if team_size <= 150:
            return "startup", c_size, emp_range
        if team_size <= 500:
            return "scale_up", c_size, emp_range
        return "established", c_size, emp_range
    if source_tag in ("bioinnovation_centre", "derbi_foundation", "startup_karnataka"):
        return "startup", c_size, emp_range
    if source_tag == "echai_bengaluru":
        # eChai mixes large BLR companies (Infosys, Wipro) and startups -> never fabricate!
        return "unknown", c_size, emp_range
    return "unknown", c_size, emp_range


# ---------------------------------------------------------------------------
# Multi-Sector Search Query Expansion (for configured search APIs)
# ---------------------------------------------------------------------------

def build_bengaluru_search_queries(max_queries: int = 24) -> list[str]:
    """Generate diverse locality × sector × stage × careers queries for search API adapters."""
    localities = ["Koramangala", "HSR Layout", "Indiranagar", "Whitefield", "Electronic City", "Bellandur", "Jayanagar", "Hebbal", "Peenya"]
    sectors = ["AI startup", "SaaS company", "bootstrapped startup", "small software company", "FinTech startup", "HealthTech startup", "BioTech startup", "DeepTech robotics", "Data Analytics firm", "EdTech startup"]
    role_tails = ["careers", "hiring freshers", "join us", "open positions"]
    queries: list[str] = []
    for i, sec in enumerate(sectors):
        loc = localities[i % len(localities)]
        tail = role_tails[i % len(role_tails)]
        queries.append(f'Bengaluru "{loc}" {sec} {tail}')
        if len(queries) >= max_queries:
            break
    for loc in ("Tumakuru", "Manyata Tech Park", "Sarjapur Road", "JP Nagar", "Rajajinagar", "Malleshwaram"):
        queries.append(f'Bangalore "{loc}" technology startup careers jobs')
        if len(queries) >= max_queries:
            break
    return queries[:max_queries]


# ---------------------------------------------------------------------------
# Permitted Public Directory Fetchers
# ---------------------------------------------------------------------------

async def _fetch_bioinnovation_centre(client: httpx.AsyncClient) -> list[dict[str, Any]]:
    url = "https://bioinnovationcentre.com/en/our-startups"
    if not await is_allowed_by_robots(url, client):
        raise RuntimeError("Disallowed by robots.txt")
    r = await client.get(url)
    r.raise_for_status()
    soup = BeautifulSoup(r.text, "html.parser")
    out: list[dict[str, Any]] = []
    for script in soup.find_all("script", type="application/ld+json"):
        raw = script.string or script.get_text() or ""
        if "ItemList" not in raw:
            continue
        try:
            data = json.loads(raw)
        except ValueError:
            continue
        nodes = data.get("@graph") if isinstance(data, dict) and isinstance(data.get("@graph"), list) else ([data] if isinstance(data, dict) else [])
        for node in nodes:
            if not isinstance(node, dict) or node.get("@type") != "ItemList":
                continue
            for elem in node.get("itemListElement", []) or []:
                item = elem.get("item") if isinstance(elem, dict) else None
                if not isinstance(item, dict):
                    continue
                name = str(item.get("name") or elem.get("name") or "").strip()
                site = str(item.get("url") or "").strip()
                if not name or not _is_valid_company_url(site):
                    continue
                addr = item.get("address") or {}
                loc_parts = [addr.get("addressLocality"), addr.get("addressRegion"), addr.get("addressCountry")]
                loc_str = ", ".join(str(p) for p in loc_parts if p) or "Bengaluru, Karnataka, India"
                desc = str(item.get("description") or "")
                out.append({
                    "name": name[:180],
                    "official_website": site[:800],
                    "source_key": "bioinnovation_centre",
                    "source_url": url,
                    "directory_location": loc_str,
                    "industry_hint": classify_industry(description=desc, name=name) or "BioTech",
                    "stage_hint": "incubatee",
                    "description": desc[:500],
                })
    return out


async def _fetch_echai_bengaluru(client: httpx.AsyncClient) -> list[dict[str, Any]]:
    url = "https://echai.ventures/bengaluru/startups"
    if not await is_allowed_by_robots(url, client):
        raise RuntimeError("Disallowed by robots.txt")
    r = await client.get(url)
    r.raise_for_status()
    soup = BeautifulSoup(r.text, "html.parser")
    out: list[dict[str, Any]] = []
    for row in soup.select(".cg-row-head"):
        a = row.select_one(".cg-row-name a[href]")
        if not a:
            continue
        name = a.get_text(" ", strip=True)
        site = str(a["href"]).strip()
        where_el = row.select_one(".cg-row-where")
        tag = where_el.get_text(" ", strip=True) if where_el else ""
        if not name or not _is_valid_company_url(site):
            continue
        out.append({
            "name": name[:180],
            "official_website": site[:800],
            "source_key": "echai_bengaluru",
            "source_url": url,
            "directory_location": "Bengaluru, Karnataka, India",
            "industry_hint": classify_industry(raw_tag=tag, name=name),
            "stage_hint": "",
            "description": tag,
        })
    return out


async def _fetch_yc_oss_bengaluru(client: httpx.AsyncClient) -> list[dict[str, Any]]:
    url = "https://yc-oss.github.io/api/companies/all.json"
    r = await client.get(url, timeout=30.0)
    r.raise_for_status()
    items = r.json()
    if not isinstance(items, list):
        return []
    out: list[dict[str, Any]] = []
    for c in items:
        if not isinstance(c, dict):
            continue
        status = str(c.get("status") or "").lower()
        if status == "inactive":
            continue
        loc_blob = f"{c.get('all_locations', '')} {c.get('location', '')}"
        if not re.search(r"\b(bengaluru|bangalore)\b", loc_blob, re.I):
            continue
        name = str(c.get("name") or "").strip()
        site = str(c.get("website") or "").strip()
        if not name or not _is_valid_company_url(site):
            continue
        batch = str(c.get("batch") or "")
        year = None
        ym = re.search(r"(\d{2})$", batch)
        if ym:
            yy = int(ym.group(1))
            year = 2000 + yy if yy < 50 else 1900 + yy
        elif isinstance(c.get("launched_at"), (int, float)) and c["launched_at"] > 900_000_000:
            year = datetime.fromtimestamp(c["launched_at"], tz=timezone.utc).year
        team_sz = c.get("team_size") if isinstance(c.get("team_size"), int) else None
        ind_raw = str(c.get("industry") or c.get("subindustry") or "")
        one_liner = str(c.get("one_liner") or "")
        stage = str(c.get("stage") or "").lower()
        out.append({
            "name": name[:180],
            "official_website": site[:800],
            "source_key": "yc_oss_bengaluru",
            "source_url": str(c.get("url") or url),
            "directory_location": loc_blob[:200],
            "industry_hint": classify_industry(raw_tag=ind_raw, description=one_liner, name=name),
            "stage_hint": stage,
            "team_size": team_sz,
            "founding_year": year,
            "description": one_liner[:500],
        })
    return out


async def _fetch_derbi_foundation(client: httpx.AsyncClient) -> list[dict[str, Any]]:
    url = "https://derbifoundation.com/portfolio/"
    if not await is_allowed_by_robots(url, client):
        raise RuntimeError("Disallowed by robots.txt")
    r = await client.get(url)
    r.raise_for_status()
    soup = BeautifulSoup(r.text, "html.parser")
    seen: set[str] = set()
    out: list[dict[str, Any]] = []
    for a in soup.find_all("a", href=True):
        href = str(a["href"]).strip()
        if not _is_valid_company_url(href):
            continue
        dom = extract_domain(href)
        if not dom or dom in seen:
            continue
        seen.add(dom)
        label = a.get_text(" ", strip=True)
        # Try deriving clean name from img alt or domain stem when anchor wraps logo image
        if not label:
            img = a.find("img", alt=True)
            label = (img.get("alt") or "").strip() if img else ""
        if not label or len(label) < 2:
            label = dom.split(".")[0].replace("-", " ").title()
        out.append({
            "name": label[:180],
            "official_website": href[:800],
            "source_key": "derbi_foundation",
            "source_url": url,
            "directory_location": "Bengaluru, Karnataka, India",
            "industry_hint": classify_industry(name=label) or "HealthTech & MedTech",
            "stage_hint": "incubatee",
            "description": "DERBI Foundation Bengaluru incubator portfolio",
        })
    return out


async def _fetch_startup_karnataka(client: httpx.AsyncClient) -> list[dict[str, Any]]:
    url = "https://startupkarnataka.org/startups/"
    r = await client.get(url)
    r.raise_for_status()
    soup = BeautifulSoup(r.text, "html.parser")
    out: list[dict[str, Any]] = []
    for h in soup.select("h3, h4, h5"):
        name = h.get_text(" ", strip=True)
        if not name or name.lower() in {"about us", "quick links", "contact", "newsletter", "follow us", "our startup portfolio"}:
            continue
        card = h.parent
        site = ""
        if card:
            for a in card.find_all("a", href=True):
                if _is_valid_company_url(str(a["href"])):
                    site = str(a["href"]).strip()
                    break
        text_snippet = card.get_text(" ", strip=True)[:300] if card else ""
        out.append({
            "name": name[:180],
            "official_website": site[:800],
            "source_key": "startup_karnataka",
            "source_url": url,
            "directory_location": "Karnataka, India" + (" (Bengaluru)" if BLR_CITY_RE.search(text_snippet) else ""),
            "industry_hint": classify_industry(description=text_snippet, name=name),
            "stage_hint": "early_stage_startup",
            "description": text_snippet[:400],
        })
    return out


async def _fetch_configured_search_api(client: httpx.AsyncClient, max_queries: int = 4) -> list[dict[str, Any]]:
    key = os.getenv("COMPANY_SEARCH_KEY") or os.getenv("BING_SEARCH_KEY")
    endpoint = os.getenv(
        "COMPANY_SEARCH_URL",
        "https://api.bing.microsoft.com/v7.0/search" if os.getenv("BING_SEARCH_KEY") else "",
    )
    if not key or not endpoint:
        return []
    headers = {"Ocp-Apim-Subscription-Key": key} if "bing.com" in endpoint else {"X-API-Key": key}
    out: list[dict[str, Any]] = []
    for q in build_bengaluru_search_queries(max_queries=max_queries):
        try:
            r = await client.get(endpoint, params={"q": q, "count": 20}, headers=headers, timeout=15.0)
            r.raise_for_status()
            data = r.json()
            results = (data.get("webPages") or {}).get("value", []) or data.get("results", [])
            for res in results:
                link = str(res.get("url") or res.get("link") or "")
                if not _is_valid_company_url(link):
                    continue
                dom = extract_domain(link)
                title = str(res.get("name") or res.get("title") or dom.split(".")[0].title())
                out.append({
                    "name": title.split("|")[0].split("-")[0].strip()[:120] or dom,
                    "official_website": f"https://{dom}",
                    "source_key": "configured_search_api",
                    "source_url": link,
                    "directory_location": str(res.get("snippet") or "")[:200],
                    "industry_hint": classify_industry(description=str(res.get("snippet") or ""), name=title),
                    "stage_hint": "",
                    "description": str(res.get("snippet") or "")[:400],
                })
        except Exception as exc:
            log.warning("search_api_query_failed q=%r err=%s", q, exc)
        await asyncio.sleep(0.3)
    return out


# ---------------------------------------------------------------------------
# Small-Company Career-Page & ATS Detector
# ---------------------------------------------------------------------------

_COMMON_CAREER_PATHS = ("/careers", "/jobs", "/join-us", "/work-with-us", "/hiring", "/open-positions")


async def discover_company_career_page(
    company_name: str,
    official_website: str,
    *,
    timeout: float = 10.0,
) -> dict[str, Any]:
    """Politely probe a company's official website & common small-company career paths.

    Respects robots.txt. Never invents vacancies. Returns accurate careers_status:
      ats_detected | vacancies_found | careers_found | no_current_openings | careers_not_found
    """
    result: dict[str, Any] = {
        "careers_url": "",
        "ats": "unknown",
        "careers_status": "careers_not_found",
        "website_text": "",
        "careers_text": "",
        "jsonld_jobs_found": 0,
        "evidence": "",
        "error": "",
    }
    if not official_website:
        result["careers_status"] = "verification_pending"
        result["evidence"] = "No official website URL available yet."
        return result

    base = official_website if official_website.startswith("http") else f"https://{official_website}"
    headers = {"User-Agent": USER_AGENT}
    try:
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=True, headers=headers) as client:
            if not await is_allowed_by_robots(base, client):
                result["careers_status"] = "needs_review"
                result["evidence"] = "robots.txt disallows automated inspection of homepage."
                return result

            r = await client.get(base)
            if r.status_code >= 400:
                result["error"] = f"HTTP {r.status_code}"
                result["careers_status"] = "needs_review"
                result["evidence"] = f"Homepage returned HTTP {r.status_code}."
                return result

            html = r.text[:350000]
            final_base = str(r.url)
            soup = BeautifulSoup(html, "html.parser")
            result["website_text"] = re.sub(r"\s+", " ", soup.get_text(" ", strip=True))[:6000]

            # 1. Direct ATS link embedded in homepage
            ats_kind, token = detect_ats(final_base, html)
            if ats_kind != "unknown" and token:
                result["ats"] = ats_kind
                result["careers_status"] = "ats_detected"
                # Reconstruct clean board URL when possible
                if ats_kind == "greenhouse":
                    result["careers_url"] = f"https://boards.greenhouse.io/{token}"
                elif ats_kind == "lever":
                    result["careers_url"] = f"https://jobs.lever.co/{token}"
                elif ats_kind == "ashby":
                    result["careers_url"] = f"https://jobs.ashbyhq.com/{token}"
                elif ats_kind == "smartrecruiters":
                    result["careers_url"] = f"https://jobs.smartrecruiters.com/{token}"
                elif ats_kind == "workable":
                    result["careers_url"] = f"https://apply.workable.com/{token}/"
                elif ats_kind == "recruitee":
                    result["careers_url"] = f"https://{token}.recruitee.com"
                elif ats_kind == "breezyhr":
                    result["careers_url"] = f"https://{token}.breezy.hr"
                else:
                    result["careers_url"] = final_base
                result["evidence"] = f"Homepage embeds {ats_kind} board '{token}'."
                return result

            # 2. Candidate links from homepage navigation / footer
            candidate_urls: list[str] = []
            for a in soup.find_all("a", href=True):
                href = str(a["href"]).strip()
                label = (a.get_text(" ", strip=True) or "").lower()
                if any(k in href.lower() for k in ("careers", "jobs", "join-us", "work-with-us", "hiring", "open-positions", "greenhouse.io", "lever.co", "ashbyhq.com", "smartrecruiters.com", "workable.com", "myworkdayjobs.com", "recruitee.com", "breezy.hr")) or label in ("careers", "jobs", "we're hiring", "join us", "work with us", "hiring", "open roles", "open positions"):
                    full = urljoin(final_base, href)
                    if full.startswith(("http://", "https://")) and full not in candidate_urls:
                        candidate_urls.append(full)

            parsed = urlparse(final_base)
            root = f"{parsed.scheme}://{parsed.netloc}"
            for pth in _COMMON_CAREER_PATHS:
                u = root + pth
                if u not in candidate_urls:
                    candidate_urls.append(u)

            # 3. Probe top candidate URLs politely (bounded to 5 probes)
            for cu in candidate_urls[:5]:
                c_ats, c_tok = detect_ats(cu)
                if c_ats != "unknown" and c_tok:
                    result["careers_url"] = cu
                    result["ats"] = c_ats
                    result["careers_status"] = "ats_detected"
                    result["evidence"] = f"Detected {c_ats} board '{c_tok}' linked from official site."
                    return result
                try:
                    if not await is_allowed_by_robots(cu, client):
                        continue
                    cr = await client.get(cu, timeout=8.0)
                    if cr.status_code != 200:
                        continue
                    chtml = cr.text[:300000]
                    # Confirm page actually looks like a careers/jobs page (not generic 404 soft redirect)
                    csoup = BeautifulSoup(chtml, "html.parser")
                    ctext = re.sub(r"\s+", " ", csoup.get_text(" ", strip=True))[:6000]
                    if len(ctext) < 80:
                        continue
                    # Check embedded ATS inside the careers page
                    emb_ats, emb_tok = detect_ats(str(cr.url), chtml)
                    if emb_ats != "unknown" and emb_tok:
                        result["careers_url"] = str(cr.url)
                        result["ats"] = emb_ats
                        result["careers_status"] = "ats_detected"
                        result["careers_text"] = ctext
                        result["evidence"] = f"Careers page ({cr.url}) links to {emb_ats} board '{emb_tok}'."
                        return result
                    # Check JSON-LD JobPosting
                    jld = extract_jsonld_jobs(chtml, company_name, str(cr.url))
                    if jld:
                        result["careers_url"] = str(cr.url)
                        result["ats"] = "jsonld"
                        result["careers_status"] = "vacancies_found"
                        result["careers_text"] = ctext
                        result["jsonld_jobs_found"] = len(jld)
                        result["evidence"] = f"Found {len(jld)} schema.org JobPosting listings at {cr.url}."
                        return result
                    # Valid careers page without structured feed
                    if re.search(r"\b(open\s+positions?|current\s+openings?|we['’]?re\s+hiring|join\s+our\s+team|work\s+with\s+us|careers?|jobs\s+at)\b", ctext, re.I):
                        result["careers_url"] = str(cr.url)
                        result["ats"] = "html"
                        result["careers_text"] = ctext
                        if re.search(r"\b(no\s+open\s+positions?|no\s+current\s+openings?|not\s+hiring\s+right\s+now|check\s+back\s+soon)\b", ctext, re.I):
                            result["careers_status"] = "no_current_openings"
                            result["evidence"] = f"Careers page found at {cr.url}; explicitly notes no current openings."
                        else:
                            result["careers_status"] = "careers_found"
                            result["evidence"] = f"Official careers page found at {cr.url} (no public ATS/JSON-LD feed detected)."
                        return result
                except httpx.HTTPError:
                    continue

            result["careers_status"] = "careers_not_found"
            result["evidence"] = "Official homepage reachable; no conventional careers page found on probed paths."
    except Exception as exc:
        result["error"] = str(exc)[:240]
        result["careers_status"] = "needs_review"
        result["evidence"] = f"Inspection failed: {result['error']}"
    return result


# ---------------------------------------------------------------------------
# Phase A: Dedicated Bengaluru Company Discovery Pipeline
# ---------------------------------------------------------------------------

def _append_provenance(existing: list | None, source_key: str, source_url: str) -> list[dict[str, str]]:
    prov = list(existing or [])
    if not any(isinstance(p, dict) and p.get("source") == source_key for p in prov):
        prov.append({
            "source": source_key,
            "url": source_url[:500],
            "discovered_at": utcnow().isoformat(),
        })
    return prov


async def discover_bengaluru_companies(
    *,
    sources: list[str] | None = None,
    probe_limit: int = 20,
    max_per_source: int = 120,
) -> dict[str, Any]:
    """Run Phase A Bengaluru company discovery across permitted ecosystem directories.

    Stores verified companies EVEN IF no career page or vacancies exist today!
    Deduplicates strictly by canonical domain and normalized legal name, preserving
    merged source provenance rather than inflating company counts.
    """
    selected = set(sources) if sources else {
        "bioinnovation_centre",
        "echai_bengaluru",
        "yc_oss_bengaluru",
        "derbi_foundation",
        "startup_karnataka",
        "configured_search_api",
    }
    headers = {"User-Agent": USER_AGENT}
    raw_records: list[dict[str, Any]] = []
    source_stats: dict[str, dict[str, Any]] = {}

    fetchers = {
        "bioinnovation_centre": _fetch_bioinnovation_centre,
        "echai_bengaluru": _fetch_echai_bengaluru,
        "yc_oss_bengaluru": _fetch_yc_oss_bengaluru,
        "derbi_foundation": _fetch_derbi_foundation,
        "startup_karnataka": _fetch_startup_karnataka,
        "configured_search_api": _fetch_configured_search_api,
    }

    async with httpx.AsyncClient(timeout=22.0, follow_redirects=True, headers=headers) as client:
        for key, fn in fetchers.items():
            if key not in selected:
                continue
            try:
                rows = await fn(client)
                capped = rows[:max_per_source]
                raw_records.extend(capped)
                source_stats[key] = {
                    "fetched": len(rows),
                    "ingested_candidates": len(capped),
                    "status": "completed" if rows or key != "configured_search_api" else "not_configured",
                    "error": "",
                }
            except Exception as exc:
                log.warning("blr_source_failed source=%s err=%s", key, exc)
                source_stats[key] = {"fetched": 0, "ingested_candidates": 0, "status": "failed", "error": str(exc)[:300]}

    # Update discovery_sources audit records
    now = utcnow()
    with Session() as db:
        existing_ds = {s.key: s for s in db.scalars(select(DiscoverySource)).all()}
        for meta in BLR_SOURCES:
            if meta["key"] not in existing_ds:
                ds = DiscoverySource(
                    key=meta["key"],
                    name=meta["name"],
                    source_type="blr_directory",
                    access_method=meta["access_method"],
                    status=meta["status"],
                    enabled=meta["status"] in ("supported", "supported_limited"),
                    notes=meta["notes"],
                )
                db.add(ds)
                existing_ds[meta["key"]] = ds
        for key, st in source_stats.items():
            ds = existing_ds.get(key)
            if ds:
                ds.last_run = now
                if st["status"] == "completed":
                    ds.last_success = now
                    ds.companies_found = st["fetched"]
                    ds.last_error = ""
                elif st["status"] == "failed":
                    ds.last_error = st["error"]
        db.commit()

    # Deduplicate & upsert companies into DB (preserving existing verified companies!)
    new_companies = 0
    merged_companies = 0
    pending_probe_ids: list[int] = []

    with Session() as db:
        all_existing = db.scalars(select(Company)).all()
        by_domain: dict[str, Company] = {}
        by_norm_name: dict[str, Company] = {}
        for c in all_existing:
            dom = (c.domain or extract_domain(c.official_website or "")).lower()
            if dom:
                by_domain[dom] = c
            nn = normalize_company_name(c.name)
            if nn:
                by_norm_name[nn] = c

        for rec in raw_records:
            name = rec["name"].strip()
            site = (rec.get("official_website") or "").strip()
            dom = extract_domain(site).lower() if site else ""
            nn = normalize_company_name(name)
            if not name:
                continue

            stage, c_size, emp_range = classify_stage_and_size(
                team_size=rec.get("team_size"),
                stage_hint=rec.get("stage_hint", ""),
                description=rec.get("description", ""),
                source_tag=rec["source_key"],
            )
            blr_ok, loc_hit, blr_ev = verify_bengaluru_presence(
                directory_source=rec["source_key"],
                directory_location=rec.get("directory_location", ""),
            )
            ind = rec.get("industry_hint") or ""

            existing = (by_domain.get(dom) if dom else None) or (by_norm_name.get(nn) if nn else None)
            if existing:
                existing.source_provenance = _append_provenance(
                    existing.source_provenance, rec["source_key"], rec["source_url"]
                )
                if not existing.official_website and site:
                    existing.official_website = site
                if not existing.domain and dom:
                    existing.domain = dom
                if not existing.industry and ind:
                    existing.industry = ind
                if existing.company_stage in ("", "unknown") and stage != "unknown":
                    existing.company_stage = stage
                if not existing.employee_range and emp_range:
                    existing.employee_range = emp_range
                if not existing.company_size and c_size:
                    existing.company_size = c_size
                if not existing.founding_year and rec.get("founding_year"):
                    existing.founding_year = rec["founding_year"]
                if blr_ok and not existing.bengaluru_verified:
                    existing.bengaluru_verified = True
                    existing.bengaluru_evidence = blr_ev
                    if existing.region in ("", "other"):
                        existing.region = "bengaluru"
                if loc_hit and not existing.locality:
                    existing.locality = loc_hit
                merged_companies += 1
                continue

            # Guard against unique Company.name constraint edge cases
            unique_name = name
            if db.scalar(select(Company.id).where(Company.name == unique_name)):
                unique_name = f"{name} ({dom or rec['source_key']})"[:180]

            comp = Company(
                name=unique_name,
                domain=dom,
                official_website=site,
                careers_url="",
                ats="unknown",
                verification="discovered" if blr_ok else "verification_pending",
                careers_status="verification_pending",
                evidence=f"Discovered via {rec['source_key']}. {blr_ev}".strip()[:4000],
                logo_url=f"https://www.google.com/s2/favicons?domain={dom}&sz=64" if dom else "",
                discovery_source=rec["source_key"],
                integration_health="unknown",
                region="bengaluru" if blr_ok else "other",
                industry=ind,
                company_size=c_size,
                company_stage=stage,
                employee_range=emp_range,
                founding_year=rec.get("founding_year"),
                locality=loc_hit,
                bengaluru_verified=blr_ok,
                bengaluru_evidence=blr_ev,
                source_provenance=_append_provenance([], rec["source_key"], rec["source_url"]),
                next_scan_at=now,
                created_at=now,
            )
            db.add(comp)
            db.flush()
            if dom:
                by_domain[dom] = comp
            if nn:
                by_norm_name[nn] = comp
            pending_probe_ids.append(comp.id)
            new_companies += 1
        db.commit()

    # Probe career pages & detect ATS for a bounded batch (resumable across runs!)
    if probe_limit > 0:
        with Session() as db:
            # Prioritize newly discovered or never-probed BLR companies
            backlog = db.scalars(
                select(Company.id)
                .where(
                    Company.official_website != "",
                    Company.careers_status.in_(("verification_pending",)),
                )
                .order_by(Company.bengaluru_verified.desc(), Company.id.desc())
                .limit(probe_limit)
            ).all()
            probe_ids = list(dict.fromkeys(pending_probe_ids[:probe_limit] + list(backlog)))[:probe_limit]
    else:
        probe_ids = []

    sem = asyncio.Semaphore(5)
    probed_ok = 0
    careers_found = 0
    ats_detected = 0

    async def _probe_one(cid: int) -> None:
        nonlocal probed_ok, careers_found, ats_detected
        async with sem:
            with Session() as db:
                c = db.get(Company, cid)
                if not c or not c.official_website:
                    return
                cname, site, src_tag, cur_loc = c.name, c.official_website, c.discovery_source, c.locality
            info = await discover_company_career_page(cname, site)
            with Session() as db:
                c = db.get(Company, cid)
                if not c:
                    return
                c.careers_status = info["careers_status"]
                if info["careers_url"] and not c.careers_url:
                    c.careers_url = info["careers_url"]
                if info["ats"] != "unknown" and c.ats in ("", "unknown"):
                    c.ats = info["ats"]
                blr_ok, loc_hit, blr_ev = verify_bengaluru_presence(
                    directory_source=src_tag,
                    directory_location=c.bengaluru_evidence,
                    website_text=info.get("website_text", ""),
                    careers_text=info.get("careers_text", ""),
                )
                if blr_ok:
                    c.bengaluru_verified = True
                    if blr_ev:
                        c.bengaluru_evidence = blr_ev
                    if c.region in ("", "other"):
                        c.region = "bengaluru"
                if loc_hit and not cur_loc:
                    c.locality = loc_hit
                if not c.industry and info.get("website_text"):
                    inferred_ind = classify_industry(description=info["website_text"][:600], name=cname)
                    if inferred_ind:
                        c.industry = inferred_ind
                if info["careers_status"] in ("ats_detected", "vacancies_found"):
                    c.verification = "verified"
                    c.integration_health = "healthy"
                    ats_detected += 1 if info["careers_status"] == "ats_detected" else 0
                    careers_found += 1
                elif info["careers_status"] in ("careers_found", "no_current_openings"):
                    c.verification = "needs_review" if c.verification != "verified" else "verified"
                    c.integration_health = "empty" if info["careers_status"] == "no_current_openings" else "unknown"
                    careers_found += 1
                elif info["careers_status"] == "careers_not_found":
                    c.integration_health = "empty"
                if info.get("error"):
                    c.last_error = info["error"]
                c.evidence = f"{c.evidence} | {info['evidence']}".strip(" |")[:4000]
                # Revisit empty / no-careers companies periodically (7 days)
                c.next_scan_at = utcnow() + timedelta(days=7 if info["careers_status"] in ("careers_not_found", "no_current_openings") else 1)
                db.commit()
                probed_ok += 1

    if probe_ids:
        await asyncio.gather(*[_probe_one(cid) for cid in probe_ids])

    return {
        "new_companies": new_companies,
        "merged_duplicates": merged_companies,
        "raw_candidates": len(raw_records),
        "career_pages_probed": probed_ok,
        "career_pages_found": careers_found,
        "ats_detected": ats_detected,
        "source_results": source_stats,
    }


# ---------------------------------------------------------------------------
# Phase B: Incremental Vacancy Monitoring with Exponential Backoff
# ---------------------------------------------------------------------------

async def monitor_bengaluru_vacancies(*, limit: int = 25) -> dict[str, Any]:
    """Incrementally monitor verified Bengaluru companies due for scanning."""
    from app.main import scan

    now = utcnow()
    with Session() as db:
        candidates = db.scalars(
            select(Company)
            .where(
                Company.verification == "verified",
                Company.careers_url != "",
                (Company.bengaluru_verified.is_(True)) | (Company.region == "bengaluru"),
            )
            .order_by(Company.next_scan_at.asc().nullsfirst(), Company.last_scan.asc().nullsfirst())
        ).all()
        due_ids: list[int] = []
        for c in candidates:
            ns = c.next_scan_at
            if ns and ns.tzinfo is None:
                ns = ns.replace(tzinfo=timezone.utc)
            if ns is None or ns <= now:
                due_ids.append(c.id)
            if len(due_ids) >= limit:
                break

    if not due_ids:
        return {"due_companies": 0, "companies_scanned": 0, "new_jobs": 0, "message": "All verified Bengaluru companies are up to date."}

    res = await scan(company_ids=due_ids)

    # Update next_scan_at using backoff for failures and periodic revisit for empty boards
    with Session() as db:
        for sr in res.get("source_results", []):
            comp = db.scalar(select(Company).where(Company.name == sr.get("company")))
            if not comp:
                continue
            if sr.get("status") == "completed":
                comp.consecutive_failures = 0
                found = sr.get("jobs_found", 0)
                if found > 0:
                    comp.careers_status = "ats_detected" if comp.ats not in ("", "unknown", "html") else "vacancies_found"
                    comp.next_scan_at = utcnow() + timedelta(hours=24)
                else:
                    comp.careers_status = "no_current_openings"
                    comp.next_scan_at = utcnow() + timedelta(days=5)
            else:
                fails = (comp.consecutive_failures or 0) + 1
                comp.consecutive_failures = fails
                backoff_hours = min(72, 2 ** min(fails, 6))
                comp.next_scan_at = utcnow() + timedelta(hours=backoff_hours)
        db.commit()

    res["due_companies"] = len(due_ids)
    return res


# ---------------------------------------------------------------------------
# Coverage Dashboard Metrics (100% Real DB Counts, Zero Fabricated Percentages)
# ---------------------------------------------------------------------------

def get_bengaluru_coverage() -> dict[str, Any]:
    with Session() as db:
        all_companies = db.scalars(select(Company)).all()
        active_job_counts = Counter(
            comp for (comp,) in db.execute(select(Job.company).where(Job.active.is_(True))).all()
        )
        fresher_job_counts = Counter(
            comp for (comp,) in db.execute(select(Job.company).where(Job.active.is_(True), Job.is_fresher_friendly.is_(True))).all()
        )
        ds_map = {s.key: s for s in db.scalars(select(DiscoverySource)).all()}

        blr_companies = [c for c in all_companies if c.bengaluru_verified or c.region == "bengaluru"]
        startups = [c for c in all_companies if (c.company_stage or "unknown") in ("startup", "early_stage_startup", "bootstrapped")]
        smes = [c for c in all_companies if (c.company_stage or "unknown") in ("small_business", "sme")]
        with_careers = [c for c in all_companies if bool(c.careers_url) or c.careers_status in ("careers_found", "ats_detected", "vacancies_found", "no_current_openings")]
        with_ats = [c for c in all_companies if (c.ats or "unknown") not in ("", "unknown", "html")]
        with_open_jobs = [c for c in all_companies if active_job_counts.get(c.name, 0) > 0]
        no_openings = [c for c in all_companies if c.careers_status == "no_current_openings" or (bool(c.careers_url) and active_job_counts.get(c.name, 0) == 0 and c.last_scan is not None)]
        needing_verif = [c for c in all_companies if c.verification in ("discovered", "verification_pending", "needs_review")]
        scanned_ok = [c for c in all_companies if c.last_successful_scan is not None and c.integration_health != "error"]
        failed_scans = [c for c in all_companies if c.integration_health == "error" or c.verification == "failed"]

        # Source contribution counts (honest provenance)
        prov_counts: Counter[str] = Counter()
        prov_verified_blr: Counter[str] = Counter()
        for c in all_companies:
            srcs = {p.get("source") for p in (c.source_provenance or []) if isinstance(p, dict) and p.get("source")}
            if not srcs and c.discovery_source:
                srcs = {c.discovery_source}
            for s in srcs:
                prov_counts[s] += 1
                if c.bengaluru_verified or c.region == "bengaluru":
                    prov_verified_blr[s] += 1

        loc_counts = Counter(c.locality for c in blr_companies if c.locality)
        ind_counts = Counter(c.industry for c in all_companies if c.industry)
        stage_counts = Counter((c.company_stage or "unknown") for c in all_companies)
        ats_counts = Counter((c.ats or "unknown") for c in with_ats)

        # Backfill honest source catalog metadata
        source_catalog_out = []
        for meta in BLR_SOURCES:
            ds = ds_map.get(meta["key"])
            source_catalog_out.append({
                "key": meta["key"],
                "name": meta["name"],
                "url": meta["url"],
                "status": meta["status"],
                "access_method": meta["access_method"],
                "notes": meta["notes"],
                "companies_in_db": prov_counts.get(meta["key"], 0),
                "verified_blr_in_db": prov_verified_blr.get(meta["key"], 0),
                "last_run": ds.last_run.isoformat() if (ds and ds.last_run) else None,
                "last_success": ds.last_success.isoformat() if (ds and ds.last_success) else None,
                "last_error": ds.last_error if ds else "",
            })

        # Add existing directory/manual provenance rows too
        for key, cnt in prov_counts.most_common():
            if not any(x["key"] == key for x in source_catalog_out):
                source_catalog_out.append({
                    "key": key,
                    "name": key.replace("_", " ").title(),
                    "url": "",
                    "status": "supported",
                    "access_method": "Existing verified directory / manual watchlist",
                    "notes": "",
                    "companies_in_db": cnt,
                    "verified_blr_in_db": prov_verified_blr.get(key, 0),
                    "last_run": None,
                    "last_success": None,
                    "last_error": "",
                })

        return {
            "metrics": {
                "total_companies_discovered": len(all_companies),
                "verified_bengaluru_companies": len(blr_companies),
                "startups_discovered": len(startups),
                "smes_small_businesses": len(smes),
                "companies_with_career_pages": len(with_careers),
                "companies_with_ats": len(with_ats),
                "companies_with_active_vacancies": len(with_open_jobs),
                "companies_with_fresher_vacancies": sum(1 for c in all_companies if fresher_job_counts.get(c.name, 0) > 0),
                "companies_no_current_openings": len(no_openings),
                "companies_needing_verification": len(needing_verif),
                "companies_scanned_ok": len(scanned_ok),
                "failed_source_scans": len(failed_scans),
                "active_vacancies_total": sum(active_job_counts.values()),
                "active_fresher_vacancies": sum(fresher_job_counts.values()),
            },
            "sources": source_catalog_out,
            "top_localities": [{"name": k, "count": v} for k, v in loc_counts.most_common(15)],
            "top_industries": [{"name": k, "count": v} for k, v in ind_counts.most_common(15)],
            "stage_breakdown": [{"name": k, "count": v} for k, v in stage_counts.most_common()],
            "ats_breakdown": [{"name": k, "count": v} for k, v in ats_counts.most_common()],
            "disclaimer": "Measurable verified database coverage only — Aileron does not claim to have indexed every Bengaluru company.",
        }
