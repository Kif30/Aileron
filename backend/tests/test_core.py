from datetime import datetime, timedelta, timezone
from io import BytesIO
import asyncio
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import main
from app.connectors.ats_detect import detect_ats
from app.connectors.web_extractors import extract_jsonld_jobs
from app.normalize import canonicalize_url, split_required_preferred_skills


@pytest.fixture
def client(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    main.Base.metadata.create_all(engine)
    monkeypatch.setattr(main, "Session", sessionmaker(engine, expire_on_commit=False))
    with TestClient(main.app) as test_client:
        yield test_client
    engine.dispose()


def test_description_fingerprint_is_normalized():
    assert main.fingerprint("Python Engineer", "Acme", "Build  models\nusing Python") == main.fingerprint(
        "python engineer", "acme", "Build models using PYTHON"
    )


def test_url_canonicalization_strips_tracking_params():
    raw = "https://boards.greenhouse.io/Acme/jobs/123/?utm_source=linkedin&gh_src=abc&b=2&a=1#apply"
    assert canonicalize_url(raw) == "https://boards.greenhouse.io/Acme/jobs/123?a=1&b=2"


def test_duplicate_job_is_deduplicated_and_notified_once(client):
    with main.Session() as db:
        values = ("Python Developer", "Acme", "Bengaluru", "Python SQL", "https://jobs.example/1", "greenhouse", "board-1")
        assert main.upsert_job(db, *values) is True
        db.commit()
        assert main.upsert_job(db, *values) is False
        db.commit()
        assert db.scalar(select(func.count()).select_from(main.Job)) == 1
        assert db.scalar(select(func.count()).select_from(main.Notification)) == 1


def test_changed_posting_is_updated_in_place(client):
    with main.Session() as db:
        first = ("Python Developer", "Acme", "Bengaluru", "Python", "https://jobs.example/1", "greenhouse", "job-1", "", "", "", None)
        assert main.upsert_job_detailed(db, first) == "new"
        db.commit()
        changed = ("Senior Python Developer", "Acme", "Remote India", "Python SQL", "https://jobs.example/1", "greenhouse", "job-1", "Full-time", "", "Remote", None)
        assert main.upsert_job_detailed(db, changed) == "updated"
        db.commit()
        saved = db.scalar(select(main.Job).where(main.Job.source_id == "job-1"))
        assert saved.title == "Senior Python Developer" and saved.location == "Remote India" and saved.employment_type == "Full-time"
        assert db.scalar(select(func.count()).select_from(main.Job)) == 1


def test_board_detection_covers_all_ats_providers():
    assert detect_ats("https://company.example/careers", '<a href="https://jobs.lever.co/acme">Careers</a>') == ("lever", "acme")
    assert detect_ats("https://jobs.ashbyhq.com/example/abc") == ("ashby", "example")
    assert detect_ats("https://acme.wd5.myworkdayjobs.com/en-US/Jobs") == ("workday", "en-US/Jobs")
    assert detect_ats("https://jobs.smartrecruiters.com/Wise") == ("smartrecruiters", "Wise")
    assert detect_ats("https://acme.recruitee.com/o/ml-engineer") == ("recruitee", "acme")
    assert detect_ats("https://acme.breezy.hr/p/123") == ("breezyhr", "acme")
    assert detect_ats("https://apply.workable.com/huggingface/") == ("workable", "huggingface")
    assert detect_ats("https://careers-acme.icims.com/jobs") == ("icims", "careers-acme")
    assert detect_ats("https://fa-ex.oraclecloud.com/hcmUI/CandidateExperience") == ("oracle", "")
    assert detect_ats("https://acme.successfactors.com/career") == ("successfactors", "")


def test_jsonld_jobposting_extraction():
    html = """
    <html><head><script type="application/ld+json">
    {"@context":"https://schema.org","@type":"JobPosting","title":"AI Engineer",
     "url":"https://acme.example/jobs/ai","jobLocationType":"TELECOMMUTE",
     "jobLocation":{"@type":"Place","address":{"addressLocality":"Bengaluru","addressCountry":"IN"}},
     "description":"Build models using Python and PyTorch. Nice to have: Docker."}
    </script></head></html>
    """
    jobs = extract_jsonld_jobs(html, "Acme", "https://acme.example/careers")
    assert len(jobs) == 1
    assert jobs[0].title == "AI Engineer"
    assert jobs[0].workplace_type == "Remote"
    assert "python" in jobs[0].required_skills
    assert "docker" in jobs[0].preferred_skills


def test_split_required_preferred_skills():
    req, pref = split_required_preferred_skills("ML Engineer", "Requirements: Python, PyTorch, SQL. Preferred: Docker, Kubernetes.")
    assert "python" in req and "pytorch" in req
    assert "docker" in pref and "kubernetes" in pref


def test_discovery_health_exposes_all_connectors(client):
    result = client.get("/api/discovery/health")
    assert result.status_code == 200
    health = result.json()
    assert health["jobs_open"] == 0 and health["jobs_stored"] == 0
    connectors = health["connector_health"]
    for key in ("greenhouse", "lever", "ashby", "workday", "smartrecruiters", "recruitee", "breezyhr", "workable", "jsonld", "rss", "sitemap"):
        assert key in connectors


def test_profile_matching_tailoring_and_exports(client):
    client.put("/api/profile", json={"name": "Test Candidate", "email": "test@example.com", "skills": ["python", "sql"]})
    with main.Session() as db:
        job = main.Job(
            source_id="test-board-1",
            title="Python Developer",
            company="Acme",
            location="Bengaluru, India",
            description="Python and SQL are required. Nice to have: Docker.",
            url="https://jobs.example/1",
            ats="greenhouse",
            fingerprint=main.fingerprint("Python Developer", "Acme", "Python and SQL are required. Nice to have: Docker."),
        )
        db.add(job)
        db.commit()
        job_id = job.id

    m = client.get("/api/matches").json()["items"][0]
    assert m["score"] >= 75
    assert "python" in m["matched_skills"] and "sql" in m["matched_skills"]
    assert "not an employer ats score" in m["disclaimer"].lower()

    tailor = client.post(f"/api/resumes/tailor/{job_id}").json()
    assert tailor["version_id"] > 0
    assert client.get("/api/resumes/versions").json()["items"][0]["mode"] == "tailored"

    assert client.get(f"/api/jobs/{job_id}/resume.docx").headers["content-type"].startswith("application/vnd.openxmlformats")
    assert client.get(f"/api/jobs/{job_id}/resume.pdf").headers["content-type"] == "application/pdf"
    assert client.post(f"/api/jobs/{job_id}/cover-letter").status_code == 200


@pytest.mark.parametrize("kind", ["docx", "pdf"])
def test_resume_upload_extracts_and_creates_version(client, kind):
    content = BytesIO()
    if kind == "docx":
        from docx import Document
        document = Document()
        document.add_paragraph("Asha Example")
        document.add_paragraph("asha@example.com")
        document.add_paragraph("Python and SQL developer")
        document.save(content)
        filename = "resume.docx"
    else:
        from reportlab.pdfgen import canvas
        pdf = canvas.Canvas(content)
        pdf.drawString(60, 760, "Asha Example")
        pdf.drawString(60, 740, "asha@example.com")
        pdf.drawString(60, 720, "Python and SQL developer")
        pdf.save()
        filename = "resume.pdf"

    response = client.post("/api/resumes", files={"file": (filename, content.getvalue())})
    assert response.status_code == 200, response.text
    assert response.json()["extracted"]["emails"] == ["asha@example.com"]
    assert set(response.json()["extracted"]["skills"]) == {"python", "sql"}
    assert client.get("/api/profile").json()["profile"]["email"] == "asha@example.com"
    assert len(client.get("/api/resumes/versions").json()["items"]) == 1


def test_overdue_daily_scan_is_recovered(client, monkeypatch):
    with main.Session() as db:
        run = db.scalar(select(main.ScanRun).order_by(main.ScanRun.started.desc()).limit(1))
        run.started = datetime.now(timezone.utc) - timedelta(days=2)
        db.commit()
    calls = []

    async def fake_scan():
        calls.append(True)

    monkeypatch.setattr(main, "scan", fake_scan)
    asyncio.run(main.scheduled_scan())
    assert calls == [True]
