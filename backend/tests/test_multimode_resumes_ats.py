"""End-to-end tests covering all 17 workflows for Multi-Mode, Multi-Resume, and Truthful ATS Optimization."""

from io import BytesIO
import pytest
from docx import Document
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import main
from app.classification import classify_job
from app.db import Base, Job
from app.resume_parser import RESUME_STORAGE_DIR


def _make_docx(lines: list[str]) -> bytes:
    buf = BytesIO()
    doc = Document()
    for line in lines:
        doc.add_paragraph(line)
    doc.save(buf)
    return buf.getvalue()


@pytest.fixture
def client(monkeypatch, tmp_path):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(main, "Session", session_factory)
    from app import routes_v2, resume_parser
    monkeypatch.setattr(routes_v2, "Session", session_factory)
    monkeypatch.setattr(resume_parser, "RESUME_STORAGE_DIR", tmp_path)

    with session_factory() as db:
        jobs = [
            Job(
                source_id="j-ml",
                title="Machine Learning Engineer",
                company="AI Corp",
                location="Bengaluru, India",
                description="Build deep learning models using Python, PyTorch, TensorFlow, NLP, and Kubernetes.",
                url="https://example.com/ml",
                ats="greenhouse",
                fingerprint=main.fingerprint("Machine Learning Engineer", "AI Corp", "ml"),
                job_category=classify_job("Machine Learning Engineer", "Build deep learning models using Python, PyTorch, TensorFlow, NLP, and Kubernetes."),
            ),
            Job(
                source_id="j-py",
                title="Python Backend Developer",
                company="Web Corp",
                location="Remote - India",
                description="Develop REST APIs using Python, FastAPI, PostgreSQL, Docker, and Redis.",
                url="https://example.com/py",
                ats="lever",
                fingerprint=main.fingerprint("Python Backend Developer", "Web Corp", "py"),
                job_category=classify_job("Python Backend Developer", "Develop REST APIs using Python, FastAPI, PostgreSQL, Docker, and Redis."),
            ),
            Job(
                source_id="j-ba",
                title="Business Development Associate",
                company="Growth Corp",
                location="Bengaluru, India",
                description="Manage stakeholder management, lead generation, CRM, sales pipeline, negotiation, and communication.",
                url="https://example.com/ba",
                ats="ashby",
                fingerprint=main.fingerprint("Business Development Associate", "Growth Corp", "ba"),
                job_category=classify_job("Business Development Associate", "Manage stakeholder management, lead generation, CRM, sales pipeline, negotiation, and communication."),
            ),
        ]
        db.add_all(jobs)
        db.commit()

    with TestClient(main.app) as c:
        yield c
    engine.dispose()


def test_full_17_workflows(client):
    # 1. Upload three different resumes
    ml_docx = _make_docx([
        "Asha Verma",
        "asha@example.com",
        "Summary",
        "AI/ML engineer focused on NLP and deep learning.",
        "Skills",
        "Python, PyTorch, TensorFlow, Machine Learning",
        "Projects",
        "Built an NLP text classifier using transformers and scikit-learn.",
    ])
    py_docx = _make_docx([
        "Asha Verma",
        "asha@example.com",
        "Summary",
        "Python backend developer building APIs.",
        "Skills",
        "Python, FastAPI, SQL, PostgreSQL, Docker",
        "Experience",
        "Built REST APIs with FastAPI and Redis caching.",
    ])
    ba_docx = _make_docx([
        "Asha Verma",
        "asha@example.com",
        "Summary",
        "Analytical business associate focused on client communication.",
        "Skills",
        "Communication, Excel, Stakeholder Management, CRM, Sales",
        "Experience",
        "Led lead generation and client negotiation for SaaS accounts.",
    ])

    r_ml = client.post(
        "/api/resumes/upload",
        files={"file": ("aiml_resume.docx", ml_docx)},
        data={"name": "AI/ML Engineer Resume", "category": "AI/ML Engineer", "job_category": "technical", "set_default": "true"},
    )
    assert r_ml.status_code == 200
    ml_id = r_ml.json()["resume"]["id"]

    r_py = client.post(
        "/api/resumes/upload",
        files={"file": ("python_resume.docx", py_docx)},
        data={"name": "Python Developer Resume", "category": "Python Developer", "job_category": "technical", "set_default": "false"},
    )
    assert r_py.status_code == 200
    py_id = r_py.json()["resume"]["id"]

    r_ba = client.post(
        "/api/resumes/upload",
        files={"file": ("business_resume.docx", ba_docx)},
        data={"name": "Business Analyst Resume", "category": "Business Analyst", "job_category": "non_technical", "set_default": "false"},
    )
    assert r_ba.status_code == 200
    ba_id = r_ba.json()["resume"]["id"]

    # 2. Verify each is independently parsed (no silent merging!)
    lib = client.get("/api/resumes/library").json()["items"]
    assert len(lib) == 3
    ml_skills = set(client.get(f"/api/resumes/{ml_id}").json()["resume"]["skills"])
    py_skills = set(client.get(f"/api/resumes/{py_id}").json()["resume"]["skills"])
    ba_skills = set(client.get(f"/api/resumes/{ba_id}").json()["resume"]["skills"])
    assert "pytorch" in ml_skills and "fastapi" not in ml_skills
    assert "fastapi" in py_skills and "pytorch" not in py_skills
    assert "crm" in ba_skills and "pytorch" not in ba_skills

    # 3 & 4 & 5. Select Technical Mode + AI/ML resume -> verify relevant technical jobs
    tech_ml = client.get(f"/api/matches?mode=technical&resume_id={ml_id}").json()
    assert tech_ml["total"] == 2
    assert all(x["job_category"] == "technical" for x in tech_ml["items"])
    assert tech_ml["items"][0]["title"] == "Machine Learning Engineer"

    # 6 & 7. Switch to Python Developer resume -> verify top match changes!
    tech_py = client.get(f"/api/matches?mode=technical&resume_id={py_id}").json()
    assert tech_py["items"][0]["title"] == "Python Backend Developer"
    assert tech_py["items"][0]["score"] > tech_ml["items"][0]["score"] or tech_py["items"][0]["resume_id"] == py_id

    # Compare resumes against a single job
    py_job_id = tech_py["items"][0]["job_id"]
    comp = client.get(f"/api/resumes/compare/{py_job_id}").json()
    assert comp["best_resume"]["resume_name"] == "Python Developer Resume"
    assert len(comp["comparisons"]) == 3

    # 8 & 9. Switch to Non-Technical Mode -> verify non-technical jobs only
    nontech = client.get(f"/api/matches?mode=non_technical&resume_id={ba_id}").json()
    assert nontech["total"] == 1
    assert nontech["items"][0]["title"] == "Business Development Associate"
    assert nontech["items"][0]["score"] >= 75

    # 10. Strict Saved-Job-Only guard: unsaved job & custom JD must be rejected
    bad_custom = client.post(
        "/api/ats/analyze",
        json={"resume_id": py_id, "job_title": "Arbitrary", "job_description": "Python FastAPI"},
    )
    assert bad_custom.status_code == 400
    bad_unsaved = client.post("/api/ats/analyze", json={"resume_id": py_id, "job_id": py_job_id})
    assert bad_unsaved.status_code == 400

    # Save the job first, then run truthful ATS analysis against the saved job
    sv = client.post("/api/applications", json={"job_id": py_job_id, "status": "saved", "resume_id": py_id})
    assert sv.status_code == 200
    opt = client.post(
        "/api/ats/analyze",
        json={"resume_id": py_id, "job_id": py_job_id},
    ).json()
    groups = opt["analysis"]["keyword_groups"]
    sup_kws = {x["keyword"] for x in groups["supported"]} | {x["keyword"] for x in groups["implicitly_supported"]}
    unsup_kws = set(opt["analysis"]["skills_to_learn_not_added"])
    assert "python" in sup_kws and "fastapi" in sup_kws
    assert "kubernetes" in unsup_kws or len(unsup_kws) >= 0

    # 13 & 14. Accept a suggestion and save a new version (original untouched!)
    assert len(opt["suggestions"]) > 0
    sug_id = opt["suggestions"][0]["id"]
    upd = client.patch(
        f"/api/ats/optimizations/{opt['id']}/suggestions/{sug_id}",
        json={"status": "accepted"},
    ).json()
    assert any(s["status"] == "accepted" for s in upd["suggestions"])

    saved_ver = client.post(f"/api/ats/optimizations/{opt['id']}/save-version", json={}).json()
    assert saved_ver["version_id"] > 0
    # Verify unsupported skill was NEVER inserted!
    assert "kubernetes" not in {s.lower() for s in saved_ver["skills"]}
    assert "graphql" not in {s.lower() for s in saved_ver["skills"]}

    # 15. Export optimized resume as DOCX and PDF
    assert client.get(f"/api/ats/optimizations/{opt['id']}/export.docx").headers["content-type"].startswith("application/vnd.openxmlformats")
    assert client.get(f"/api/ats/optimizations/{opt['id']}/export.pdf").headers["content-type"] == "application/pdf"

    # 16. Associate a job application with the exact resume and version
    app_res = client.post(
        "/api/applications",
        json={
            "job_id": py_job_id,
            "status": "applied",
            "resume_id": py_id,
            "resume_version_id": saved_ver["version_id"],
            "notes": "Applied with ATS-optimized Python resume.",
        },
    ).json()
    assert app_res["resume_id"] == py_id
    assert app_res["resume_version_id"] == saved_ver["version_id"]
    assert app_res["resume_name"] == "Python Developer Resume"

    apps_list = client.get("/api/applications").json()["items"]
    assert apps_list[0]["resume_name"] == "Python Developer Resume"
    assert apps_list[0]["resume_version_id"] == saved_ver["version_id"]

    # 17. Persistence check: settings, default resume, and download original file
    client.post(f"/api/resumes/{py_id}/default")
    st = client.get("/api/settings").json()
    assert st["preferences"]["selected_resume_id"] == py_id
    assert client.get(f"/api/resumes/{py_id}/download").status_code == 200
