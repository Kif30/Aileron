"""FastAPI endpoints for Hybrid Discovery Sources, Portal Scanning, Hardware Status, and Company Radar."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from sqlalchemy import func, select

from app.connectors.portals import PORTAL_HANDLERS, SOURCE_CATALOG
from app.db import Company, DiscoverySource, Job, JobSource, Session, utcnow
from app.gpu import detect_hardware
from app.reconciliation import reconcile_portal_jobs

router = APIRouter(prefix="/api", tags=["hybrid-discovery"])


def seed_discovery_sources(db) -> None:
    """Ensure every source in SOURCE_CATALOG exists in discovery_sources (idempotent)."""
    existing = {s.key: s for s in db.scalars(select(DiscoverySource)).all()}
    for entry in SOURCE_CATALOG:
        if entry["key"] not in existing:
            db.add(
                DiscoverySource(
                    key=entry["key"],
                    name=entry["name"],
                    source_type=entry["source_type"],
                    access_method=entry["access_method"],
                    status=entry["status"],
                    enabled=(entry["status"] == "supported"),
                    notes=entry["notes"],
                )
            )
    db.commit()


@router.get("/discovery/sources")
def list_discovery_sources():
    with Session() as db:
        seed_discovery_sources(db)
        rows = db.scalars(select(DiscoverySource).order_by(DiscoverySource.source_type.asc(), DiscoverySource.status.asc(), DiscoverySource.name.asc())).all()
        merged_total = db.scalar(select(func.count()).select_from(JobSource)) or 0
        return {
            "items": [
                {
                    "id": s.id,
                    "key": s.key,
                    "name": s.name,
                    "source_type": s.source_type,
                    "access_method": s.access_method,
                    "status": s.status,
                    "enabled": s.enabled,
                    "rate_limit": s.rate_limit,
                    "last_run": s.last_run.isoformat() if s.last_run else None,
                    "last_success": s.last_success.isoformat() if s.last_success else None,
                    "jobs_found": s.jobs_found,
                    "companies_found": s.companies_found,
                    "last_error": s.last_error or "",
                    "notes": s.notes or "",
                }
                for s in rows
            ],
            "total_source_links": merged_total,
        }


@router.patch("/discovery/sources/{key}")
def toggle_discovery_source(key: str, payload: dict[str, Any]):
    with Session() as db:
        seed_discovery_sources(db)
        s = db.scalar(select(DiscoverySource).where(DiscoverySource.key == key))
        if not s:
            raise HTTPException(404, f"Source '{key}' not found")
        if "enabled" in payload:
            s.enabled = bool(payload["enabled"])
        db.commit()
        return {"key": s.key, "enabled": s.enabled}


async def run_single_portal(key: str) -> dict[str, Any]:
    handler = PORTAL_HANDLERS.get(key)
    if not handler:
        raise HTTPException(400, f"Source '{key}' is unsupported or requires a manual API key. JobPilot will not bypass access controls.")
    with Session() as db:
        seed_discovery_sources(db)
        src = db.scalar(select(DiscoverySource).where(DiscoverySource.key == key))
        if src:
            src.last_run = utcnow()
            db.commit()
    try:
        jobs = await handler()
        with Session() as db:
            stats = reconcile_portal_jobs(db, key, jobs)
            src = db.scalar(select(DiscoverySource).where(DiscoverySource.key == key))
            if src:
                src.last_success = utcnow()
                src.jobs_found = stats["fetched"]
                src.last_error = ""
                db.commit()
        return {"source": key, "status": "completed", **stats}
    except Exception as exc:
        err = str(exc)[:500]
        with Session() as db:
            src = db.scalar(select(DiscoverySource).where(DiscoverySource.key == key))
            if src:
                src.last_error = err
                db.commit()
        return {"source": key, "status": "failed", "error": err, "fetched": 0, "new": 0, "merged_duplicates": 0}


@router.post("/discovery/sources/{key}/scan")
async def scan_single_portal(key: str):
    return await run_single_portal(key)


@router.post("/discovery/portals/scan-all")
async def scan_all_portals():
    with Session() as db:
        seed_discovery_sources(db)
        enabled_keys = [
            s.key for s in db.scalars(
                select(DiscoverySource).where(
                    DiscoverySource.source_type == "portal",
                    DiscoverySource.status == "supported",
                    DiscoverySource.enabled.is_(True),
                )
            ).all()
        ]
    results = []
    totals = {"fetched": 0, "new": 0, "merged_duplicates": 0, "failed": 0}
    for key in enabled_keys:
        res = await run_single_portal(key)
        results.append(res)
        if res["status"] == "completed":
            totals["fetched"] += res["fetched"]
            totals["new"] += res["new"]
            totals["merged_duplicates"] += res["merged_duplicates"]
        else:
            totals["failed"] += 1
    return {"totals": totals, "sources": results}


@router.post("/discovery/region/{region}/scan")
async def scan_region_companies(region: str):
    from app.main import scan
    with Session() as db:
        comps = db.scalars(select(Company).where(Company.verification == "verified")).all()
        if region == "remote":
            ids = [c.id for c in comps if c.region in ("india_remote", "worldwide_remote")]
        else:
            ids = [c.id for c in comps if c.region == region]
    if not ids:
        return {"region": region, "companies_scanned": 0, "new_jobs": 0, "message": f"No verified companies tagged for '{region}' yet."}
    res = await scan(company_ids=ids)
    res["region"] = region
    return res


@router.get("/discovery/hardware")
def get_hardware_status():
    from app.main import ollama_status
    return {"hardware": detect_hardware(), "ollama": ollama_status()}


@router.get("/radar/companies")
def company_radar(region: str = "", ats: str = "", verification: str = "", hiring_only: bool = False):
    with Session() as db:
        comps = db.scalars(select(Company).order_by(Company.name.asc())).all()
        jobs = db.scalars(select(Job).where(Job.active.is_(True))).all()
        out = []
        for c in comps:
            if region and c.region != region:
                continue
            if ats and c.ats != ats:
                continue
            if verification and c.verification != verification:
                continue
            c_jobs = [j for j in jobs if j.company == c.name]
            ff = [j for j in c_jobs if j.is_fresher_friendly]
            if hiring_only and not c_jobs:
                continue
            out.append({
                "id": c.id,
                "name": c.name,
                "domain": c.domain,
                "careers_url": c.careers_url,
                "ats": c.ats,
                "verification": c.verification,
                "region": c.region,
                "industry": c.industry or "Technology",
                "company_size": c.company_size or "Unspecified",
                "open_jobs": len(c_jobs),
                "fresher_jobs": len(ff),
                "last_scan": c.last_scan.isoformat() if c.last_scan else None,
            })
        return {"items": out, "total": len(out)}
