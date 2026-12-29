"""System diagnostics & scan history tools for the JobPilot AI Agent."""

from __future__ import annotations

from typing import Any

from sqlalchemy import func, select

from app.agents.tool_registry import registry
from app.db import Company, Job, ScanRun, Session


def check_system_health() -> dict[str, Any]:
    from app.main import discovery_health, ollama_status
    dh = discovery_health()
    return {
        "database": "connected",
        "ollama": ollama_status()["status"],
        "verified_companies": dh["verified_companies"],
        "failed_companies": dh["failed_companies"],
        "active_jobs": dh["jobs_open"],
        "next_scheduled_scan": dh["next_scheduled_scan"],
    }


def check_ollama_status() -> dict[str, Any]:
    from app.main import ollama_status
    return ollama_status()


def get_discovery_statistics() -> dict[str, Any]:
    with Session() as db:
        total_jobs = db.scalar(select(func.count()).select_from(Job).where(Job.active.is_(True))) or 0
        tech_jobs = db.scalar(select(func.count()).select_from(Job).where(Job.active.is_(True), Job.job_category == "technical")) or 0
        nontech_jobs = db.scalar(select(func.count()).select_from(Job).where(Job.active.is_(True), Job.job_category == "non_technical")) or 0
        verified = db.scalar(select(func.count()).select_from(Company).where(Company.verification == "verified")) or 0
        failed = db.scalar(select(func.count()).select_from(Company).where(Company.verification == "failed")) or 0
        return {
            "active_jobs": total_jobs,
            "technical_jobs": tech_jobs,
            "non_technical_jobs": nontech_jobs,
            "verified_companies": verified,
            "failed_companies": failed,
        }


def get_scan_history(limit: int = 5) -> dict[str, Any]:
    with Session() as db:
        rows = db.scalars(select(ScanRun).order_by(ScanRun.started.desc()).limit(max(1, min(int(limit or 5), 20)))).all()
        return {
            "runs": [
                {
                    "id": r.id,
                    "started": r.started.isoformat(),
                    "status": r.status,
                    "companies_scanned": r.companies_scanned,
                    "jobs_fetched": r.fetched_jobs,
                    "new_jobs": r.new_jobs,
                    "updated_jobs": r.updated_jobs,
                    "errors_count": len(r.errors or []),
                }
                for r in rows
            ]
        }


def register_system_tools() -> None:
    registry.register("check_system_health", "Check database, Ollama, company verification, and job stats.", "system", check_system_health)
    registry.register("check_ollama_status", "Check local Ollama server connectivity and installed models.", "system", check_ollama_status)
    registry.register("get_discovery_statistics", "Get counts of active technical/non-technical jobs and companies.", "system", get_discovery_statistics)
    registry.register("get_scan_history", "Inspect recent automated and manual scan runs.", "system", get_scan_history, optional_args=["limit"])
