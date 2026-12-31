"""Regression tests for full, sanitized, role-separated job descriptions across ATS providers."""

from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db import Job, Session
from app.main import app
from app.normalize import extract_job_sections, job_fingerprint, plain_text_structured, sanitize_job_html


def test_greenhouse_double_escaped_html_is_sanitized_and_preserves_lists():
    raw = (
        "&lt;div class=&quot;content-intro&quot;&gt;&lt;p&gt;&lt;strong&gt;Who we are&lt;/strong&gt;&lt;/p&gt;"
        "&lt;p&gt;Acme builds cloud infrastructure.&lt;/p&gt;&lt;/div&gt;"
        "&lt;h3&gt;What you&#39;ll do&lt;/h3&gt;"
        "&lt;ul&gt;&lt;li&gt;Build FastAPI backend services with PostgreSQL.&lt;/li&gt;"
        "&lt;li&gt;Write automated pytest regression suites.&lt;/li&gt;&lt;/ul&gt;"
        "&lt;h3&gt;Requirements&lt;/h3&gt;"
        "&lt;ul&gt;&lt;li&gt;Strong Python fundamentals and SQL skills.&lt;/li&gt;&lt;/ul&gt;"
        "&lt;script&gt;alert('xss')&lt;/script&gt;"
        "&lt;p style=&quot;font-family:arial&quot;&gt;Visit &lt;a href=&quot;https://acme.example&quot;&gt;Acme&lt;/a&gt;&lt;/p&gt;"
    )
    cleaned = sanitize_job_html(raw)
    assert "<script" not in cleaned.lower()
    assert "style=" not in cleaned.lower()
    assert "class=" not in cleaned.lower()
    assert "&lt;" not in cleaned
    assert "<ul>" in cleaned and "<li>Build FastAPI backend services" in cleaned
    assert 'rel="noopener noreferrer"' in cleaned

    sec = extract_job_sections(raw, company_name="Acme")
    assert sec["description_quality"] == "complete"
    assert len(sec["responsibilities_list"]) == 2
    assert len(sec["requirements_list"]) == 1
    assert "Acme builds cloud infrastructure" in sec["company_overview"]
    assert "Build FastAPI backend services" in sec["role_description_html"]
    assert "\n" in sec["description_text"]


def test_smartrecruiters_and_lever_sections_separate_company_from_role():
    raw = (
        "<h3>Company Description</h3>"
        "<p>Wise is a global technology company building the best way to move money worldwide.</p>"
        "<h3>Job Description</h3>"
        "<p>Join our Bengaluru platform team to build reliable Python and Kafka services for payments.</p>"
        "<ul><li>Design fault-tolerant APIs handling high throughput.</li>"
        "<li>Collaborate with product and security engineers.</li></ul>"
        "<h3>Qualifications</h3>"
        "<ul><li>Bachelor degree in Computer Science or equivalent.</li>"
        "<li>Hands-on experience with Python, SQL, and REST APIs.</li></ul>"
        "<h3>Preferred Qualifications</h3>"
        "<ul><li>Exposure to Docker and Kubernetes is a plus.</li></ul>"
    )
    sec = extract_job_sections(raw, company_name="Wise")
    assert sec["description_quality"] == "complete"
    assert "Wise is a global technology company" in sec["company_overview"]
    assert "Company Description" not in sec["role_description_html"]
    assert "Design fault-tolerant APIs" in sec["role_description_html"]
    assert len(sec["responsibilities_list"]) == 2
    assert len(sec["requirements_list"]) == 2
    assert len(sec["preferred_list"]) == 1


def test_missing_and_company_only_descriptions_are_flagged_honestly():
    missing = extract_job_sections("", company_name="EmptyCo")
    assert missing["description_quality"] == "missing"
    assert missing["description_status_note"] == "Full job description unavailable from the source."

    structured = plain_text_structured("<h3>Role</h3><ul><li>Item one</li><li>Item two</li></ul>")
    assert "\n" in structured and "• Item one" in structured


def test_job_detail_api_returns_rich_fields_and_separate_company_profile():
    client = TestClient(app)
    with Session() as db:
        j = db.query(Job).filter(Job.active.is_(True), Job.ats == "greenhouse").first()
        assert j is not None
        jid = j.id
    r = client.get(f"/api/jobs/{jid}")
    assert r.status_code == 200
    body = r.json()
    assert "job" in body and "company_profile" in body
    assert body["job"]["description_html"]
    assert body["job"]["description_quality"] in ("complete", "incomplete", "company_only", "missing")
    assert "&lt;" not in body["job"]["description_html"]
    assert "style=" not in body["job"]["description_html"]
    assert "name" in body["company_profile"]


def test_live_db_has_zero_empty_workable_and_smartrecruiters_descriptions():
    with Session() as db:
        sr_empty = db.query(Job).filter(Job.active.is_(True), Job.ats == "smartrecruiters").all()
        wk_empty = db.query(Job).filter(Job.active.is_(True), Job.ats == "workable").all()
    assert all(len((j.description or "").strip()) >= 80 for j in sr_empty), "SmartRecruiters should have backfilled descriptions"
    assert all(len((j.description or "").strip()) >= 80 for j in wk_empty), "Workable should have backfilled descriptions"
