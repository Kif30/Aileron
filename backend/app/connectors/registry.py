"""Connector registry and unified fetch dispatcher."""

from __future__ import annotations

from app.connectors.ats_detect import detect_ats
from app.connectors.ats_providers import (
    AshbyConnector,
    BreezyHRConnector,
    GreenhouseConnector,
    LeverConnector,
    RecruiteeConnector,
    SmartRecruitersConnector,
    UnsupportedATSConnector,
    WorkableConnector,
    WorkdayConnector,
)
from app.connectors.base import BaseConnector, ConnectorResult
from app.connectors.web_extractors import fetch_html_careers, fetch_rss_or_atom, fetch_sitemap_jobs

CONNECTORS: dict[str, BaseConnector] = {
    "greenhouse": GreenhouseConnector(),
    "lever": LeverConnector(),
    "ashby": AshbyConnector(),
    "workday": WorkdayConnector(),
    "smartrecruiters": SmartRecruitersConnector(),
    "recruitee": RecruiteeConnector(),
    "breezyhr": BreezyHRConnector(),
    "workable": WorkableConnector(),
    "icims": UnsupportedATSConnector(
        "icims",
        "iCIMS",
        "iCIMS portals generally do not expose a stable unauthenticated cross-tenant JSON API. Use JSON-LD/sitemap fallback or verify an employer-provided public feed.",
    ),
    "oracle": UnsupportedATSConnector(
        "oracle",
        "Oracle Recruiting",
        "Oracle Recruiting Cloud has no stable unauthenticated cross-tenant public job-board API. Configure an official public feed if the employer exposes one.",
    ),
    "successfactors": UnsupportedATSConnector(
        "successfactors",
        "SAP SuccessFactors",
        "SAP SuccessFactors has no stable unauthenticated cross-tenant public job-board API. Configure an official public feed if the employer exposes one.",
    ),
}

SUPPORTED_PROVIDERS = tuple(k for k, v in CONNECTORS.items() if v.status != "unsupported_without_public_feed")


def get_connector_catalog() -> dict[str, dict[str, str]]:
    """Return metadata for every known ATS provider and fallback method."""
    catalog = {
        key: {
            "name": conn.display_name,
            "status": conn.status,
        }
        for key, conn in CONNECTORS.items()
    }
    catalog["jsonld"] = {"name": "JSON-LD JobPosting", "status": "fallback_supported"}
    catalog["rss"] = {"name": "RSS / Atom Feed", "status": "fallback_supported"}
    catalog["sitemap"] = {"name": "XML Sitemap", "status": "fallback_supported"}
    return catalog


async def fetch_company_jobs(company_name: str, careers_url: str, ats: str = "auto") -> ConnectorResult:
    """Fetch normalized job listings using the best available public connector."""
    detected, token = detect_ats(careers_url)
    provider = (ats or "auto").lower()
    if provider in ("auto", "unknown", "html"):
        provider = detected

    # Explicit RSS/Atom URL
    lower_url = (careers_url or "").lower()
    if provider == "rss" or lower_url.endswith((".rss", ".xml", "/feed", "/feed/")):
        if "sitemap" in lower_url:
            return await fetch_sitemap_jobs(company_name, careers_url)
        res = await fetch_rss_or_atom(company_name, careers_url)
        if res.jobs:
            return res

    # Direct ATS connector
    if provider in CONNECTORS:
        conn = CONNECTORS[provider]
        if conn.status != "unsupported_without_public_feed":
            return await conn.fetch(company_name, careers_url, token=token)
        # For iCIMS/Oracle/SuccessFactors try JSON-LD fallback before raising
        try:
            html_res = await fetch_html_careers(company_name, careers_url)
            if html_res.jobs:
                return html_res
        except RuntimeError:
            pass
        return await conn.fetch(company_name, careers_url, token=token)

    # Permitted public career-page fallbacks (JSON-LD -> RSS -> XML Sitemap)
    html_res = await fetch_html_careers(company_name, careers_url)
    if html_res.jobs:
        return html_res

    sitemap_res = await fetch_sitemap_jobs(company_name, careers_url)
    if sitemap_res.jobs:
        return sitemap_res

    raise RuntimeError(
        html_res.error
        or f"No supported public ATS or structured JobPosting data found at {careers_url} (detected: {detected})."
    )
