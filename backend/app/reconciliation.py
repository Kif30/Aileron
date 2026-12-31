"""Hybrid cross-source reconciliation & provenance tracking.

Deduplicates jobs across official company websites and third-party portals,
linking multiple source records to the SAME canonical Job ID and always
preferring verified official employer descriptions over portal snippets.
"""

from __future__ import annotations

import re
from typing import Any

from sqlalchemy import select

from app.applied_guard import build_applied_index, build_company_domain_map, is_job_suppressed, populate_job_dedup_keys
from app.classification import classify_job
from app.connectors.base import NormalizedJob
from app.db import Job, JobSource, utcnow
from app.fresher import classify_fresher_eligibility, classify_remote_eligibility, parse_salary_lpa
from app.normalize import canonicalize_url, job_fingerprint


def _norm_key(title: str, company: str) -> str:
    t = re.sub(r"[^a-z0-9]+", " ", (title or "").lower()).strip()
    c = re.sub(r"[^a-z0-9]+", " ", (company or "").lower()).strip()
    return f"{c}|{t}"


def reconcile_portal_jobs(db, provider: str, jobs: list[NormalizedJob]) -> dict[str, int]:
    """Upsert portal jobs into canonical `jobs`, merging duplicates with `job_sources`."""
    now = utcnow()
    domain_map = build_company_domain_map(db)
    applied_idx = build_applied_index(db)
    existing_by_source = {j.source_id: j for j in db.scalars(select(Job)).all()}
    existing_by_url = {canonicalize_url(j.url): j for j in existing_by_source.values() if j.url}
    existing_by_key = {_norm_key(j.title, j.company): j for j in existing_by_source.values()}

    new_count = 0
    merged_count = 0
    updated_count = 0
    suppressed_count = 0

    for nj in jobs:
        if not nj.title or not nj.url:
            continue
        canon_url = canonicalize_url(nj.url)
        key = _norm_key(nj.title, nj.company)
        target = (
            existing_by_source.get(nj.source_id)
            or existing_by_url.get(canon_url)
            or existing_by_key.get(key)
        )

        if target:
            # Link this portal source record to the existing canonical job
            has_link = db.scalar(
                select(JobSource).where(
                    JobSource.job_id == target.id,
                    JobSource.source_provider == provider,
                    JobSource.source_url == canon_url,
                )
            )
            if not has_link:
                db.add(
                    JobSource(
                        job_id=target.id,
                        source_provider=provider,
                        source_type="job_portal",
                        source_url=canon_url,
                        is_official=False,
                        first_seen=now,
                        last_verified=now,
                    )
                )
                merged_count += 1
            else:
                has_link.last_verified = now
                updated_count += 1
            target.last_seen = now
            if is_job_suppressed(target, applied_idx)[0]:
                suppressed_count += 1
            # Never overwrite an official employer description with a third-party portal copy
            continue

        f_cat, is_ff = classify_fresher_eligibility(nj.title, nj.description, nj.experience_requirements)
        rem = classify_remote_eligibility(nj.location, nj.description, nj.workplace_type)
        lo, hi, curr = parse_salary_lpa(nj.salary)
        fp = job_fingerprint(nj.title, nj.company, nj.description)

        row = Job(
            source_id=nj.source_id,
            title=nj.title,
            company=nj.company,
            location=nj.location,
            description=nj.description,
            url=canon_url,
            apply_url=canonicalize_url(nj.apply_url or canon_url),
            ats=provider,
            source_type="job_portal",
            fingerprint=fp,
            employment_type=nj.employment_type,
            experience_requirements=nj.experience_requirements,
            workplace_type=nj.workplace_type,
            required_skills=nj.required_skills,
            preferred_skills=nj.preferred_skills,
            education_requirements=nj.education_requirements,
            salary=nj.salary,
            salary_min_lpa=lo,
            salary_max_lpa=hi,
            salary_currency=curr,
            posted_at=nj.posted_at,
            original_source=canon_url,
            job_category=classify_job(nj.title, nj.description),
            fresher_category=f_cat,
            is_fresher_friendly=is_ff,
            remote_eligibility=rem["remote_eligibility"],
            eligible_countries=rem["eligible_countries"],
            timezone_req=rem["timezone_req"],
            last_seen=now,
            active=True,
        )
        populate_job_dedup_keys(row, domain_map)
        if is_job_suppressed(row, applied_idx)[0]:
            suppressed_count += 1
        db.add(row)
        db.flush()
        db.add(
            JobSource(
                job_id=row.id,
                source_provider=provider,
                source_type="job_portal",
                source_url=canon_url,
                is_official=False,
                first_seen=now,
                last_verified=now,
            )
        )
        existing_by_source[nj.source_id] = row
        existing_by_url[canon_url] = row
        existing_by_key[key] = row
        new_count += 1

    db.commit()
    return {
        "fetched": len(jobs),
        "new": new_count,
        "merged_duplicates": merged_count,
        "updated": updated_count,
        "suppressed_applied": suppressed_count,
    }
