"""Intelligent and TRUTHFUL ATS keyword optimization engine.

Non-negotiable rule: NEVER invent skills, experience, projects, certifications,
or metrics. Unsupported keywords are explicitly placed in
'Skills to Learn — Not Added to Resume'.
"""

from __future__ import annotations

import re
import uuid
from typing import Any

from app.classification import NON_TECH_SKILLS, classify_job
from app.normalize import (
    extract_skills_from_text,
    infer_education,
    infer_experience,
    split_required_preferred_skills,
)

LANGUAGE_TERMS = {"python", "java", "javascript", "typescript", "c++", "go", "rust", "sql", "html", "css"}
FRAMEWORK_TERMS = {
    "pytorch", "tensorflow", "scikit-learn", "sklearn", "keras", "fastapi",
    "django", "flask", "react", "node.js", "langchain", "langgraph",
    "transformers", "hugging face", "xgboost", "lightgbm", "pandas", "numpy",
}
TOOL_TERMS = {
    "docker", "kubernetes", "git", "linux", "aws", "gcp", "azure", "spark",
    "pyspark", "airflow", "kafka", "dbt", "tableau", "power bi", "excel",
    "postgresql", "mysql", "mongodb", "redis", "sqlite", "mlflow", "ci/cd",
    "pytest", "chromadb", "pinecone", "faiss", "salesforce", "hubspot",
}
DOMAIN_TERMS = {
    "machine learning", "deep learning", "nlp", "natural language processing",
    "computer vision", "generative ai", "llm", "rag", "mlops", "data analysis",
    "data visualization", "feature engineering", "statistics", "probability",
    "embeddings", "prompt engineering", "fine-tuning", "rest api", "graphql",
    "vector database",
}


def analyze_job_description(title: str, description: str) -> dict[str, Any]:
    """Extract structured ATS requirements from a job description."""
    desc = description or ""
    req_tech, pref_tech = split_required_preferred_skills(title, desc)
    lower = f" {(title + ' ' + desc).lower()} "
    all_nontech = [s for s in NON_TECH_SKILLS if s in lower]

    languages = sorted(s for s in req_tech + pref_tech if s in LANGUAGE_TERMS)
    frameworks = sorted(s for s in req_tech + pref_tech if s in FRAMEWORK_TERMS)
    tools = sorted(s for s in req_tech + pref_tech if s in TOOL_TERMS)
    domains = sorted(s for s in req_tech + pref_tech if s in DOMAIN_TERMS)
    business_skills = sorted(s for s in all_nontech if s not in ("communication", "problem solving", "time management", "collaboration", "leadership"))
    soft_skills = sorted(s for s in all_nontech if s in ("communication", "problem solving", "time management", "collaboration", "leadership"))

    # Extract concise responsibility bullets
    resp_lines: list[str] = []
    for line in desc.splitlines():
        l = line.strip()
        if (l.startswith(("-", "•", "*")) or re.match(r"^(build|develop|design|lead|manage|collaborate|analyze|create|drive|coordinate|support)\b", l, re.I)) and 20 <= len(l) <= 220:
            resp_lines.append(re.sub(r"^[•\-*]+\s*", "", l))
            if len(resp_lines) >= 8:
                break

    all_keywords = sorted(set(req_tech) | set(pref_tech) | set(all_nontech))
    return {
        "job_category": classify_job(title, desc),
        "required_technical_skills": req_tech,
        "preferred_technical_skills": pref_tech,
        "programming_languages": languages,
        "frameworks": frameworks,
        "tools_and_platforms": tools,
        "domain_terminology": domains,
        "business_skills": business_skills,
        "soft_skills": soft_skills,
        "responsibilities": resp_lines,
        "education_requirements": infer_education(desc),
        "experience_requirements": infer_experience(desc, title),
        "important_keywords": all_keywords,
    }


def _evidence_blob(resume: Any) -> tuple[str, str, set[str]]:
    """Build explicit skills set, full evidence text, and explicit summary/skills text."""
    explicit_skills = {s.strip().lower() for s in (getattr(resume, "skills", None) or []) if s.strip()}
    tools = {s.strip().lower() for s in (getattr(resume, "tools", None) or []) if s.strip()}
    explicit_skills |= tools

    parts: list[str] = [
        getattr(resume, "summary", "") or "",
        getattr(resume, "raw_text", "") or "",
    ]
    for field_name in ("experience", "projects", "education", "certifications", "achievements"):
        vals = getattr(resume, field_name, None) or []
        for v in vals:
            if isinstance(v, str):
                parts.append(v)
            elif isinstance(v, dict):
                parts.append(" ".join(str(x) for x in v.values() if x))
    full_blob = " ".join(parts).lower()
    explicit_header = (" ".join(explicit_skills) + " " + (getattr(resume, "summary", "") or "")).lower()
    return explicit_header, full_blob, explicit_skills


def _partial_match(keyword: str, blob: str) -> str | None:
    """Detect related terms in the candidate's actual resume requiring clarification."""
    related_map = {
        "rest api": ["fastapi", "django", "flask", "api", "endpoint"],
        "machine learning": ["scikit-learn", "pytorch", "tensorflow", "model", "classification", "regression"],
        "deep learning": ["pytorch", "tensorflow", "keras", "neural"],
        "nlp": ["transformers", "hugging face", "langchain", "text", "llm"],
        "generative ai": ["llm", "openai", "langchain", "rag", "prompt"],
        "data analysis": ["pandas", "numpy", "sql", "excel", "analytics"],
        "data visualization": ["matplotlib", "seaborn", "tableau", "power bi", "chart"],
        "ci/cd": ["github actions", "gitlab", "jenkins", "pipeline"],
        "cloud": ["aws", "gcp", "azure"],
        "sql": ["postgresql", "mysql", "sqlite", "database"],
        "project management": ["coordinate", "project", "roadmap", "agile", "scrum"],
        "stakeholder management": ["stakeholder", "cross-functional", "client", "team"],
        "communication": ["present", "report", "collaborat", "document"],
    }
    hints = related_map.get(keyword.lower(), [])
    for h in hints:
        if h in blob:
            return h
    return None


def build_ats_optimization(resume: Any, job_title: str, job_company: str, job_description: str) -> dict[str, Any]:
    """Produce a complete truthful ATS analysis and editable suggestions list."""
    analysis = analyze_job_description(job_title, job_description)
    explicit_header, full_blob, explicit_skills = _evidence_blob(resume)
    job_cat = analysis["job_category"]

    # Determine which keywords count as required vs preferred based on mode
    if job_cat == "non_technical":
        required_kws = sorted(set(analysis["business_skills"]) | set(analysis["soft_skills"]) | set(analysis["required_technical_skills"]))
        preferred_kws = analysis["preferred_technical_skills"]
    else:
        required_kws = analysis["required_technical_skills"]
        preferred_kws = analysis["preferred_technical_skills"]

    supported: list[dict[str, str]] = []
    implicitly_supported: list[dict[str, str]] = []
    partial: list[dict[str, str]] = []
    unsupported: list[dict[str, str]] = []

    all_eval = sorted(set(required_kws) | set(preferred_kws))
    for kw in all_eval:
        kw_l = kw.lower()
        tier = "required" if kw in required_kws else "preferred"
        if kw_l in explicit_skills or kw_l in explicit_header:
            supported.append({"keyword": kw, "tier": tier, "evidence": "Listed explicitly in resume skills/summary."})
        elif kw_l in full_blob:
            implicitly_supported.append({"keyword": kw, "tier": tier, "evidence": "Found in your resume experience/projects/body text but not highlighted in skills/summary."})
        else:
            rel = _partial_match(kw_l, full_blob)
            if rel:
                partial.append({"keyword": kw, "tier": tier, "evidence": f"Related term '{rel}' found in your resume. Confirm only if accurate."})
            else:
                unsupported.append({"keyword": kw, "tier": tier, "evidence": "No supporting evidence in this resume. Listed under Skills to Learn — NOT added."})

    # Coverage metrics (internal estimate, NOT employer ATS score)
    sup_set = {x["keyword"].lower() for x in supported} | {x["keyword"].lower() for x in implicitly_supported}
    req_cov = round(100 * sum(1 for k in required_kws if k.lower() in sup_set) / len(required_kws)) if required_kws else 100
    pref_cov = round(100 * sum(1 for k in preferred_kws if k.lower() in sup_set) / len(preferred_kws)) if preferred_kws else 100
    opt_score = round(req_cov * 0.75 + pref_cov * 0.25)

    # Generate TRUTHFUL, actionable suggestions ONLY for supported / implicitly supported keywords
    suggestions: list[dict[str, Any]] = []

    # 1. Surface implicitly supported keywords in Skills section
    if implicitly_supported:
        kws = [x["keyword"] for x in implicitly_supported]
        suggestions.append({
            "id": uuid.uuid4().hex[:8],
            "type": "add_supported_keyword",
            "section": "Technical Skills",
            "title": "Highlight skills already proven in your resume body",
            "keywords": kws,
            "before": ", ".join((getattr(resume, "skills", None) or [])[:12]) or "(empty)",
            "after": ", ".join(sorted(set(getattr(resume, "skills", None) or []) | set(kws))),
            "reason": "These keywords already appear in your projects/experience text — surfacing them in your Skills section improves readability without inventing anything.",
            "status": "pending",
        })

    # 2. Reorder skills to put job-relevant supported keywords first
    matched_list = [x["keyword"] for x in supported if x["keyword"].lower() in explicit_skills]
    if matched_list:
        current_skills = list(getattr(resume, "skills", None) or [])
        reordered = matched_list + [s for s in current_skills if s.lower() not in {m.lower() for m in matched_list}]
        if reordered != current_skills:
            suggestions.append({
                "id": uuid.uuid4().hex[:8],
                "type": "reorder_skills",
                "section": "Technical Skills",
                "title": "Reorder skills to lead with role-matching qualifications",
                "keywords": matched_list[:8],
                "before": ", ".join(current_skills[:12]),
                "after": ", ".join(reordered[:12]),
                "reason": "Moves your verified, job-relevant skills to the front so recruiters see them immediately.",
                "status": "pending",
            })

    # 3. Improve summary using ONLY verified evidence
    current_sum = (getattr(resume, "summary", "") or "").strip()
    lead_kws = [x["keyword"] for x in (supported + implicitly_supported)[:6]]
    if lead_kws:
        improved_sum = (
            f"Candidate targeting {job_title}"
            + (f" at {job_company}" if job_company else "")
            + f", with documented experience in {', '.join(lead_kws)}. "
            + current_sum
        ).strip()
        suggestions.append({
            "id": uuid.uuid4().hex[:8],
            "type": "improve_summary",
            "section": "Professional Summary",
            "title": "Tailor summary to emphasize verified role alignment",
            "keywords": lead_kws,
            "before": current_sum or "(No summary on file)",
            "after": improved_sum,
            "reason": "Uses only keywords already supported by your resume text.",
            "status": "pending",
        })

    # 4. Clarification prompts for partially supported keywords (NOT auto-added)
    for item in partial[:4]:
        suggestions.append({
            "id": uuid.uuid4().hex[:8],
            "type": "clarify_partial",
            "section": "Verification Required",
            "title": f"Confirm whether you have used '{item['keyword']}'",
            "keywords": [item["keyword"]],
            "before": "Not explicitly listed",
            "after": item["keyword"],
            "reason": item["evidence"] + " Accept ONLY if you can genuinely defend this skill in an interview.",
            "status": "pending",
        })

    return {
        "analysis": {
            **analysis,
            "keyword_groups": {
                "supported": supported,
                "implicitly_supported": implicitly_supported,
                "partial": partial,
                "unsupported": unsupported,
            },
            "skills_to_learn_not_added": [x["keyword"] for x in unsupported],
            "disclaimer": "Internal keyword coverage and relevance estimate — NOT an employer ATS score. Unsupported skills are never added to your resume.",
        },
        "suggestions": suggestions,
        "required_coverage": req_cov,
        "preferred_coverage": pref_cov,
        "optimization_score": opt_score,
    }
