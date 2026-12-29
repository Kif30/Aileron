"""Modular ATS and career-site connector engine for JobPilot."""

from app.connectors.ats_detect import detect_ats
from app.connectors.base import ConnectorResult, NormalizedJob
from app.connectors.registry import SUPPORTED_PROVIDERS, fetch_company_jobs, get_connector_catalog

__all__ = [
    "ConnectorResult",
    "NormalizedJob",
    "SUPPORTED_PROVIDERS",
    "detect_ats",
    "fetch_company_jobs",
    "get_connector_catalog",
]
