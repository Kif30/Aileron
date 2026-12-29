"""Independent multi-resume file storage and rich structured parser."""

from __future__ import annotations

import io
import re
import uuid
from pathlib import Path
from typing import Any

from app.classification import NON_TECH_SKILLS, extract_non_tech_skills
from app.normalize import extract_skills_from_text

RESUME_STORAGE_DIR = Path(__file__).resolve().parents[1] / "data" / "resumes"
RESUME_STORAGE_DIR.mkdir(parents=True, exist_ok=True)

TOOL_TERMS = {
    "git", "github", "docker", "kubernetes", "aws", "gcp", "azure", "linux",
    "postgresql", "mysql", "mongodb", "redis", "sqlite", "tableau", "power bi",
    "excel", "salesforce", "hubspot", "jira", "airflow", "kafka", "dbt",
    "mlflow", "chromadb", "pinecone", "faiss", "pytest", "spark", "pyspark",
}

DOMAIN_TERMS = [
    "machine learning", "deep learning", "natural language processing", "nlp",
    "computer vision", "generative ai", "data science", "data analytics",
    "backend engineering", "web development", "cloud computing", "devops",
    "fintech", "e-commerce", "healthcare", "saas", "business analytics",
    "operations", "marketing", "human resources", "recruitment", "sales",
    "customer success", "product management", "finance",
]


def save_resume_file(filename: str, content: bytes) -> str:
    """Persist an original uploaded resume safely without overwriting existing files."""
    RESUME_STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    safe_ext = Path(filename or "resume.pdf").suffix.lower()
    if safe_ext not in (".pdf", ".docx"):
        safe_ext = ".bin"
    stored_name = f"{uuid.uuid4().hex}{safe_ext}"
    target = RESUME_STORAGE_DIR / stored_name
    target.write_bytes(content)
    return str(target)


def extract_text_from_bytes(filename: str, content: bytes) -> str:
    """Extract plain text locally from PDF or DOCX bytes."""
    lower = (filename or "").lower()
    if lower.endswith(".pdf"):
        import fitz
        doc = fitz.open(stream=content, filetype="pdf")
        return "\n".join(page.get_text() for page in doc)
    if lower.endswith(".docx"):
        from docx import Document
        doc = Document(io.BytesIO(content))
        parts = [p.text for p in doc.paragraphs if p.text.strip()]
        for tbl in doc.tables:
            for row in tbl.rows:
                parts.append(" | ".join(cell.text.strip() for cell in row.cells if cell.text.strip()))
        return "\n".join(parts)
    raise ValueError("Unsupported resume file format. Upload PDF or DOCX.")


def _split_sections(text: str) -> dict[str, list[str]]:
    """Split resume text into named sections using common resume heading patterns."""
    headings = {
        "summary": r"^(?:professional\s+)?summary$|^profile$|^objective$|^about(?:\s+me)?$",
        "skills": r"^(?:technical\s+)?skills$|^core\s+competencies$|^technologies$|^tools(?:\s+&\s+technologies)?$",
        "experience": r"^(?:work\s+)?experience$|^employment(?:\s+history)?$|^internships?$",
        "projects": r"^(?:academic\s+|personal\s+|key\s+)?projects$",
        "education": r"^education$|^academic\s+background$|^qualifications$",
        "certifications": r"^certifications?$|^licenses?(?:\s+&\s+certifications)?$|^courses$",
        "achievements": r"^achievements?$|^awards?$|^honors?$|^accomplishments?$",
    }
    sections: dict[str, list[str]] = {"header": []}
    current = "header"
    for raw_line in (text or "").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        cleaned = re.sub(r"[:\-–|]+$", "", line).strip().lower()
        matched_section = None
        if len(cleaned) <= 40:
            for sec, pat in headings.items():
                if re.match(pat, cleaned, re.I):
                    matched_section = sec
                    break
        if matched_section:
            current = matched_section
            sections.setdefault(current, [])
        else:
            sections.setdefault(current, []).append(line)
    return sections


def _lines_to_entries(lines: list[str], max_items: int = 12) -> list[dict[str, str]]:
    """Convert raw section lines into structured bullet/entry dicts without fabricating info."""
    entries: list[dict[str, str]] = []
    for line in lines[:max_items * 2]:
        clean = re.sub(r"^[•\-*▪◦]+\s*", "", line).strip()
        if len(clean) < 4:
            continue
        entries.append({"title": clean[:180], "description": clean if len(clean) > 180 else ""})
        if len(entries) >= max_items:
            break
    return entries


def parse_resume_profile(text: str, filename: str = "") -> dict[str, Any]:
    """Parse an independent candidate profile with section-level provenance."""
    sections = _split_sections(text)
    emails = re.findall(r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}", text or "")
    phones = re.findall(r"(?:\+?\d[\d ()-]{7,}\d)", text or "")

    tech_skills = extract_skills_from_text(text)
    nontech_skills = extract_non_tech_skills(text)
    all_skills = sorted(set(tech_skills) | set(nontech_skills))
    tools = sorted(s for s in tech_skills if s in TOOL_TERMS)

    lower = (text or "").lower()
    domains = sorted(d for d in DOMAIN_TERMS if d in lower)

    # Infer likely category from extracted skills
    if len(tech_skills) >= max(2, len(nontech_skills)):
        job_category = "technical"
    elif len(nontech_skills) > len(tech_skills):
        job_category = "non_technical"
    else:
        job_category = "technical"

    # Build provenance map: which section supports each skill
    evidence_map: dict[str, list[str]] = {}
    for skill in all_skills:
        supporting: list[str] = []
        for sec_name, sec_lines in sections.items():
            blob = " ".join(sec_lines).lower()
            if skill in blob:
                supporting.append(sec_name)
        evidence_map[skill] = supporting or ["document"]

    header_lines = sections.get("header", [])
    guessed_name = next(
        (l.strip() for l in header_lines[:4] if 2 <= len(l.split()) <= 4 and re.match(r"^[A-Za-z .'-]+$", l.strip())),
        Path(filename).stem.replace("_", " ").replace("-", " ").title() if filename else "Candidate",
    )

    summary = " ".join(sections.get("summary", []))[:1200]
    experience = _lines_to_entries(sections.get("experience", []))
    projects = _lines_to_entries(sections.get("projects", []))
    education = _lines_to_entries(sections.get("education", []))
    certifications = _lines_to_entries(sections.get("certifications", []))
    achievements = _lines_to_entries(sections.get("achievements", []))

    # Compute completeness score
    checks = [
        bool(guessed_name),
        bool(emails),
        bool(summary),
        len(all_skills) >= 3,
        bool(experience or projects),
        bool(education),
    ]
    completeness = round(100 * sum(checks) / len(checks))

    return {
        "name": guessed_name,
        "email": emails[0] if emails else "",
        "phone": phones[0] if phones else "",
        "summary": summary,
        "skills": all_skills,
        "tools": tools,
        "experience": experience,
        "projects": projects,
        "education": education,
        "certifications": certifications,
        "achievements": achievements,
        "domain_experience": domains,
        "evidence_map": evidence_map,
        "job_category": job_category,
        "completeness": completeness,
    }
