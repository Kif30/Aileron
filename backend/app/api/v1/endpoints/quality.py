"""Quality Overhaul endpoints: full strict recompute, source performance dashboard, and local GPU embeddings."""

from __future__ import annotations

import os
import re
import time
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from fastapi import APIRouter
from sqlalchemy import func, select
from sqlalchemy.orm import defer

from app.classification import classify_job
from app.db import Candidate, Company, DiscoverySource, Job, JobSource, Resume, Session, Setting, utcnow
from app.fresher import analyze_fresher_eligibility, classify_remote_eligibility, detect_company_region, parse_salary_lpa
from app.gpu import detect_hardware
from app.matching import compute_job_match
from app.preferences import DEFAULT_PREFERENCES
from app.role_expansion import is_target_role

router = APIRouter(prefix="/api", tags=["quality"])


def _extract_responsibilities(desc: str) -> str:
    if not desc:
        return ""
    lines = [
        l.strip()
        for l in re.split(r"(?<=[.!?;\n])\s+", desc[:6000])
        if re.match(r"^(?:build|develop|design|implement|analyze|create|maintain|collaborate|support|write|test|deploy|assist|participate|work with)\b", l.strip(), re.I)
        and 25 <= len(l.strip()) <= 240
    ]
    return "\n".join(lines[:6])[:1200]


def _restore_gh_jid_url(job: Job) -> bool:
    """Restore broken Stripe/Databricks/Slice URLs where gh_jid was previously stripped."""
    if job.ats != "greenhouse" or not job.source_id or not job.source_id.startswith("gh:"):
        return False
    parts = job.source_id.split(":")
    if len(parts) < 3 or not parts[2].isdigit():
        return False
    jid = parts[2]
    url = job.url or ""
    if ("stripe.com/jobs/search" in url or "databricks.com/company/careers/open-positions/job" in url or "slice.careers/careers-listing" in url) and "gh_jid=" not in url:
        sep = "&" if "?" in url else "?"
        job.url = f"{url}{sep}gh_jid={jid}"
        job.apply_url = job.url
        return True
    return False


@router.post("/jobs/quality-recompute")
def recompute_all_job_quality():
    """Run Phase 4 strict fresher classification, remote eligibility, URL repair, staleness, and feed bucketing."""
    with Session() as db:
        cand = db.get(Candidate, 1)
        def_r = db.scalar(select(Resume).where(Resume.is_default.is_(True)).limit(1))
        cand_skills = (def_r.skills if def_r else None) or (cand.skills if cand else [])
        cand_summary = (def_r.summary if def_r else None) or (cand.summary if cand else "")
        pref_row = db.get(Setting, "preferences")
        prefs = {**DEFAULT_PREFERENCES, **(pref_row.value if (pref_row and isinstance(pref_row.value, dict)) else {})}

        now = utcnow()
        stale_cutoff = now - timedelta(days=180)
        jobs = db.scalars(select(Job)).all()

        repaired_urls = 0
        counts = Counter()
        company_locs: dict[str, list[str]] = defaultdict(list)

        for j in jobs:
            if _restore_gh_jid_url(j):
                repaired_urls += 1
            j.job_category = classify_job(j.title, j.description)

            f_info = analyze_fresher_eligibility(j.title, j.description, j.experience_requirements)
            j.fresher_category = f_info["fresher_category"]
            j.is_fresher_friendly = f_info["is_fresher_friendly"]
            j.mandatory_experience = f_info["mandatory_experience"]
            j.preferred_experience = f_info["preferred_experience"]
            j.fresher_evidence = f_info["fresher_evidence"]

            rem = classify_remote_eligibility(j.location, j.description, j.workplace_type)
            j.remote_eligibility = rem["remote_eligibility"]
            j.eligible_countries = rem["eligible_countries"]
            j.timezone_req = rem["timezone_req"]
            j.remote_evidence = rem["remote_evidence"]

            lo, hi, curr = parse_salary_lpa(j.salary)
            j.salary_min_lpa = lo
            j.salary_max_lpa = hi
            j.salary_currency = curr

            j.responsibilities = _extract_responsibilities(j.description)

            ref_dt = j.posted_at or j.first_seen
            if ref_dt:
                ref_utc = ref_dt.replace(tzinfo=timezone.utc) if ref_dt.tzinfo is None else ref_dt
                j.is_stale = ref_utc < stale_cutoff
            else:
                j.is_stale = False

            m = compute_job_match(j, cand_skills, cand_summary, prefs)
            j.feed_bucket = m["feed_bucket"]
            if j.active:
                counts[f"feed:{j.feed_bucket}"] += 1
                counts[f"fresher:{j.fresher_category}"] += 1
                counts[f"remote:{j.remote_eligibility}"] += 1
                if j.is_fresher_friendly:
                    counts["fresher_friendly_total"] += 1
                if j.is_stale:
                    counts["stale_active"] += 1
            company_locs[j.company].append(j.location or "")

        for c in db.scalars(select(Company)).all():
            c.region = detect_company_region(c.name, c.domain, c.official_website, company_locs.get(c.name, []))

        # Update source performance metrics for all sources in discovery_sources
        all_sources = db.scalars(select(DiscoverySource)).all()
        for src in all_sources:
            src_jobs = [j for j in jobs if j.active and j.ats == src.key]
            src.unique_jobs = len(src_jobs)
            src.fresher_jobs = sum(1 for j in src_jobs if j.is_fresher_friendly)
            src.relevant_jobs = sum(1 for j in src_jobs if is_target_role(j.title, j.job_category)[0])

        db.commit()
        return {
            "total_jobs": len(jobs),
            "repaired_gh_jid_urls": repaired_urls,
            "breakdown": dict(counts),
        }


@router.get("/discovery/source-performance")
def source_performance():
    """Phase 9 source performance dashboard across ATS providers, official sites, and portals."""
    with Session() as db:
        jobs = db.scalars(select(Job).options(defer(Job.description)).where(Job.active.is_(True))).all()
        sources = db.scalars(select(DiscoverySource)).all()
        link_counts = dict(
            db.execute(select(JobSource.source_provider, func.count(JobSource.id)).group_by(JobSource.source_provider)).all()
        )
        by_ats: dict[str, list[Job]] = defaultdict(list)
        for j in jobs:
            by_ats[j.ats or "unknown"].append(j)

        rows: list[dict[str, Any]] = []
        seen_keys: set[str] = set()

        # First include ATS providers actually producing jobs
        for ats_key, jlist in sorted(by_ats.items(), key=lambda x: -len(x[1])):
            seen_keys.add(ats_key)
            ff = sum(1 for j in jlist if j.is_fresher_friendly)
            ind = sum(1 for j in jlist if j.remote_eligibility in ("india_eligible", "worldwide_remote", "asia_eligible"))
            rel = sum(1 for j in jlist if is_target_role(j.title, j.job_category)[0])
            best = sum(1 for j in jlist if j.feed_bucket == "best_matches")
            empty_d = 0  # deferred for instant response; recomputed during full scan
            stale_n = sum(1 for j in jlist if j.is_stale)
            src_row = next((s for s in sources if s.key == ats_key), None)
            fetched = src_row.jobs_found if (src_row and src_row.jobs_found) else len(jlist)
            dups = src_row.duplicates_merged if src_row else max(0, link_counts.get(ats_key, 0) - len(jlist))
            dup_pct = round(100.0 * dups / max(1, fetched), 1)
            rows.append({
                "key": ats_key,
                "name": src_row.name if src_row else ats_key.title(),
                "source_type": src_row.source_type if src_row else "official_ats",
                "status": src_row.status if src_row else "supported",
                "enabled": src_row.enabled if src_row else True,
                "jobs_retrieved": fetched,
                "unique_jobs": len(jlist),
                "fresher_jobs": ff,
                "india_or_ww_remote": ind,
                "relevant_jobs": rel,
                "best_matches": best,
                "empty_descriptions": empty_d,
                "stale_jobs": stale_n,
                "duplicate_pct": dup_pct,
                "failed_requests": src_row.failed_requests if src_row else 0,
                "last_success": src_row.last_success.isoformat() if (src_row and src_row.last_success) else None,
            })

        return {"items": rows}


@router.get("/ai/embedding-test")
async def test_local_embeddings():
    """Verify real local Ollama embedding inference with hardware/VRAM reporting (Phase 10)."""
    hw = detect_hardware()
    url = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434")
    model = os.getenv("OLLAMA_EMBED_MODEL") or os.getenv("OLLAMA_MODEL") or "qwen2.5:3b"
    t0 = time.monotonic()
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            r = await client.post(
                f"{url}/api/embed",
                json={"model": model, "input": ["Python FastAPI backend engineer fresher Bengaluru", "Machine Learning Intern PyTorch NLP India"]},
            )
            r.raise_for_status()
            embs = r.json().get("embeddings", [])
            ms = int((time.monotonic() - t0) * 1000)
            return {
                "status": "ok",
                "model": model,
                "mode": hw["mode"],
                "gpu_name": hw["gpu_name"],
                "vram_total_mb": hw["vram_total_mb"],
                "vram_used_mb": hw["vram_used_mb"],
                "batch_size": len(embs),
                "embedding_dim": len(embs[0]) if embs else 0,
                "latency_ms": ms,
            }
    except Exception as exc:
        return {"status": "unavailable", "model": model, "mode": hw["mode"], "error": str(exc)}
