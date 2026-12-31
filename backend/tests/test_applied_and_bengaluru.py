"""Comprehensive tests for Applied-Job Exclusion, Cross-Source Dedup & Bengaluru Discovery Engine."""

from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.applied_guard import (
    APPLIED_STATUSES,
    build_applied_index,
    extract_requisition_id,
    is_job_suppressed,
    normalize_company_domain,
    populate_job_dedup_keys,
)
from app.bengaluru_discovery import (
    build_bengaluru_search_queries,
    classify_industry,
    classify_stage_and_size,
    detect_bengaluru_locality,
    normalize_company_name,
    verify_bengaluru_presence,
)
from app.db import Application, Base, Company, Job, JobSource, Notification, Session, engine, utcnow
from app.main import app, upsert_job_detailed
from app.normalize import job_fingerprint


@pytest.fixture
def isolated_db():
    """Create temporary isolated job/company/application records and always clean them up."""
    created_job_ids: list[int] = []
    created_comp_ids: list[int] = []
    created_app_ids: list[int] = []
    created_notif_ids: list[int] = []
    yield created_job_ids, created_comp_ids, created_app_ids, created_notif_ids
    with Session() as db:
        for aid in created_app_ids:
            row = db.get(Application, aid)
            if row:
                db.delete(row)
        for jid in created_job_ids:
            for a in db.scalars(select(Application).where(Application.job_id == jid)).all():
                db.delete(a)
            for s in db.scalars(select(JobSource).where(JobSource.job_id == jid)).all():
                db.delete(s)
            for n in db.scalars(select(Notification).where(Notification.job_id == jid)).all():
                db.delete(n)
            j = db.get(Job, jid)
            if j:
                db.delete(j)
        for cid in created_comp_ids:
            c = db.get(Company, cid)
            if c:
                db.delete(c)
        for nid in created_notif_ids:
            n = db.get(Notification, nid)
            if n:
                db.delete(n)
        db.commit()


def test_applied_exclusion_cross_source_and_undo(isolated_db):
    jids, cids, aids, _ = isolated_db
    client = TestClient(app)

    desc_a = (
        "We are hiring a Python Developer fresher in Bengaluru to build FastAPI REST APIs, "
        "PostgreSQL schemas, automated pytest suites, and Dockerized backend services with our "
        "core platform engineering group. Zero prior full-time experience required."
    )
    desc_b_distinct = (
        "We are hiring a Python Developer fresher in Bengaluru for our Payments Fraud Analytics "
        "squad working on streaming Kafka pipelines, Redis feature stores, anomaly scoring, "
        "and real-time alerting dashboards. Separate team and requisition from platform backend."
    )

    with Session() as db:
        comp = Company(
            name="__TestAileronCorp__",
            domain="testaileroncorp.example",
            official_website="https://testaileroncorp.example",
            careers_url="https://boards.greenhouse.io/testaileroncorp",
            ats="greenhouse",
            verification="verified",
            region="bengaluru",
            bengaluru_verified=True,
            locality="HSR Layout",
            company_stage="early_stage_startup",
            industry="AI & Machine Learning",
        )
        db.add(comp)
        db.flush()
        cids.append(comp.id)

        # Job 1: Official Greenhouse posting
        j1 = Job(
            source_id="gh:testaileroncorp:999001",
            title="Python Developer",
            company="__TestAileronCorp__",
            location="Bengaluru, Karnataka, India",
            description=desc_a,
            url="https://boards.greenhouse.io/testaileroncorp/jobs/999001",
            apply_url="https://boards.greenhouse.io/testaileroncorp/jobs/999001",
            ats="greenhouse",
            fingerprint=job_fingerprint("Python Developer", "__TestAileronCorp__", desc_a),
            employment_type="Full-time",
            workplace_type="Hybrid",
            required_skills=["python", "fastapi", "postgresql"],
            job_category="technical",
            fresher_category="explicitly_fresher_friendly",
            is_fresher_friendly=True,
            remote_eligibility="india_eligible",
            feed_bucket="best_matches",
            active=True,
        )
        # Job 2: Same opening coming from a DIFFERENT source (portal copy / same req ID via URL!)
        j2_dup = Job(
            source_id="remotive:test-dup-999001",
            title="Python Developer",
            company="__TestAileronCorp__",
            location="Bangalore, India",
            description=desc_a,
            url="https://remotive.com/remote-jobs/test-dup-999001",
            apply_url="https://testaileroncorp.example/apply?gh_jid=999001",
            ats="remotive",
            source_type="job_portal",
            fingerprint=job_fingerprint("Python Developer", "__TestAileronCorp__", desc_a + " via portal"),
            employment_type="Full-time",
            workplace_type="Hybrid",
            required_skills=["python", "fastapi"],
            job_category="technical",
            fresher_category="explicitly_fresher_friendly",
            is_fresher_friendly=True,
            remote_eligibility="india_eligible",
            feed_bucket="all_fresher",
            active=True,
        )
        # Job 3: Genuinely DIFFERENT opening with the SAME title & company, DIFFERENT req ID & JD!
        j3_diff = Job(
            source_id="gh:testaileroncorp:999002",
            title="Python Developer",
            company="__TestAileronCorp__",
            location="Bengaluru, Karnataka, India",
            description=desc_b_distinct,
            url="https://boards.greenhouse.io/testaileroncorp/jobs/999002",
            apply_url="https://boards.greenhouse.io/testaileroncorp/jobs/999002",
            ats="greenhouse",
            fingerprint=job_fingerprint("Python Developer", "__TestAileronCorp__", desc_b_distinct),
            employment_type="Full-time",
            workplace_type="Hybrid",
            required_skills=["python", "kafka", "redis"],
            job_category="technical",
            fresher_category="explicitly_fresher_friendly",
            is_fresher_friendly=True,
            remote_eligibility="india_eligible",
            feed_bucket="all_fresher",
            active=True,
        )
        dmap = {"testaileroncorp": "testaileroncorp.example"}
        for j in (j1, j2_dup, j3_diff):
            populate_job_dedup_keys(j, dmap)
            db.add(j)
            db.flush()
            jids.append(j.id)
        db.commit()
        id1, id2, id3 = j1.id, j2_dup.id, j3_diff.id

    # 1. Before applying: all 3 visible in default /api/jobs query
    r_before = client.get("/api/jobs?company=__TestAileronCorp__&feed=all").json()
    visible_before = {item["id"] for item in r_before["items"]}
    assert {id1, id2, id3}.issubset(visible_before)

    # 2. Mark Job 1 as Applied with optional notes
    r_apply = client.post(
        "/api/applications",
        json={"job_id": id1, "status": "applied", "notes": "Applied on official board"},
    )
    assert r_apply.status_code == 200
    app_data = r_apply.json()
    aids.append(app_data["id"])
    assert app_data["status"] == "applied"
    assert app_data["is_applied"] is True
    assert app_data["applied_at"] is not None

    # 3. Default /api/jobs MUST hide Job 1 AND cross-source dup Job 2, while keeping Job 3 visible!
    r_after = client.get("/api/jobs?company=__TestAileronCorp__&feed=all").json()
    visible_after = {item["id"] for item in r_after["items"]}
    assert id1 not in visible_after, "Applied job must be excluded at backend level"
    assert id2 not in visible_after, "Cross-source duplicate of applied job must be suppressed"
    assert id3 in visible_after, "Genuinely different opening with same title & company must remain visible!"

    # 4. /api/matches MUST also exclude Job 1 and Job 2
    r_matches = client.get("/api/matches").json()
    match_ids = {m["job_id"] for m in r_matches["items"]}
    assert id1 not in match_ids
    assert id2 not in match_ids
    assert id3 in match_ids

    # 5. Advancing status to interview_scheduled / rejected / withdrawn MUST keep it excluded!
    for st in ("assessment", "interview_scheduled", "interview_completed", "offer", "rejected", "withdrawn"):
        assert st in APPLIED_STATUSES
        rp = client.patch(f"/api/applications/{app_data['id']}", json={"status": st})
        assert rp.status_code == 200
        r_check = client.get("/api/jobs?company=__TestAileronCorp__&feed=all").json()
        vis = {item["id"] for item in r_check["items"]}
        assert id1 not in vis and id2 not in vis and id3 in vis

    # 6. Show Applied Jobs filter reveals them again with is_applied=True
    r_show = client.get("/api/jobs?company=__TestAileronCorp__&feed=all&show_applied=true").json()
    by_id = {item["id"]: item for item in r_show["items"]}
    assert id1 in by_id and by_id[id1]["is_applied"] is True
    assert id2 in by_id and by_id[id2]["is_applied"] is True

    # 7. Notification suppression on re-ingest of matching applied job
    with Session() as db:
        outcome = upsert_job_detailed(
            db,
            (
                "Python Developer",
                "__TestAileronCorp__",
                "Bengaluru",
                desc_a,
                "https://boards.greenhouse.io/testaileroncorp/jobs/999001",
                "greenhouse",
                "gh:testaileroncorp:999001-mirror",
            ),
        )
        db.commit()
        notifs = db.scalars(select(Notification).where(Notification.message.contains("__TestAileronCorp__"))).all()
        assert len(notifs) == 0, "Applied vacancy mirror must NOT emit new_job notification"
        assert outcome in ("new", "duplicate", "updated", "unchanged")

    # 8. Undo Applied Status restores Job 1 & Job 2 back into default discovery pool
    r_undo = client.post(f"/api/applications/{app_data['id']}/undo-applied", json={"restore_to": "none"})
    assert r_undo.status_code == 200
    assert r_undo.json()["restored_to_discovery"] is True
    aids.remove(app_data["id"])

    r_restored = client.get("/api/jobs?company=__TestAileronCorp__&feed=all").json()
    visible_restored = {item["id"] for item in r_restored["items"]}
    assert {id1, id2, id3}.issubset(visible_restored)


def test_extract_requisition_and_domain_helpers():
    assert extract_requisition_id("gh:razorpay:6123456") == "gh:6123456"
    assert extract_requisition_id("remotive:99", url="https://co.com/jobs?gh_jid=6123456") == "gh:6123456"
    assert extract_requisition_id("manual:1") == ""
    assert normalize_company_domain("Acme", url="https://boards.greenhouse.io/acme/jobs/1") == "company:acme"
    assert normalize_company_domain("Acme", apply_url="https://acme.ai/careers/1") == "acme.ai"


def test_bengaluru_verification_and_classification():
    assert normalize_company_name("Anabio Technologies Pvt. Ltd.") == "anabio"
    assert normalize_company_name("Anabio Private Limited") == "anabio"
    assert detect_bengaluru_locality("Office: 4th Block, Koramangala, Bengaluru 560034") == "Koramangala"
    assert detect_bengaluru_locality("HSR Layout Sector 2, Bangalore") == "HSR Layout"
    assert detect_bengaluru_locality("Embassy Tech Village, Outer Ring Road") == "Outer Ring Road"

    ok, loc, ev = verify_bengaluru_presence(
        directory_source="yc_oss_bengaluru",
        directory_location="San Francisco, CA",
    )
    assert ok is False, "Non-Bengaluru location must NOT be marked bengaluru_verified"

    ok2, loc2, ev2 = verify_bengaluru_presence(
        directory_source="yc_oss_bengaluru",
        directory_location="Bengaluru, Karnataka, India (Indiranagar)",
    )
    assert ok2 is True and loc2 == "Indiranagar" and ev2

    assert classify_industry(raw_tag="Deeptech") == "DeepTech"
    assert classify_industry(description="Molecular biotech & genomic diagnostics lab") == "BioTech"
    assert classify_stage_and_size(team_size=12) == ("early_stage_startup", "small", "11-50")
    assert classify_stage_and_size(team_size=None, source_tag="echai_bengaluru") == ("unknown", "", "")
    assert len(build_bengaluru_search_queries(12)) == 12


def test_company_filters_and_coverage_endpoint():
    client = TestClient(app)
    r_cov = client.get("/api/discovery/bengaluru/coverage")
    assert r_cov.status_code == 200
    data = r_cov.json()
    assert "metrics" in data and "sources" in data
    assert data["metrics"]["total_companies_discovered"] >= 50
    src_keys = {s["key"] for s in data["sources"]}
    assert "bioinnovation_centre" in src_keys
    assert "startupmap_in" in src_keys
    assert next(s for s in data["sources"] if s["key"] == "startupmap_in")["status"] == "api_disallowed"

    r_comp = client.get("/api/companies?bengaluru_only=true")
    assert r_comp.status_code == 200
    assert r_comp.json()["total"] >= 1
