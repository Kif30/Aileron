"""FastAPI endpoints for Bengaluru Company Discovery, Incremental Monitoring & Coverage."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter

from app.bengaluru_discovery import (
    discover_bengaluru_companies,
    get_bengaluru_coverage,
    monitor_bengaluru_vacancies,
)

router = APIRouter(prefix="/api/discovery/bengaluru", tags=["bengaluru-discovery"])


@router.get("/coverage")
def bengaluru_coverage():
    return get_bengaluru_coverage()


@router.post("/run")
async def run_bengaluru_company_discovery(payload: dict[str, Any] | None = None):
    body = payload or {}
    sources = body.get("sources")
    probe_limit = int(body.get("probe_limit", 25))
    max_per_source = int(body.get("max_per_source", 120))
    return await discover_bengaluru_companies(
        sources=sources if isinstance(sources, list) else None,
        probe_limit=max(0, min(probe_limit, 60)),
        max_per_source=max(10, min(max_per_source, 400)),
    )


@router.post("/monitor")
async def run_bengaluru_vacancy_monitor(payload: dict[str, Any] | None = None):
    body = payload or {}
    limit = int(body.get("limit", 20))
    return await monitor_bengaluru_vacancies(limit=max(1, min(limit, 50)))
