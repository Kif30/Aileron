"""Tests for Google OAuth, fresher classification, remote-India eligibility, and advanced server-side filters."""

from datetime import datetime, timedelta, timezone
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import auth, main
from app.api.v1.endpoints import auth as auth_ep, dashboard as dash_ep
from app.db import Application, Base, Company, Job, Resume
from app.fresher import classify_fresher_eligibility, classify_remote_eligibility, parse_salary_lpa


@pytest.fixture
def client(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    sf = sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(main, "Session", sf)
    monkeypatch.setattr(auth, "Session", sf)
    monkeypatch.setattr(auth_ep, "Session", sf)
    monkeypatch.setattr(dash_ep, "Session", sf)
    async def _noop():
        return None
    monkeypatch.setattr(main, "scheduled_scan", _noop)

    with sf() as db:
        db.add(Company(name="FresherTech", domain="freshertech.in", careers_url="https://boards.greenhouse.io/ft", ats="greenhouse", verification="verified", region="bengaluru"))
        db.add(Company(name="USCorp", domain="uscorp.com", careers_url="https://jobs.lever.co/uscorp", ats="lever", verification="verified", region="worldwide_remote"))
        j1 = Job(
            source_id="f1",
            title="AI/ML Intern",
            company="FresherTech",
            location="Bengaluru, Karnataka",
            description="2026 grad internship. Python and PyTorch.",
            url="https://ft.in/1",
            ats="greenhouse",
            fingerprint=main.fingerprint("AI/ML Intern", "FresherTech", "1"),
            job_category="technical",
            fresher_category="internship",
            is_fresher_friendly=True,
            remote_eligibility="india_eligible",
            salary_min_lpa=4.0,
            salary_max_lpa=6.0,
            salary_currency="INR",
            first_seen=datetime.now(timezone.utc),
        )
        j2 = Job(
            source_id="f2",
            title="Senior Staff Engineer",
            company="USCorp",
            location="Remote (US)",
            description="Must reside in the United States. 8+ years experience required.",
            url="https://uscorp.com/2",
            ats="lever",
            fingerprint=main.fingerprint("Senior Staff Engineer", "USCorp", "2"),
            job_category="technical",
            fresher_category="experienced_only",
            is_fresher_friendly=False,
            remote_eligibility="country_restricted",
            first_seen=datetime.now(timezone.utc) - timedelta(days=12),
        )
        j3 = Job(
            source_id="f3",
            title="Junior Python Developer",
            company="USCorp",
            location="Remote - Worldwide",
            description="Work from anywhere in the world! 0-1 years experience.",
            url="https://uscorp.com/3",
            ats="lever",
            fingerprint=main.fingerprint("Junior Python Developer", "USCorp", "3"),
            job_category="technical",
            fresher_category="0_1_years",
            is_fresher_friendly=True,
            remote_eligibility="worldwide_remote",
            first_seen=datetime.now(timezone.utc) - timedelta(days=2),
        )
        db.add_all([j1, j2, j3])
        db.add(Resume(name="Local Resume", category="General", skills=["python"], is_default=True))
        db.commit()
        db.add(Application(job_id=j1.id, status="applied"))
        db.commit()

    with TestClient(main.app) as c:
        yield c
    engine.dispose()


def test_fresher_classifier():
    assert classify_fresher_eligibility("AI/ML Intern", "Python")[0] == "internship"
    assert classify_fresher_eligibility("Software Engineer", "Open to 2026 grad freshers")[1] is True
    assert classify_fresher_eligibility("Backend Engineer", "0-1 years of experience")[0] == "0_1_years"
    assert classify_fresher_eligibility("Senior Software Engineer", "5+ years experience") == ("experienced_only", False)
    assert classify_fresher_eligibility("Software Engineer", "Minimum 2+ years experience required") == ("experienced_only", False)


def test_remote_country_eligibility():
    us = classify_remote_eligibility("Remote (US)", "Must reside in the United States.", "Remote")
    assert us["remote_eligibility"] == "country_restricted"

    india = classify_remote_eligibility("Remote - India", "Applicants based in India.", "Remote")
    assert india["remote_eligibility"] == "india_eligible"

    world = classify_remote_eligibility("Remote", "Fully distributed worldwide, work from anywhere in the world.", "Remote")
    assert world["remote_eligibility"] == "worldwide_remote"


def test_salary_lpa_parser():
    assert parse_salary_lpa("₹4-6 LPA") == (4.0, 6.0, "INR")
    assert parse_salary_lpa("") == (None, None, "")


def test_google_auth_status_and_session_isolation(client, monkeypatch):
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    monkeypatch.delenv("GOOGLE_CLIENT_SECRET", raising=False)
    st = client.get("/api/auth/status").json()
    assert st["configured"] is False and st["authenticated"] is False
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/google/login").status_code == 503

    # Create a real session and verify /me + claim-local + logout
    with auth.Session() as db:
        _, raw_token, exp = auth.create_user_session(db, {"sub": "g-123", "email": "grad@example.com", "name": "2026 Grad", "picture": ""})
    client.cookies.set(auth.SESSION_COOKIE, raw_token)
    me = client.get("/api/auth/me")
    assert me.status_code == 200 and me.json()["email"] == "grad@example.com"
    claimed = client.post("/api/auth/claim-local").json()
    assert claimed["claimed"]["resumes"] == 1
    assert client.post("/api/auth/logout").json()["logged_out"] is True
    assert client.get("/api/auth/me").status_code == 401


def test_advanced_filters_and_dashboard_summary(client):
    # By default, applied jobs (j1) are excluded from discovery!
    ff_default = client.get("/api/jobs?fresher_only=true").json()
    assert ff_default["total"] == 1
    assert ff_default["filter_counts"]["applied_suppressed"] == 1

    # Opting into show_applied reveals both fresher jobs
    ff = client.get("/api/jobs?fresher_only=true&show_applied=true").json()
    assert ff["total"] == 2
    assert all(x["is_fresher_friendly"] for x in ff["items"])

    ww = client.get("/api/jobs?remote_eligibility=worldwide_remote").json()
    assert ww["total"] == 1 and ww["items"][0]["title"] == "Junior Python Developer"

    no_applied = client.get("/api/jobs?fresher_only=true&exclude_applied=true").json()
    assert no_applied["total"] == 1

    sal = client.get("/api/jobs?salary=3_5&show_applied=true").json()
    assert sal["total"] == 1 and sal["items"][0]["title"] == "AI/ML Intern"

    recent = client.get("/api/jobs?posted_days=3&show_applied=true").json()
    assert recent["total"] == 2

    dash = client.get("/api/dashboard/summary").json()
    assert dash["stats"]["fresher_friendly_jobs"] == 1
    assert dash["stats"]["applied_suppressed"] == 1
    assert dash["stats"]["applications_submitted"] == 1
