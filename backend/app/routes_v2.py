"""API routes for Multi-Resume Library, Resume-Based Matching, and Truthful ATS Optimization."""

from __future__ import annotations

import io
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, Form, HTTPException, Response, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import func, select

from app.applied_guard import build_applied_index, is_job_suppressed
from app.ats_optimizer import build_ats_optimization
from app.classification import classify_job
from app.db import (
    ATSOptimization,
    Application,
    Candidate,
    Job,
    Resume,
    ResumeJobMatch,
    ResumeVersion,
    Session,
    Setting,
    utcnow,
)
from app.matching import compute_job_match
from app.preferences import DEFAULT_PREFERENCES
from app.resume_parser import extract_text_from_bytes, parse_resume_profile, save_resume_file

router = APIRouter(prefix="/api", tags=["resumes-ats"])


def _prefs(db) -> dict:
    row = db.get(Setting, "preferences")
    if row and isinstance(row.value, dict):
        return {**DEFAULT_PREFERENCES, **row.value}
    return dict(DEFAULT_PREFERENCES)


def _serialize_resume(r: Resume, matched_count: int = 0) -> dict[str, Any]:
    return {
        "id": r.id,
        "name": r.name,
        "category": r.category,
        "job_category": r.job_category,
        "filename": r.filename,
        "mime_type": r.mime_type,
        "email": r.email,
        "phone": r.phone,
        "summary": r.summary,
        "skills": r.skills or [],
        "tools": r.tools or [],
        "projects": r.projects or [],
        "experience": r.experience or [],
        "education": r.education or [],
        "certifications": r.certifications or [],
        "achievements": r.achievements or [],
        "domain_experience": r.domain_experience or [],
        "evidence_map": r.evidence_map or {},
        "completeness": r.completeness,
        "is_default": r.is_default,
        "matched_jobs_count": matched_count,
        "has_original_file": bool(r.file_path and Path(r.file_path).exists()),
        "created_at": r.created_at.isoformat() if r.created_at else None,
        "updated_at": r.updated_at.isoformat() if r.updated_at else None,
    }


def _recalculate_resume_matches(db, resume: Resume, mode: str | None = None) -> int:
    """Compute and persist resume-specific matches in resume_job_matches."""
    prefs = _prefs(db)
    jobs = db.scalars(select(Job).where(Job.active.is_(True))).all()
    existing_map = {
        m.job_id: m
        for m in db.scalars(select(ResumeJobMatch).where(ResumeJobMatch.resume_id == resume.id)).all()
    }
    now = utcnow()
    for j in jobs:
        res = compute_job_match(
            j,
            resume.skills or [],
            resume.summary or "",
            prefs,
            mode=mode,
            resume_id=resume.id,
            resume_name=resume.name,
        )
        row = existing_map.get(j.id)
        if not row:
            row = ResumeJobMatch(resume_id=resume.id, job_id=j.id)
            db.add(row)
        row.score = res["score"]
        row.technical_score = res["technical_score"]
        row.role_score = res["role_score"]
        row.location_score = res["location_score"]
        row.experience_score = res["experience_score"]
        row.semantic_score = res["semantic_score"]
        row.matched_skills = res["matched_skills"]
        row.missing_required_skills = res["missing_required_skills"]
        row.missing_preferred_skills = res["missing_preferred_skills"]
        row.eligibility_warnings = res["eligibility_warnings"]
        row.explanation = res["explanation"]
        row.calculated_at = now
    db.commit()
    return len(jobs)


# ---------------------------------------------------------------------------
# Resume Library Endpoints
# ---------------------------------------------------------------------------

@router.get("/resumes/library")
def list_resumes():
    with Session() as db:
        rows = db.scalars(select(Resume).order_by(Resume.is_default.desc(), Resume.updated_at.desc())).all()
        counts = dict(
            db.execute(
                select(ResumeJobMatch.resume_id, func.count(ResumeJobMatch.id))
                .where(ResumeJobMatch.score >= 55)
                .group_by(ResumeJobMatch.resume_id)
            ).all()
        )
        return {"items": [_serialize_resume(r, counts.get(r.id, 0)) for r in rows]}


@router.post("/resumes/upload")
async def upload_library_resume(
    file: UploadFile = File(...),
    name: str = Form(""),
    category: str = Form("General"),
    job_category: str = Form("auto"),
    set_default: bool = Form(False),
):
    fname = (file.filename or "resume.pdf")
    lower = fname.lower()
    if not lower.endswith((".pdf", ".docx")):
        raise HTTPException(415, "Upload a PDF or DOCX file.")
    content = await file.read(10 * 1024 * 1024 + 1)
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(413, "Resume exceeds the 10 MB limit.")
    try:
        raw_text = extract_text_from_bytes(fname, content)
    except Exception as exc:
        raise HTTPException(422, f"Could not parse resume: {exc}")

    parsed = parse_resume_profile(raw_text, fname)
    stored_path = save_resume_file(fname, content)
    final_cat = parsed["job_category"] if job_category == "auto" else job_category
    final_name = name.strip() or Path(fname).stem.replace("_", " ").replace("-", " ").title()
    mime = "application/pdf" if lower.endswith(".pdf") else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

    with Session() as db:
        existing_count = db.scalar(select(func.count()).select_from(Resume)) or 0
        make_default = set_default or existing_count == 0
        if make_default:
            for old in db.scalars(select(Resume).where(Resume.is_default.is_(True))).all():
                old.is_default = False

        resume = Resume(
            name=final_name[:200],
            category=category[:100],
            job_category=final_cat,
            filename=fname[:255],
            file_path=stored_path,
            mime_type=mime,
            raw_text=raw_text[:100000],
            email=parsed["email"],
            phone=parsed["phone"],
            summary=parsed["summary"],
            skills=parsed["skills"],
            tools=parsed["tools"],
            projects=parsed["projects"],
            experience=parsed["experience"],
            education=parsed["education"],
            certifications=parsed["certifications"],
            achievements=parsed["achievements"],
            domain_experience=parsed["domain_experience"],
            evidence_map=parsed["evidence_map"],
            completeness=parsed["completeness"],
            is_default=make_default,
            created_at=utcnow(),
            updated_at=utcnow(),
        )
        db.add(resume)
        db.flush()

        db.add(
            ResumeVersion(
                resume_id=resume.id,
                label=f"Original: {final_name}",
                source_filename=fname,
                summary=parsed["summary"],
                skills=parsed["skills"],
                notes=f"Independently parsed {len(parsed['skills'])} skills from {fname}.",
                mode="upload",
            )
        )
        db.commit()
        db.refresh(resume)

        # Immediately compute matches for this new resume
        matched_total = _recalculate_resume_matches(db, resume)
        strong_count = db.scalar(
            select(func.count()).select_from(ResumeJobMatch).where(
                ResumeJobMatch.resume_id == resume.id, ResumeJobMatch.score >= 55
            )
        ) or 0
        return {
            "resume": _serialize_resume(resume, strong_count),
            "jobs_evaluated": matched_total,
        }


@router.get("/resumes/{resume_id}")
def get_resume_detail(resume_id: int):
    with Session() as db:
        r = db.get(Resume, resume_id)
        if not r:
            raise HTTPException(404, "Resume not found")
        strong = db.scalar(
            select(func.count()).select_from(ResumeJobMatch).where(
                ResumeJobMatch.resume_id == r.id, ResumeJobMatch.score >= 55
            )
        ) or 0
        data = _serialize_resume(r, strong)
        data["raw_text"] = r.raw_text[:30000]
        versions = db.scalars(
            select(ResumeVersion).where(ResumeVersion.resume_id == r.id).order_by(ResumeVersion.created.desc())
        ).all()
        data["versions"] = [
            {"id": v.id, "label": v.label, "mode": v.mode, "notes": v.notes, "created": v.created.isoformat()}
            for v in versions
        ]
        return {"resume": data}


@router.patch("/resumes/{resume_id}")
def update_resume(resume_id: int, payload: dict[str, Any]):
    with Session() as db:
        r = db.get(Resume, resume_id)
        if not r:
            raise HTTPException(404, "Resume not found")
        allowed = (
            "name", "category", "job_category", "email", "phone", "summary",
            "skills", "tools", "projects", "experience", "education",
            "certifications", "achievements", "domain_experience",
        )
        for field in allowed:
            if field in payload:
                setattr(r, field, payload[field])
        # Recompute completeness
        checks = [
            bool(r.name), bool(r.email), bool(r.summary),
            len(r.skills or []) >= 3, bool(r.experience or r.projects), bool(r.education),
        ]
        r.completeness = round(100 * sum(checks) / len(checks))
        r.updated_at = utcnow()
        db.commit()
        _recalculate_resume_matches(db, r)
        strong = db.scalar(
            select(func.count()).select_from(ResumeJobMatch).where(
                ResumeJobMatch.resume_id == r.id, ResumeJobMatch.score >= 55
            )
        ) or 0
        return {"resume": _serialize_resume(r, strong)}


@router.post("/resumes/{resume_id}/default")
def set_default_resume(resume_id: int):
    with Session() as db:
        target = db.get(Resume, resume_id)
        if not target:
            raise HTTPException(404, "Resume not found")
        for r in db.scalars(select(Resume)).all():
            r.is_default = (r.id == resume_id)
        pref_row = db.get(Setting, "preferences")
        prefs = dict(pref_row.value) if (pref_row and isinstance(pref_row.value, dict)) else dict(DEFAULT_PREFERENCES)
        prefs["selected_resume_id"] = resume_id
        if not pref_row:
            db.add(Setting(key="preferences", value=prefs))
        else:
            pref_row.value = prefs
            pref_row.updated = utcnow()
        db.commit()
        return {"default_resume_id": resume_id, "name": target.name}


@router.get("/resumes/{resume_id}/download")
def download_original_resume(resume_id: int):
    with Session() as db:
        r = db.get(Resume, resume_id)
        if not r:
            raise HTTPException(404, "Resume not found")
        if not r.file_path or not Path(r.file_path).exists():
            raise HTTPException(404, "Original file not found on disk.")
        return FileResponse(
            r.file_path,
            media_type=r.mime_type or "application/octet-stream",
            filename=r.filename or f"{r.name}.pdf",
        )


@router.delete("/resumes/{resume_id}")
def delete_resume(resume_id: int):
    with Session() as db:
        r = db.get(Resume, resume_id)
        if not r:
            raise HTTPException(404, "Resume not found")
        was_default = r.is_default
        for m in db.scalars(select(ResumeJobMatch).where(ResumeJobMatch.resume_id == resume_id)).all():
            db.delete(m)
        db.delete(r)
        db.commit()
        if was_default:
            nxt = db.scalar(select(Resume).order_by(Resume.updated_at.desc()).limit(1))
            if nxt:
                nxt.is_default = True
                db.commit()
        return {"deleted": True, "id": resume_id}


# ---------------------------------------------------------------------------
# Resume-Specific Matching & Comparison
# ---------------------------------------------------------------------------

@router.post("/resumes/{resume_id}/match")
def recalculate_for_resume(resume_id: int, mode: str | None = None):
    with Session() as db:
        r = db.get(Resume, resume_id)
        if not r:
            raise HTTPException(404, "Resume not found")
        count = _recalculate_resume_matches(db, r, mode=mode)
        return {"resume_id": resume_id, "resume_name": r.name, "jobs_matched": count}


@router.get("/resumes/{resume_id}/jobs")
def get_jobs_for_resume(resume_id: int, mode: str = "all", limit: int = 120, exclude_applied: bool = True):
    with Session() as db:
        r = db.get(Resume, resume_id)
        if not r:
            raise HTTPException(404, "Resume not found")
        prefs = _prefs(db)
        jobs = db.scalars(select(Job).where(Job.active.is_(True))).all()
        if exclude_applied:
            applied_idx = build_applied_index(db)
            jobs = [j for j in jobs if not is_job_suppressed(j, applied_idx)[0]]
        if mode in ("technical", "non_technical"):
            jobs = [j for j in jobs if (j.job_category or classify_job(j.title, j.description)) == mode]
        items = [
            compute_job_match(
                j,
                r.skills or [],
                r.summary or "",
                prefs,
                mode=mode,
                resume_id=r.id,
                resume_name=r.name,
            )
            for j in jobs
        ]
        items.sort(key=lambda x: x["score"], reverse=True)
        return {
            "resume_id": r.id,
            "resume_name": r.name,
            "mode": mode,
            "total": len(items),
            "items": items[:limit],
            "disclaimer": "JobPilot internal matching estimate — not an employer ATS score.",
        }


@router.get("/resumes/compare/{job_id}")
def compare_resumes_for_job(job_id: int):
    with Session() as db:
        job = db.get(Job, job_id)
        if not job:
            raise HTTPException(404, "Job not found")
        prefs = _prefs(db)
        resumes = db.scalars(select(Resume).order_by(Resume.is_default.desc(), Resume.id.asc())).all()
        results = []
        for r in resumes:
            m = compute_job_match(
                job, r.skills or [], r.summary or "", prefs, resume_id=r.id, resume_name=r.name
            )
            results.append({
                "resume_id": r.id,
                "resume_name": r.name,
                "category": r.category,
                "is_default": r.is_default,
                "score": m["score"],
                "technical_score": m["technical_score"],
                "matched_skills": m["matched_skills"],
                "missing_required_skills": m["missing_required_skills"],
                "explanation": m["explanation"],
            })
        results.sort(key=lambda x: x["score"], reverse=True)
        return {
            "job_id": job.id,
            "job_title": job.title,
            "company": job.company,
            "best_resume": results[0] if results else None,
            "comparisons": results,
        }


# ---------------------------------------------------------------------------
# Truthful ATS Keyword Optimization Endpoints
# ---------------------------------------------------------------------------

def _serialize_opt(o: ATSOptimization) -> dict[str, Any]:
    return {
        "id": o.id,
        "resume_id": o.resume_id,
        "job_id": o.job_id,
        "job_title": o.job_title,
        "job_company": o.job_company,
        "job_description": o.job_description[:4000],
        "analysis": o.analysis or {},
        "suggestions": o.suggestions or [],
        "required_coverage": o.required_coverage,
        "preferred_coverage": o.preferred_coverage,
        "optimization_score": o.optimization_score,
        "created_at": o.created_at.isoformat() if o.created_at else None,
        "updated_at": o.updated_at.isoformat() if o.updated_at else None,
    }


@router.post("/ats/analyze")
def analyze_ats(payload: dict[str, Any]):
    resume_id = payload.get("resume_id")
    job_id = payload.get("job_id")
    custom_title = str(payload.get("job_title") or "").strip()
    custom_company = str(payload.get("job_company") or "").strip()
    custom_desc = str(payload.get("job_description") or "").strip()

    with Session() as db:
        resume = db.get(Resume, int(resume_id)) if resume_id else db.scalar(select(Resume).where(Resume.is_default.is_(True)).limit(1))
        if not resume:
            resume = db.scalar(select(Resume).limit(1))
        if not resume:
            # Fallback to legacy candidate profile if user hasn't uploaded to Resume Library yet
            cand = db.get(Candidate, 1)
            if not cand:
                raise HTTPException(409, "Upload at least one resume first.")
            resume_obj: Any = cand
            rid = 0
        else:
            resume_obj = resume
            rid = resume.id

        if not job_id:
            raise HTTPException(
                400,
                "ATS optimization requires a saved job. Save a job using the heart icon first, then launch optimization from Saved Jobs.",
            )
        saved_app = db.scalar(
            select(Application).where(
                Application.job_id == int(job_id),
                Application.status == "saved",
            )
        )
        if not saved_app:
            raise HTTPException(
                400,
                "This job is not currently in Saved Jobs. Save it first to run ATS keyword optimization.",
            )
        job = db.get(Job, int(job_id))
        if not job:
            raise HTTPException(404, "Job not found")
        j_title, j_company, j_desc = job.title, job.company, job.description
        jid = job.id

        result = build_ats_optimization(resume_obj, j_title, j_company, j_desc)
        opt = ATSOptimization(
            resume_id=rid,
            job_id=jid,
            job_title=j_title[:300],
            job_company=j_company[:180],
            job_description=j_desc[:40000],
            analysis=result["analysis"],
            suggestions=result["suggestions"],
            required_coverage=result["required_coverage"],
            preferred_coverage=result["preferred_coverage"],
            optimization_score=result["optimization_score"],
            created_at=utcnow(),
            updated_at=utcnow(),
        )
        db.add(opt)
        db.commit()
        db.refresh(opt)
        return _serialize_opt(opt)


@router.get("/ats/optimizations")
def list_ats_optimizations():
    with Session() as db:
        rows = db.scalars(select(ATSOptimization).order_by(ATSOptimization.updated_at.desc()).limit(30)).all()
        return {"items": [_serialize_opt(o) for o in rows]}


@router.get("/ats/optimizations/{opt_id}")
def get_ats_optimization(opt_id: int):
    with Session() as db:
        o = db.get(ATSOptimization, opt_id)
        if not o:
            raise HTTPException(404, "Optimization not found")
        return _serialize_opt(o)


@router.patch("/ats/optimizations/{opt_id}/suggestions/{sug_id}")
def update_ats_suggestion(opt_id: int, sug_id: str, payload: dict[str, Any]):
    status = payload.get("status", "pending")
    if status not in ("pending", "accepted", "rejected"):
        raise HTTPException(422, "Status must be pending, accepted, or rejected.")
    with Session() as db:
        o = db.get(ATSOptimization, opt_id)
        if not o:
            raise HTTPException(404, "Optimization not found")
        sugs = [dict(s) for s in (o.suggestions or [])]
        found = False
        for s in sugs:
            if s.get("id") == sug_id:
                s["status"] = status
                if "after" in payload:
                    s["after"] = str(payload["after"])
                found = True
                break
        if not found:
            raise HTTPException(404, "Suggestion not found")
        o.suggestions = sugs
        o.updated_at = utcnow()
        db.commit()
        return _serialize_opt(o)


def _apply_accepted_suggestions(resume: Any, opt: ATSOptimization) -> tuple[str, list[str], list[str]]:
    """Apply ONLY user-accepted suggestions; NEVER invent or add unsupported skills."""
    summary = getattr(resume, "summary", "") or ""
    skills = list(getattr(resume, "skills", None) or [])
    notes: list[str] = []
    for s in (opt.suggestions or []):
        if s.get("status") != "accepted":
            continue
        typ = s.get("type")
        if typ == "improve_summary" and s.get("after"):
            summary = str(s["after"]).strip()
            notes.append("Updated summary (verified evidence only)")
        elif typ in ("add_supported_keyword", "reorder_skills") and s.get("after"):
            skills = [x.strip() for x in str(s["after"]).split(",") if x.strip()]
            notes.append(f"Applied skills update ({s.get('title')})")
        elif typ == "clarify_partial" and s.get("after"):
            kw = str(s["after"]).strip()
            if kw and kw.lower() not in {x.lower() for x in skills}:
                skills.append(kw)
                notes.append(f"User confirmed partially supported skill: {kw}")
    return summary, skills, notes


@router.post("/ats/optimizations/{opt_id}/save-version")
def save_optimized_version(opt_id: int, payload: dict[str, Any] | None = None):
    body = payload or {}
    with Session() as db:
        o = db.get(ATSOptimization, opt_id)
        if not o:
            raise HTTPException(404, "Optimization not found")
        resume = db.get(Resume, o.resume_id) if o.resume_id else db.get(Candidate, 1)
        if not resume:
            raise HTTPException(404, "Source resume not found")

        summary, skills, applied = _apply_accepted_suggestions(resume, o)
        label = str(body.get("label") or f"ATS Optimized: {o.job_title}" + (f" @ {o.job_company}" if o.job_company else ""))[:200]
        unsupported = (o.analysis or {}).get("skills_to_learn_not_added", [])
        note_text = (
            f"Applied {len(applied)} accepted suggestions: {'; '.join(applied) or 'None'}. "
            f"Original resume preserved unchanged. "
            f"Skills to Learn (NOT added): {', '.join(unsupported[:10]) or 'None'}."
        )
        ver = ResumeVersion(
            resume_id=o.resume_id or None,
            job_id=o.job_id,
            label=label,
            source_filename=getattr(resume, "filename", "") or getattr(resume, "source_resume", "") or "",
            summary=summary,
            skills=skills,
            notes=note_text,
            mode="ats_optimized",
        )
        db.add(ver)
        db.commit()
        db.refresh(ver)
        return {
            "version_id": ver.id,
            "label": ver.label,
            "summary": summary,
            "skills": skills,
            "applied_changes": applied,
            "skills_to_learn_not_added": unsupported,
        }


@router.get("/ats/optimizations/{opt_id}/export.docx")
def export_optimized_docx(opt_id: int):
    from docx import Document
    with Session() as db:
        o = db.get(ATSOptimization, opt_id)
        if not o:
            raise HTTPException(404, "Optimization not found")
        resume = db.get(Resume, o.resume_id) if o.resume_id else db.get(Candidate, 1)
        if not resume:
            raise HTTPException(404, "Source resume not found")
        summary, skills, _ = _apply_accepted_suggestions(resume, o)
        doc = Document()
        doc.add_heading(getattr(resume, "name", "Candidate") or "Candidate", 0)
        contact = " · ".join(x for x in (getattr(resume, "email", ""), getattr(resume, "phone", "")) if x)
        if contact:
            doc.add_paragraph(contact)
        doc.add_heading("Professional Summary", level=1)
        doc.add_paragraph(summary or f"Targeting {o.job_title}.")
        if skills:
            doc.add_heading("Skills", level=1)
            doc.add_paragraph(", ".join(skills))
        for heading, vals in [
            ("Experience", getattr(resume, "experience", []) or []),
            ("Projects", getattr(resume, "projects", []) or []),
            ("Education", getattr(resume, "education", []) or []),
            ("Certifications", getattr(resume, "certifications", []) or []),
        ]:
            if vals:
                doc.add_heading(heading, level=1)
                for v in vals:
                    txt = v if isinstance(v, str) else (v.get("title") or v.get("description") or "")
                    if txt:
                        doc.add_paragraph(str(txt), style="List Bullet")
        out = io.BytesIO()
        doc.save(out)
        return Response(
            out.getvalue(),
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f'attachment; filename="jobpilot-ats-{opt_id}.docx"'},
        )


@router.get("/ats/optimizations/{opt_id}/export.pdf")
def export_optimized_pdf(opt_id: int):
    from reportlab.lib.pagesizes import letter
    from reportlab.pdfgen import canvas
    with Session() as db:
        o = db.get(ATSOptimization, opt_id)
        if not o:
            raise HTTPException(404, "Optimization not found")
        resume = db.get(Resume, o.resume_id) if o.resume_id else db.get(Candidate, 1)
        if not resume:
            raise HTTPException(404, "Source resume not found")
        summary, skills, _ = _apply_accepted_suggestions(resume, o)
        out = io.BytesIO()
        pdf = canvas.Canvas(out, pagesize=letter)
        _, height = letter
        y = height - 48
        lines = [
            getattr(resume, "name", "Candidate") or "Candidate",
            getattr(resume, "email", ""),
            getattr(resume, "phone", ""),
            "PROFESSIONAL SUMMARY",
            summary or f"Targeting {o.job_title}.",
            "SKILLS",
            ", ".join(skills),
        ]
        for heading, vals in [
            ("EXPERIENCE", getattr(resume, "experience", []) or []),
            ("PROJECTS", getattr(resume, "projects", []) or []),
            ("EDUCATION", getattr(resume, "education", []) or []),
            ("CERTIFICATIONS", getattr(resume, "certifications", []) or []),
        ]:
            if vals:
                lines.append(heading)
                for v in vals:
                    lines.append(v if isinstance(v, str) else (v.get("title") or v.get("description") or ""))
        for line in lines:
            if not line:
                continue
            pdf.setFont("Helvetica-Bold" if line.isupper() else "Helvetica", 9)
            for seg in [line[i:i + 100] for i in range(0, len(line), 100)]:
                if y < 50:
                    pdf.showPage()
                    y = height - 48
                pdf.drawString(45, y, seg)
                y -= 15
        pdf.save()
        return Response(
            out.getvalue(),
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="jobpilot-ats-{opt_id}.pdf"'},
        )


@router.post("/jobs/reclassify")
def reclassify_all_jobs():
    with Session() as db:
        jobs = db.scalars(select(Job)).all()
        tech = nontech = 0
        for j in jobs:
            cat = classify_job(j.title, j.description)
            j.job_category = cat
            if cat == "non_technical":
                nontech += 1
            else:
                tech += 1
        db.commit()
        return {"total": len(jobs), "technical": tech, "non_technical": nontech}
