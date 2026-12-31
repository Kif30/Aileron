"""Real Discovery Pipeline Diagnostics & Source Health Endpoint."""

from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import APIRouter
from sqlalchemy import func, select
from sqlalchemy.orm import defer

from app.applied_guard import build_applied_index, is_job_suppressed
from app.db import Company, CompanyScanLog, DiscoverySource, Job, JobSource, ScanRun, Session, utcnow
from app.fresher import EXPERIENCE_BUCKET_LABELS
from app.locations import is_bengaluru_location, is_india_remote_eligible
from app.role_expansion import generate_search_queries, is_target_role

router = APIRouter(prefix="/api/discovery", tags=["diagnostics"])


def _next_daily_scan_iso() -> str:
    """APScheduler runs daily at 06:00 Asia/Kolkata."""
    ist = ZoneInfo("Asia/Kolkata")
    now_ist = datetime.now(ist)
    nxt = now_ist.replace(hour=6, minute=0, second=0, microsecond=0)
    if nxt <= now_ist:
        nxt += timedelta(days=1)
    return nxt.isoformat()


@router.get("/diagnostics")
def get_discovery_diagnostics():
    """Return 100% live database funnel counts, rejection reasons, source health, and query plan."""
    with Session() as db:
        comps = db.scalars(select(Company)).all()
        sources = db.scalars(select(DiscoverySource).order_by(DiscoverySource.source_type.asc(), DiscoverySource.name.asc())).all()
        jobs = db.scalars(select(Job).options(defer(Job.description))).all()
        scans = db.scalars(select(ScanRun).order_by(ScanRun.id.desc()).limit(15)).all()
        scan_logs_ok = db.scalar(select(func.count()).select_from(CompanyScanLog).where(CompanyScanLog.status == "completed")) or 0
        scan_logs_fail = db.scalar(select(func.count()).select_from(CompanyScanLog).where(CompanyScanLog.status == "failed")) or 0
        source_links = db.scalar(select(func.count()).select_from(JobSource)) or 0
        applied_idx = build_applied_index(db)

        # Companies summary
        c_ver = Counter(c.verification for c in comps)
        c_ats = Counter((c.ats or "unknown") for c in comps)
        c_with_url = sum(1 for c in comps if (c.careers_url or "").strip())
        c_scanned_ok = sum(1 for c in comps if c.last_successful_scan is not None or (c.last_scan is not None and not (c.last_error or "").strip()))
        c_failing = sum(1 for c in comps if c.verification == "failed" or bool((c.last_error or "").strip()))
        c_blr = sum(1 for c in comps if c.bengaluru_verified or c.region == "bengaluru")

        # Jobs funnel & rejection breakdown
        active_jobs = [j for j in jobs if j.active]
        inactive_jobs = [j for j in jobs if not j.active]

        fp_counts = Counter(j.fingerprint for j in active_jobs if j.fingerprint)
        dup_fp = sum(cnt - 1 for cnt in fp_counts.values() if cnt > 1)

        by_bucket = Counter()
        by_exp_bucket = Counter()
        by_fresher_cat = Counter()
        by_ats = Counter()
        by_remote = Counter()
        rejections = Counter()

        fresher_total = 0
        blr_total = 0
        blr_fresher = 0
        blr_tech_fresher = 0
        blr_nontech_fresher = 0
        blr_unclear = 0
        blr_exp_only = 0
        blr_remote_or_loc_total = 0
        rem_india_total = 0
        empty_jd = 0
        applied_sup = 0

        for j in inactive_jobs:
            rejections["inactive_or_expired"] += 1

        for j in active_jobs:
            sup, _ = is_job_suppressed(j, applied_idx)
            if sup:
                applied_sup += 1
                rejections["applied_suppressed"] += 1

            loc = j.location or ""
            wp = j.workplace_type or ""
            rem = j.remote_eligibility or "eligibility_unclear"
            fc = j.fresher_category or "experience_unclear"
            is_ff = bool(j.is_fresher_friendly)
            cat = j.job_category or "technical"
            fb = j.feed_bucket or "needs_review"
            in_blr = is_bengaluru_location(loc)
            in_rem = is_india_remote_eligible(loc, wp, rem)

            by_bucket[fb] += 1
            by_exp_bucket[EXPERIENCE_BUCKET_LABELS.get(fc, "Experience unclear")] += 1
            by_fresher_cat[fc] += 1
            by_ats[j.ats or "unknown"] += 1
            by_remote[rem] += 1

            if is_ff:
                fresher_total += 1
            if in_blr:
                blr_total += 1
                if is_ff:
                    blr_fresher += 1
                    if cat == "non_technical":
                        blr_nontech_fresher += 1
                    else:
                        blr_tech_fresher += 1
                elif fc == "experience_unclear":
                    blr_unclear += 1
                elif fc == "experienced_only":
                    blr_exp_only += 1
            if in_rem:
                rem_india_total += 1
            if in_blr or in_rem:
                blr_remote_or_loc_total += 1

            # Honest rejection/retention reasons (mutually prioritized)
            ev = (j.fresher_evidence or "").lower()
            is_rel, role_group = is_target_role(j.title, cat)
            if fc == "experienced_only":
                if "title indicates experienced/senior" in ev:
                    rejections["senior_or_leadership_title"] += 1
                else:
                    rejections["requires_more_than_2_years"] += 1
            elif rem == "country_restricted":
                rejections["outside_india_country_restricted"] += 1
            elif not is_rel and not is_ff:
                rejections[f"off_target_role ({role_group})"] += 1
            elif fc == "experience_unclear":
                rejections["ambiguous_experience_retained_for_review"] += 1

            if not (j.fresher_evidence or "").strip():
                empty_jd += 1

        # Scan stats
        last_ok_scan = next((r for r in scans if r.status in ("completed", "partial")), None)
        total_fetched_recorded = sum(r.fetched_jobs or 0 for r in scans[:5])

        # Source health counts
        src_enabled = sum(1 for s in sources if s.enabled)
        src_failing = sum(1 for s in sources if (s.last_error or "").strip())
        src_supported = sum(1 for s in sources if s.status in ("supported", "supported_limited"))
        src_unsupported = sum(1 for s in sources if s.status in ("unsupported", "api_disallowed", "blocked_or_restricted"))

        return {
            "generated_at": utcnow().isoformat(),
            "companies": {
                "discovered": len(comps),
                "verified": c_ver.get("verified", 0),
                "needs_review": c_ver.get("needs_review", 0),
                "failed": c_ver.get("failed", 0),
                "verification_pending": c_ver.get("verification_pending", 0),
                "unprobed_discovered": c_ver.get("discovered", 0),
                "with_careers_url": c_with_url,
                "scanned_successfully": c_scanned_ok,
                "failing": c_failing,
                "bengaluru_verified": c_blr,
                "by_ats": dict(c_ats.most_common()),
            },
            "sources": {
                "total": len(sources),
                "enabled": src_enabled,
                "supported": src_supported,
                "failing": src_failing,
                "unsupported_or_restricted": src_unsupported,
                "scan_logs_completed": scan_logs_ok,
                "scan_logs_failed": scan_logs_fail,
                "items": [
                    {
                        "key": s.key,
                        "name": s.name,
                        "source_type": s.source_type,
                        "status": s.status,
                        "enabled": s.enabled,
                        "jobs_found": s.jobs_found,
                        "companies_found": s.companies_found,
                        "last_error": s.last_error or "",
                        "last_success": s.last_success.isoformat() if s.last_success else None,
                    }
                    for s in sources
                ],
            },
            "jobs": {
                "stored_total": len(jobs),
                "fetched_recent_scans": total_fetched_recorded,
                "active": len(active_jobs),
                "expired_inactive": len(inactive_jobs),
                "duplicates_detected": dup_fp,
                "source_links": source_links,
                "fresher_eligible": fresher_total,
                "bengaluru_total": blr_total,
                "bengaluru_fresher": blr_fresher,
                "bengaluru_technical_fresher": blr_tech_fresher,
                "bengaluru_nontechnical_fresher": blr_nontech_fresher,
                "bengaluru_unclear_retained": blr_unclear,
                "bengaluru_experienced_only": blr_exp_only,
                "remote_india_eligible": rem_india_total,
                "bengaluru_or_remote_india": blr_remote_or_loc_total,
                "applied_suppressed": applied_sup,
                "empty_evidence": empty_jd,
                "by_feed_bucket": dict(by_bucket),
                "by_experience_bucket": dict(by_exp_bucket),
                "by_fresher_category": dict(by_fresher_cat),
                "by_remote_eligibility": dict(by_remote),
                "by_ats": dict(by_ats.most_common()),
            },
            "rejections": [
                {"reason": k, "count": v}
                for k, v in rejections.most_common()
            ],
            "scans": {
                "last_successful_scan": (last_ok_scan.finished or last_ok_scan.started).isoformat() if last_ok_scan else None,
                "last_successful_run_id": last_ok_scan.id if last_ok_scan else None,
                "next_scheduled_scan": _next_daily_scan_iso(),
                "recent_runs": [
                    {
                        "id": r.id,
                        "status": r.status,
                        "started": r.started.isoformat() if r.started else None,
                        "finished": r.finished.isoformat() if r.finished else None,
                        "companies_scanned": r.companies_scanned,
                        "fetched_jobs": r.fetched_jobs,
                        "new_jobs": r.new_jobs,
                        "updated_jobs": r.updated_jobs,
                        "closed_jobs": r.closed_jobs,
                    }
                    for r in scans[:8]
                ],
            },
            "sample_queries": generate_search_queries(max_queries=18),
        }
