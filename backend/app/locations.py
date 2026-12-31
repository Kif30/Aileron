"""Single source of truth for Bengaluru, Tumakuru, Karnataka & India remote location matching."""

from __future__ import annotations

import re

BENGALURU_TERMS: tuple[str, ...] = (
    "bengaluru",
    "bangalore",
    "bangalore urban",
    "bengaluru urban",
    "electronic city",
    "electronics city",
    "whitefield",
    "marathahalli",
    "bellandur",
    "sarjapur road",
    "sarjapur",
    "outer ring road",
    "koramangala",
    "indiranagar",
    "indira nagar",
    "hsr layout",
    "hebbal",
    "manyata tech park",
    "manyata",
    "bagmane tech park",
    "bagmane",
    "domlur",
    "yelahanka",
    "jayanagar",
    "jp nagar",
    "btm layout",
    "embassy tech village",
    "rmz ecospace",
    "bannerghatta road",
    "malleshwaram",
    "rajajinagar",
    "mg road",
    "ulsoor",
    "yeshwanthpur",
    "kr puram",
)

BENGALURU_LOCATION_RE = re.compile(
    r"\b(" + "|".join(re.escape(t) for t in BENGALURU_TERMS) + r")\b",
    re.I,
)

TUMAKURU_LOCATION_RE = re.compile(r"\b(tumakuru|tumkur)\b", re.I)

INDIA_LOCATION_RE = re.compile(
    r"\b("
    r"india|bengaluru|bangalore|tumakuru|tumkur|karnataka|hyderabad|pune|mumbai|chennai|"
    r"delhi|ncr|noida|gurgaon|gurugram|kolkata|ahmedabad|jaipur|kochi|indore|chandigarh|"
    r"electronic city|whitefield|marathahalli|bellandur|sarjapur|outer ring road|"
    r"koramangala|indiranagar|hsr layout|hebbal|manyata|bagmane|domlur|yelahanka"
    r")\b",
    re.I,
)


def is_bengaluru_location(location: str) -> bool:
    """Strictly check the ACTUAL vacancy location field (never company HQ)."""
    return bool(BENGALURU_LOCATION_RE.search(location or ""))


def is_tumakuru_location(location: str) -> bool:
    return bool(TUMAKURU_LOCATION_RE.search(location or ""))


def is_india_remote_eligible(location: str, workplace_type: str, remote_eligibility: str) -> bool:
    """Return True for Remote jobs explicitly available to candidates residing in India."""
    if remote_eligibility not in ("india_eligible", "worldwide_remote", "asia_eligible"):
        return False
    combined = f"{location or ''} {workplace_type or ''}".lower()
    return "remote" in combined or "anywhere" in combined or "worldwide" in combined or "wfh" in combined


def is_bengaluru_or_india_remote(location: str, workplace_type: str, remote_eligibility: str) -> bool:
    return is_bengaluru_location(location) or is_india_remote_eligible(location, workplace_type, remote_eligibility)


def match_bengaluru_locality(location: str) -> str:
    """Return the matched Bengaluru locality/city label, or empty string."""
    m = BENGALURU_LOCATION_RE.search(location or "")
    return m.group(0) if m else ""
