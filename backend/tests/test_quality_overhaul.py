"""Tests for Phase 4 strict fresher classification, remote eligibility, role expansion, URL repair, and 3-feed routing."""

from datetime import datetime, timezone
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import main
from app.api.v1.endpoints import quality as quality_ep
from app.db import Application, Base, Company, DiscoverySource, Job
from app.fresher import analyze_fresher_eligibility, classify_remote_eligibility
from app.matching import compute_job_match
from app.normalize import canonicalize_url, parse_posted
from app.role_expansion import generate_search_queries, is_target_role


def test_gh_jid_is_preserved_in_canonical_url():
    u = "https://stripe.com/jobs/search?gh_jid=7341298&utm_source=linkedin&gh_src=abc"
    assert canonicalize_url(u) == "https://stripe.com/jobs/search?gh_jid=7341298"


def test_rfc2822_date_parsed_for_rss_feeds():
    dt = parse_posted("Tue, 30 Dec 2026 10:15:00 +0000")
    assert dt is not None and dt.year == 2026 and dt.month == 12


def test_strict_fresher_rejects_false_positives_and_separates_preferred():
    # Previously misclassified as 0_2_years!
    r1 = analyze_fresher_eligibility(
        "Software Development Engineer 3, Data Infrastructure",
        "You have 1 year of Python and 5 years of experience in distributed systems.",
    )
    assert r1["fresher_category"] == "experienced_only" and r1["is_fresher_friendly"] is False

    # Previously misclassified as graduate_entry solely due to "Associate"!
    r2 = analyze_fresher_eligibility(
        "Associate - Enterprise Risk Management",
        "Minimum 5 years of experience in risk analytics required.",
    )
    assert r2["fresher_category"] == "experienced_only" and r2["is_fresher_friendly"] is False

    # "Associate" with NO mandatory years -> experience_unclear (NOT auto fresher-friendly!)
    r3 = analyze_fresher_eligibility(
        "Associate Software Engineer",
        "Build backend Python services and collaborate with engineers across the team.",
    )
    assert r3["fresher_category"] == "experience_unclear" and r3["is_fresher_friendly"] is False

    # Preferred 3+ years must NOT exclude a 0-1 yr fresher role!
    r4 = analyze_fresher_eligibility(
        "Python Developer",
        "Requirements: 0-1 years of experience with Python and SQL. Preferred: 3+ years of Docker experience.",
    )
    assert r4["fresher_category"] == "0_1_years" and r4["is_fresher_friendly"] is True
    assert "3+" in r4["preferred_experience"]

    # Explicit 2026 pass-out overrides "Assistant Manager"
    r5 = analyze_fresher_eligibility(
        "Assistant Manager - Business Finance | CA pass-out 2026",
        "Freshers from 2026 batch welcome.",
    )
    assert r5["is_fresher_friendly"] is True

    # Internship, Graduate Trainee, Apprenticeship
    assert analyze_fresher_eligibility("AI/ML Intern", "Python PyTorch")[ "fresher_category"] == "internship"
    assert analyze_fresher_eligibility("Graduate Engineer Trainee", "B.Tech CS")[ "fresher_category"] == "graduate_trainee"
    assert analyze_fresher_eligibility("Software Engineering Apprentice", "Learn coding")[ "fresher_category"] == "apprenticeship"


def test_strict_remote_eligibility_never_overrides_location():
    # Company boilerplate saying "worldwide" must NOT override "Remote - USA"!
    us_boil = classify_remote_eligibility(
        "Remote - USA",
        "We serve millions of customers worldwide and operate a global platform. Python developer.",
        "Remote",
    )
    assert us_boil["remote_eligibility"] == "country_restricted"

    eu_boil = classify_remote_eligibility(
        "Berlin, Germany",
        "Fully remote, distributed across all time zones.",
        "Remote",
    )
    assert eu_boil["remote_eligibility"] == "country_restricted"

    india = classify_remote_eligibility("Bengaluru, Karnataka", "Hybrid role in Bangalore.", "Hybrid")
    assert india["remote_eligibility"] == "india_eligible"

    ww = classify_remote_eligibility("Remote - Worldwide", "Work from anywhere in the world.", "Remote")
    assert ww["remote_eligibility"] == "worldwide_remote"


def test_role_expansion_and_unrelated_exclusion():
    assert is_target_role("Junior AI Engineer")[0] is True
    assert is_target_role("Graduate Engineer Trainee")[0] is True
    assert is_target_role("Data Operations Associate")[0] is True
    assert is_target_role("Senior Legal Counsel")[0] is False
    assert is_target_role("CLX Car Advocate, Appraiser")[0] is False
    qs = generate_search_queries(max_queries=20)
    assert len(qs) == 20


def test_eligibility_gates_and_three_feeds(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    sf = sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(main, "Session", sf)
    monkeypatch.setattr(quality_ep, "Session", sf)
    async def _noop():
        return None
    monkeypatch.setattr(main, "scheduled_scan", _noop)

    with sf() as db:
        db.add(Company(name="BLR AI", domain="blrai.in", careers_url="https://jobs.ashbyhq.com/blrai", ats="ashby", verification="verified"))
        j_best = Job(
            source_id="q1", title="AI/ML Intern", company="BLR AI", location="Bengaluru, India",
            description="2026 grad internship using Python, PyTorch, NLP, SQL.", url="https://blrai.in/1",
            ats="ashby", fingerprint="fp1", job_category="technical", fresher_category="internship",
            is_fresher_friendly=True, remote_eligibility="india_eligible", feed_bucket="best_matches",
            required_skills=["python", "pytorch", "sql"], first_seen=datetime.now(timezone.utc),
        )
        j_us_sr = Job(
            source_id="q2", title="Software Engineer", company="US Co", location="Remote - USA",
            description="Must reside in the United States. 6+ years experience.", url="https://us.co/2",
            ats="greenhouse", fingerprint="fp2", job_category="technical", fresher_category="experienced_only",
            is_fresher_friendly=False, remote_eligibility="country_restricted", feed_bucket="excluded",
            required_skills=["python"], first_seen=datetime.now(timezone.utc),
        )
        j_unclear = Job(
            source_id="q3", title="Junior Python Developer", company="BLR AI", location="Bengaluru, India",
            description="Build APIs in Python and FastAPI.", url="https://blrai.in/3",
            ats="ashby", fingerprint="fp3", job_category="technical", fresher_category="experience_unclear",
            is_fresher_friendly=False, remote_eligibility="india_eligible", feed_bucket="needs_review",
            required_skills=["python"], first_seen=datetime.now(timezone.utc),
        )
        db.add_all([j_best, j_us_sr, j_unclear])
        db.commit()

    # Deterministic gate: US-only senior role MUST be capped well below Bengaluru intern!
    m_best = compute_job_match(j_best, ["python", "pytorch", "sql"])
    m_us = compute_job_match(j_us_sr, ["python", "pytorch", "sql"])
    assert m_best["score"] >= 80
    assert m_us["score"] <= 45
    assert m_best["feed_bucket"] == "best_matches"
    assert m_us["feed_bucket"] == "excluded"

    with TestClient(main.app) as c:
        best_res = c.get("/api/jobs?feed=best_matches").json()
        rev_res = c.get("/api/jobs?feed=needs_review").json()
        assert best_res["total"] == 1 and best_res["items"][0]["title"] == "AI/ML Intern"
        assert rev_res["total"] == 1 and rev_res["items"][0]["title"] == "Junior Python Developer"
        perf = c.get("/api/discovery/source-performance").json()["items"]
        assert len(perf) >= 1
    engine.dispose()
