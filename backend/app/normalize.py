"""Normalization, canonicalization, and structured extraction helpers."""

from __future__ import annotations

import hashlib
import re
from datetime import datetime, timezone
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from bs4 import BeautifulSoup

from app.preferences import EDUCATION_TERMS, KNOWN_SKILLS

TRACKING_PARAMS = {
    "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
    "gh_src", "gh_jid", "ref", "source", "src", "lever-source", "ashby_jid",
    "fbclid", "gclid", "mc_cid", "mc_eid",
}


def canonicalize_url(url: str) -> str:
    """Return a clean canonical URL without tracking parameters or fragments."""
    raw = (url or "").strip()
    if not raw:
        return ""
    try:
        p = urlparse(raw)
    except ValueError:
        return raw
    scheme = (p.scheme or "https").lower()
    netloc = (p.netloc or "").lower()
    if netloc.endswith(":443") and scheme == "https":
        netloc = netloc[:-4]
    elif netloc.endswith(":80") and scheme == "http":
        netloc = netloc[:-3]
    path = re.sub(r"/{2,}", "/", p.path or "/")
    if len(path) > 1 and path.endswith("/"):
        path = path[:-1]
    query_pairs = [
        (k, v)
        for k, v in parse_qsl(p.query, keep_blank_values=False)
        if k.lower() not in TRACKING_PARAMS
    ]
    query = urlencode(sorted(query_pairs))
    return urlunparse((scheme, netloc, path, "", query, ""))


def extract_domain(url: str) -> str:
    """Extract normalized hostname without leading www."""
    try:
        host = (urlparse(str(url)).hostname or "").lower().strip(".")
    except ValueError:
        return ""
    return host[4:] if host.startswith("www.") else host


def job_fingerprint(title: str, company: str, description: str) -> str:
    """Generate a stable SHA-256 fingerprint for deduplication."""
    norm_title = re.sub(r"\s+", " ", (title or "").strip().lower())
    norm_company = re.sub(r"\s+", " ", (company or "").strip().lower())
    norm_desc = re.sub(r"\s+", " ", (description or "").strip().lower())
    return hashlib.sha256(f"{norm_title}|{norm_company}|{norm_desc}".encode("utf-8")).hexdigest()


def plain_text(value: Any, max_len: int = 50000) -> str:
    """Strip HTML tags and normalize whitespace."""
    if not value:
        return ""
    text = BeautifulSoup(str(value), "html.parser").get_text(" ", strip=True)
    return re.sub(r"\s+", " ", text)[:max_len]


def parse_posted(value: Any) -> datetime | None:
    """Parse ISO string or epoch timestamp (s or ms) to timezone-aware UTC datetime."""
    if value is None or value == "":
        return None
    try:
        if isinstance(value, (int, float)):
            ts = value / 1000.0 if value > 10_000_000_000 else float(value)
            return datetime.fromtimestamp(ts, tz=timezone.utc)
        s = str(value).strip()
        if s.isdigit():
            num = int(s)
            ts = num / 1000.0 if num > 10_000_000_000 else float(num)
            return datetime.fromtimestamp(ts, tz=timezone.utc)
        parsed = datetime.fromisoformat(s.replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    except (ValueError, OverflowError, OSError):
        return None


def infer_experience(description: str, title: str = "") -> str:
    """Extract explicit experience requirement if stated in the posting."""
    combined = f"{title} {description}"
    if re.search(r"\bintern(ship)?\b", title or "", re.I):
        return "Internship"
    patterns = [
        r"\b(?:minimum\s+|at least\s+)?\d+\s*(?:[-–to]+\s*\d+\s*)?\+?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+relevant)?\s+experience\b",
        r"\b(?:0[-–]1|0[-–]2|1[-–]2|1[-–]3|2[-–]4|3[-–]5|5\+)\s*(?:years?|yrs?)\b",
        r"\bfreshers?\b|\bentry[- ]level\b|\bnew grad(?:uate)?\b",
    ]
    for pattern in patterns:
        m = re.search(pattern, combined, re.I)
        if m:
            return re.sub(r"\s+", " ", m.group(0)).strip()[:120]
    return ""


def infer_workplace(location: str, description: str = "", explicit: str = "") -> str:
    """Normalize work arrangement to Remote, Hybrid, On-site, or empty if unknown."""
    raw = (explicit or "").strip().lower()
    if "remote" in raw:
        return "Remote"
    if "hybrid" in raw:
        return "Hybrid"
    if raw in ("onsite", "on-site", "on site", "office", "in-office", "in person"):
        return "On-site"

    loc = (location or "").lower()
    if "remote" in loc or "work from home" in loc or "wfh" in loc:
        return "Remote"
    if "hybrid" in loc:
        return "Hybrid"
    desc_head = (description or "")[:1200].lower()
    if re.search(r"\bfully remote\b|\b100% remote\b|\bremote[- ]first\b", desc_head):
        return "Remote"
    if re.search(r"\bhybrid\b", desc_head):
        return "Hybrid"
    if re.search(r"\bon[- ]site\b|\bin[- ]office\b|\bwork from office\b", desc_head):
        return "On-site"
    return ""


def infer_salary(description: str, explicit: str = "") -> str:
    """Extract salary/compensation only when explicitly stated."""
    if explicit and explicit.strip():
        return explicit.strip()[:180]
    text = description or ""
    patterns = [
        r"(?:₹|INR|Rs\.?)\s*\d[\d,]*(?:\.\d+)?\s*(?:LPA|lakhs?|crores?|k|K|/mo|/month|/year)?(?:\s*[-–to]+\s*(?:₹|INR|Rs\.?)?\s*\d[\d,]*(?:\.\d+)?\s*(?:LPA|lakhs?|crores?|k|K|/mo|/month|/year)?)?",
        r"\$\s*\d[\d,]*(?:\.\d+)?\s*(?:k|K)?\s*[-–to]+\s*\$?\s*\d[\d,]*(?:\.\d+)?\s*(?:k|K)(?:\s*(?:per year|/yr|/year|USD))?",
    ]
    for pattern in patterns:
        m = re.search(pattern, text, re.I)
        if m:
            return re.sub(r"\s+", " ", m.group(0)).strip()[:180]
    return ""


def infer_education(description: str) -> str:
    """Extract education requirement sentence/snippet if explicitly mentioned."""
    text = description or ""
    m = re.search(
        r"(?:bachelor'?s?|master'?s?|b\.?tech|m\.?tech|b\.?e\.?|b\.?sc|m\.?sc|bca|mca|ph\.?d)[^.:\n]{0,120}",
        text,
        re.I,
    )
    if m:
        return re.sub(r"\s+", " ", m.group(0)).strip()[:240]
    lower = text.lower()
    found = [t for t in EDUCATION_TERMS if t in lower]
    return ", ".join(found[:3]) if found else ""


def extract_skills_from_text(text: str) -> list[str]:
    """Extract known technical skills using word-boundary safe matching."""
    lower = f" {(text or '').lower()} "
    found: set[str] = set()
    for skill in KNOWN_SKILLS:
        esc = re.escape(skill)
        if re.search(rf"(?<![a-z0-9]){esc}(?![a-z0-9])", lower):
            found.add(skill)
    return sorted(found)


def split_required_preferred_skills(title: str, description: str) -> tuple[list[str], list[str]]:
    """Split detected skills into required vs preferred based on section headings."""
    desc = description or ""
    pref_match = re.search(
        r"(?:preferred|nice to have|bonus|good to have|plus|optional|desirable)[^:.\n]*[:\n](.*)",
        desc,
        re.I | re.S,
    )
    if pref_match:
        split_pos = pref_match.start()
        req_text = f"{title} {desc[:split_pos]}"
        pref_text = pref_match.group(1)[:4000]
        required = extract_skills_from_text(req_text)
        preferred = [s for s in extract_skills_from_text(pref_text) if s not in required]
        return required, preferred
    return extract_skills_from_text(f"{title} {desc}"), []
