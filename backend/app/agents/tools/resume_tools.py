"""Resume management & truthful ATS optimization tools for the JobPilot AI Agent."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select

from app.agents.tool_registry import registry
from app.ats_optimizer import build_ats_optimization
from app.db import ATSOptimization, Candidate, Job, Resume, ResumeVersion, Session, Setting, utcnow
from app.matching import compute_job_match
from app.preferences import DEFAULT_PREFERENCES


def list_resumes() -> dict[str, Any]:
    with Session() as db:
        rows = db.scalars(select(Resume).order_by(Resume.is_default.desc(), Resume.id.asc())).all()
        if not rows:
            c = db.get(Candidate, 1)
            return {
                "count": 0,
                "legacy_profile": {"name": c.name, "skills": c.skills or []} if c else None,
                "resumes": [],
            }
        return {
            "count": len(rows),
            "resumes": [
                {
                    "id": r.id,
                    "name": r.name,
                    "category": r.category,
                    "job_category": r.job_category,
                    "skills": (r.skills or [])[:12],
                    "completeness": r.completeness,
                    "is_default": r.is_default,
                }
                for r in rows
            ],
        }


def select_resume(resume_id: int) -> dict[str, Any]:
    with Session() as db:
        r = db.get(Resume, int(resume_id))
        if not r:
            return {"error": f"Resume #{resume_id} not found"}
        for other in db.scalars(select(Resume)).all():
            other.is_default = (other.id == r.id)
        pref = db.get(Setting, "preferences")
        vals = dict(pref.value) if (pref and isinstance(pref.value, dict)) else dict(DEFAULT_PREFERENCES)
        vals["selected_resume_id"] = r.id
        if not pref:
            db.add(Setting(key="preferences", value=vals))
        else:
            pref.value = vals
            pref.updated = utcnow()
        db.commit()
        return {"selected_resume_id": r.id, "name": r.name, "category": r.category}


def analyze_resume(resume_id: int | None = None) -> dict[str, Any]:
    with Session() as db:
        r = db.get(Resume, int(resume_id)) if resume_id else db.scalar(select(Resume).where(Resume.is_default.is_(True)).limit(1))
        if not r:
            c = db.get(Candidate, 1)
            if not c:
                return {"error": "No resume or candidate profile found."}
            return {"source": "legacy_profile", "name": c.name, "skills": c.skills or [], "summary": c.summary}
        return {
            "id": r.id,
            "name": r.name,
            "category": r.category,
            "completeness": r.completeness,
            "skills": r.skills or [],
            "tools": r.tools or [],
            "domain_experience": r.domain_experience or [],
            "summary": r.summary,
        }


def compare_resume_to_job(job_id: int) -> dict[str, Any]:
    with Session() as db:
        j = db.get(Job, int(job_id))
        if not j:
            return {"error": f"Job #{job_id} not found"}
        resumes = db.scalars(select(Resume)).all()
        if not resumes:
            c = db.get(Candidate, 1)
            m = compute_job_match(j, c.skills if c else [], c.summary if c else "", DEFAULT_PREFERENCES)
            return {"job": j.title, "company": j.company, "comparisons": [m]}
        results = []
        for r in resumes:
            m = compute_job_match(j, r.skills or [], r.summary or "", DEFAULT_PREFERENCES, resume_id=r.id, resume_name=r.name)
            results.append({"resume_id": r.id, "resume_name": r.name, "score": m["score"], "matched_skills": m["matched_skills"], "missing_required_skills": m["missing_required_skills"], "explanation": m["explanation"]})
        results.sort(key=lambda x: x["score"], reverse=True)
        return {"job_id": j.id, "job": j.title, "company": j.company, "best_resume": results[0], "comparisons": results}


def optimize_resume(job_id: int, resume_id: int | None = None) -> dict[str, Any]:
    with Session() as db:
        j = db.get(Job, int(job_id))
        if not j:
            return {"error": f"Job #{job_id} not found"}
        r = db.get(Resume, int(resume_id)) if resume_id else db.scalar(select(Resume).where(Resume.is_default.is_(True)).limit(1))
        src = r or db.get(Candidate, 1)
        if not src:
            return {"error": "Upload a resume before optimizing."}
        res = build_ats_optimization(src, j.title, j.company, j.description)
        opt = ATSOptimization(
            resume_id=r.id if r else 0,
            job_id=j.id,
            job_title=j.title,
            job_company=j.company,
            job_description=j.description[:40000],
            analysis=res["analysis"],
            suggestions=res["suggestions"],
            required_coverage=res["required_coverage"],
            preferred_coverage=res["preferred_coverage"],
            optimization_score=res["optimization_score"],
            created_at=utcnow(),
            updated_at=utcnow(),
        )
        db.add(opt)
        db.commit()
        db.refresh(opt)
        return {
            "optimization_id": opt.id,
            "job": j.title,
            "company": j.company,
            "required_coverage": opt.required_coverage,
            "preferred_coverage": opt.preferred_coverage,
            "optimization_score": opt.optimization_score,
            "supported_keywords": [x["keyword"] for x in res["analysis"]["keyword_groups"]["supported"]],
            "skills_to_learn_not_added": res["analysis"]["skills_to_learn_not_added"],
            "suggestions_count": len(res["suggestions"]),
            "integrity_note": "No unsupported skills were added.",
        }


def generate_resume_version(job_id: int, resume_id: int | None = None, label: str = "") -> dict[str, Any]:
    with Session() as db:
        j = db.get(Job, int(job_id))
        if not j:
            return {"error": f"Job #{job_id} not found"}
        r = db.get(Resume, int(resume_id)) if resume_id else db.scalar(select(Resume).where(Resume.is_default.is_(True)).limit(1))
        src = r or db.get(Candidate, 1)
        if not src:
            return {"error": "No resume available."}
        m = compute_job_match(j, src.skills or [], src.summary or "", DEFAULT_PREFERENCES)
        ordered = m["matched_skills"] + [s for s in (src.skills or []) if s.lower() not in set(m["matched_skills"])]
        ver = ResumeVersion(
            resume_id=r.id if r else None,
            job_id=j.id,
            label=label or f"Agent Draft: {j.title} @ {j.company}",
            source_filename=getattr(src, "filename", "") or getattr(src, "source_resume", ""),
            summary=getattr(src, "summary", ""),
            skills=ordered,
            notes=f"Created by AI Agent with {len(m['matched_skills'])} verified matching skills. Missing skills NOT added.",
            mode="agent_draft",
        )
        db.add(ver)
        db.commit()
        db.refresh(ver)
        return {"version_id": ver.id, "label": ver.label, "skills_count": len(ordered)}


def delete_resume(resume_id: int) -> dict[str, Any]:
    with Session() as db:
        r = db.get(Resume, int(resume_id))
        if not r:
            return {"error": f"Resume #{resume_id} not found"}
        name = r.name
        db.delete(r)
        db.commit()
        return {"deleted": True, "name": name}


def register_resume_tools() -> None:
    registry.register("list_resumes", "List all resumes in the Resume Library.", "resume_management", list_resumes)
    registry.register("select_resume", "Set the active default resume for job discovery.", "resume_management", select_resume, required_args=["resume_id"])
    registry.register("analyze_resume", "Inspect skills, completeness, and domain experience of a resume.", "resume_management", analyze_resume, optional_args=["resume_id"])
    registry.register("compare_resume_to_job", "Compare all uploaded resumes against a specific job.", "resume_management", compare_resume_to_job, required_args=["job_id"])
    registry.register("optimize_resume", "Run truthful ATS keyword analysis and suggestions for a job.", "resume_management", optimize_resume, required_args=["job_id"], optional_args=["resume_id"])
    registry.register("generate_resume_version", "Save a new tailored resume version draft (never overwrites original).", "resume_management", generate_resume_version, required_args=["job_id"], optional_args=["resume_id", "label"])
    registry.register("delete_resume", "Permanently delete a resume (SENSITIVE — requires explicit approval).", "resume_management", delete_resume, required_args=["resume_id"])
