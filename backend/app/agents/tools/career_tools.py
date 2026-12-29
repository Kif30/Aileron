"""Career intelligence tools (skill gaps, roadmap, interview prep, cover letter, company analysis)."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select

from app.agents.tool_registry import registry
from app.db import Candidate, Company, Job, Resume, Session
from app.matching import compute_job_match
from app.normalize import extract_skills_from_text
from app.preferences import DEFAULT_PREFERENCES


def analyze_skill_gaps(mode: str = "all", resume_id: int | None = None) -> dict[str, Any]:
    with Session() as db:
        r = db.get(Resume, int(resume_id)) if resume_id else db.scalar(select(Resume).where(Resume.is_default.is_(True)).limit(1))
        cand_skills = {s.lower() for s in ((r.skills if r else None) or (db.get(Candidate, 1).skills if db.get(Candidate, 1) else []))}
        jobs = db.scalars(select(Job).where(Job.active.is_(True))).all()
        if mode in ("technical", "non_technical"):
            jobs = [j for j in jobs if j.job_category == mode]
        counts: dict[str, int] = {}
        for j in jobs:
            for s in set(j.required_skills or extract_skills_from_text(f"{j.title} {j.description}")):
                sl = s.lower()
                if sl not in cand_skills:
                    counts[sl] = counts.get(sl, 0) + 1
        top = [{"skill": k, "jobs_demanding": v, "pct": round(100 * v / max(1, len(jobs)))} for k, v in sorted(counts.items(), key=lambda x: x[1], reverse=True)[:12]]
        return {"jobs_analyzed": len(jobs), "candidate_skills_count": len(cand_skills), "top_missing_skills": top}


def generate_learning_roadmap(mode: str = "technical", resume_id: int | None = None) -> dict[str, Any]:
    gaps = analyze_skill_gaps(mode=mode, resume_id=resume_id)
    top = gaps["top_missing_skills"][:6]
    weeks = [
        {"week": idx + 1, "focus_skill": g["skill"], "reason": f"Appears in {g['jobs_demanding']} ({g['pct']}%) active {mode} postings."}
        for idx, g in enumerate(top)
    ]
    return {"mode": mode, "roadmap": weeks, "note": "Built directly from live skill demand across stored job postings."}


def prepare_interview(job_id: int | None = None, interview_type: str = "technical") -> dict[str, Any]:
    with Session() as db:
        j = db.get(Job, int(job_id)) if job_id else db.scalar(select(Job).where(Job.active.is_(True)).limit(1))
        if not j:
            return {"error": "No job available to prepare for."}
        if interview_type.lower() == "hr":
            qs = [
                f"Tell me about yourself and why you are interested in {j.company}.",
                "Walk through a challenge you faced on a project and how you resolved it.",
                f"What about the {j.title} role fits your 1–2 year career goals?",
                "Describe a time you collaborated across teams under a tight deadline.",
                "What are your expectations regarding work arrangement and growth?",
            ]
        else:
            skills = (j.required_skills or [])[:5]
            qs = [
                f"How would you approach designing a core solution for {j.title} at {j.company}?",
                *[f"Explain a real project where you applied {s} and a tradeoff you made." for s in skills[:3]],
                "How do you test, debug, and monitor code or analysis quality before delivery?",
            ]
        return {"job_id": j.id, "job": j.title, "company": j.company, "interview_type": interview_type, "questions": qs}


def generate_cover_letter(job_id: int, resume_id: int | None = None) -> dict[str, Any]:
    with Session() as db:
        j = db.get(Job, int(job_id))
        if not j:
            return {"error": f"Job #{job_id} not found"}
        r = db.get(Resume, int(resume_id)) if resume_id else db.scalar(select(Resume).where(Resume.is_default.is_(True)).limit(1))
        cand = db.get(Candidate, 1)
        skills = (r.skills if r else None) or (cand.skills if cand else [])
        name = (cand.name if cand else "") or "Candidate"
        m = compute_job_match(j, skills, "", DEFAULT_PREFERENCES)
        lead = ", ".join(m["matched_skills"][:6] or skills[:6]) or "the skills documented in my resume"
        text = (
            f"Dear {j.company} Hiring Team,\n\n"
            f"I am excited to apply for the {j.title} role. My documented experience includes {lead}. "
            f"I would welcome the opportunity to discuss how my verified background can support your team.\n\n"
            f"Sincerely,\n{name}"
        )
        return {"job": j.title, "company": j.company, "cover_letter": text, "integrity_note": "Uses only verified candidate skills."}


def analyze_company(company_name: str = "") -> dict[str, Any]:
    with Session() as db:
        q = select(Company)
        rows = db.scalars(q).all()
        if company_name:
            rows = [c for c in rows if company_name.lower() in c.name.lower()]
        if not rows:
            return {"error": f"No company matching '{company_name}' found."}
        out = []
        for c in rows[:5]:
            open_jobs = db.scalars(select(Job).where(Job.company == c.name, Job.active.is_(True))).all()
            out.append({
                "id": c.id,
                "name": c.name,
                "domain": c.domain,
                "careers_url": c.careers_url,
                "ats": c.ats,
                "verification": c.verification,
                "integration_health": c.integration_health,
                "open_jobs": len(open_jobs),
                "last_scan": c.last_scan.isoformat() if c.last_scan else None,
            })
        return {"companies": out}


def register_career_tools() -> None:
    registry.register("analyze_skill_gaps", "Identify top missing skills across active job postings.", "career_intelligence", analyze_skill_gaps, optional_args=["mode", "resume_id"])
    registry.register("generate_learning_roadmap", "Build a prioritized week-by-week learning roadmap from live job demand.", "career_intelligence", generate_learning_roadmap, optional_args=["mode", "resume_id"])
    registry.register("prepare_interview", "Generate technical or HR interview practice questions for a role.", "career_intelligence", prepare_interview, optional_args=["job_id", "interview_type"])
    registry.register("generate_cover_letter", "Draft an evidence-backed cover letter for a specific job.", "career_intelligence", generate_cover_letter, required_args=["job_id"], optional_args=["resume_id"])
    registry.register("analyze_company", "Inspect verification status, ATS health, and open roles for a company.", "career_intelligence", analyze_company, optional_args=["company_name"])
