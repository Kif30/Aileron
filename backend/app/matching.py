"""Explainable job matching engine using deterministic eligibility and skill overlap."""

from __future__ import annotations

import math
import re
from typing import Any

from app.classification import NON_TECH_SKILLS, classify_job, extract_non_tech_skills
from app.normalize import extract_skills_from_text
from app.preferences import DEFAULT_PREFERENCES, ROLE_KEYWORDS


def _cosine_token_similarity(a: str, b: str) -> float:
    """Lightweight deterministic TF cosine similarity (no external network calls)."""
    toks_a = re.findall(r"[a-z0-9+#.-]{2,}", (a or "").lower())
    toks_b = re.findall(r"[a-z0-9+#.-]{2,}", (b or "").lower())
    if not toks_a or not toks_b:
        return 0.0
    freq_a: dict[str, int] = {}
    freq_b: dict[str, int] = {}
    for t in toks_a:
        freq_a[t] = freq_a.get(t, 0) + 1
    for t in toks_b:
        freq_b[t] = freq_b.get(t, 0) + 1
    common = set(freq_a) & set(freq_b)
    if not common:
        return 0.0
    dot = sum(freq_a[k] * freq_b[k] for k in common)
    mag_a = math.sqrt(sum(v * v for v in freq_a.values()))
    mag_b = math.sqrt(sum(v * v for v in freq_b.values()))
    return dot / (mag_a * mag_b) if (mag_a and mag_b) else 0.0


def compute_job_match(
    job: Any,
    candidate_skills: list[str],
    candidate_summary: str = "",
    preferences: dict | None = None,
    mode: str | None = None,
    resume_id: int | None = None,
    resume_name: str = "",
) -> dict[str, Any]:
    """Compute an explainable candidate-to-job match score.

    Note: This is JobPilot's internal estimate and NOT an employer ATS score.
    """
    prefs = preferences or DEFAULT_PREFERENCES
    cand_set = {s.strip().lower() for s in (candidate_skills or []) if s.strip()}

    title = getattr(job, "title", "") or ""
    desc = getattr(job, "description", "") or ""
    location = getattr(job, "location", "") or ""
    workplace = getattr(job, "workplace_type", "") or ""
    exp_req = getattr(job, "experience_requirements", "") or ""
    job_cat = getattr(job, "job_category", "") or classify_job(title, desc)
    effective_mode = mode or prefs.get("job_mode") or "all"

    req_tech_raw = getattr(job, "required_skills", None) or extract_skills_from_text(f"{title} {desc}")
    pref_skills_raw = getattr(job, "preferred_skills", None) or []

    # In Non-Technical mode (or non-technical jobs), evaluate business/soft/communication skills
    # and avoid penalizing for programming skills unless actually required.
    if job_cat == "non_technical" or effective_mode == "non_technical":
        nontech_req = extract_non_tech_skills(f"{title} {desc}")
        if nontech_req:
            req_set = set(nontech_req) | {s.lower() for s in req_tech_raw if s.lower() in ("sql", "excel", "tableau", "power bi", "python")}
        else:
            req_set = {s.lower() for s in req_tech_raw}
    else:
        req_set = {s.lower() for s in req_tech_raw}

    pref_set = {s.lower() for s in pref_skills_raw}

    matched_req = sorted(req_set & cand_set)
    matched_pref = sorted(pref_set & cand_set)
    matched_all = sorted((req_set | pref_set) & cand_set)
    missing_req = sorted(req_set - cand_set)
    missing_pref = sorted(pref_set - cand_set)

    # 1. Technical / Domain skill score (50%)
    if req_set:
        skill_score = round(100 * len(matched_req) / len(req_set))
    elif cand_set:
        skill_score = 50
    else:
        skill_score = 0

    # 2. Role relevance score (20%)
    title_l = title.lower()
    if effective_mode == "technical":
        target_roles = [r.lower() for r in prefs.get("technical_roles", DEFAULT_PREFERENCES["technical_roles"])]
    elif effective_mode == "non_technical":
        target_roles = [r.lower() for r in prefs.get("non_technical_roles", DEFAULT_PREFERENCES["non_technical_roles"])]
    else:
        target_roles = [
            r.lower()
            for r in (
                prefs.get("roles", DEFAULT_PREFERENCES["roles"])
                + prefs.get("technical_roles", [])
                + prefs.get("non_technical_roles", [])
            )
        ]

    role_score = 30
    for role in target_roles:
        kws = ROLE_KEYWORDS.get(role, [role])
        if role in title_l or any(kw in title_l for kw in kws):
            role_score = 100
            break
    else:
        if job_cat == "non_technical" and any(w in title_l for w in ("analyst", "associate", "coordinator", "executive", "manager", "operations", "sales", "marketing", "hr", "recruiter")):
            role_score = 75
        elif job_cat == "technical" and any(w in title_l for w in ("engineer", "developer", "scientist", "analyst", "intern", "ai", "ml", "data", "python")):
            role_score = 70

    # 3. Location & work arrangement score (15%)
    loc_l = location.lower()
    wp_l = workplace.lower()
    preferred_locs = [l.lower() for l in prefs.get("locations", DEFAULT_PREFERENCES["locations"])]
    if any(k in loc_l for k in ("bengaluru", "bangalore")):
        loc_score = 100
    elif "india" in loc_l and ("remote" in loc_l or "remote" in wp_l):
        loc_score = 100
    elif "india" in loc_l:
        loc_score = 80
    elif "remote" in loc_l or "remote" in wp_l:
        loc_score = 75
    elif any(pl.split(",")[0] in loc_l for pl in preferred_locs if pl):
        loc_score = 95
    else:
        loc_score = 35

    # 4. Experience eligibility score (10%) & warnings
    warnings: list[str] = []
    exp_score = 80
    m_years = re.search(r"(\d+)\s*(?:[-–to]+\s*(\d+))?\s*\+?\s*(?:years?|yrs?)", exp_req, re.I)
    if re.search(r"\b(intern|fresher|graduate|entry[- ]level|junior|0[-–]1|0[-–]2)\b", f"{title} {exp_req}", re.I):
        exp_score = 100
    elif re.search(r"\b(staff|principal|director|vp|head of|lead)\b", title_l):
        exp_score = 20
        warnings.append("Title suggests a senior/leadership role beyond entry-level (0–2 yrs).")
    elif m_years:
        min_yrs = int(m_years.group(1))
        if min_yrs >= 5:
            exp_score = 20
            warnings.append(f"Posting mentions {m_years.group(0)}, above your 0–2 year target range.")
        elif min_yrs >= 3:
            exp_score = 50
            warnings.append(f"Posting mentions {m_years.group(0)}, slightly above your 0–2 year target range.")
        else:
            exp_score = 95

    if req_set and skill_score < 35:
        warnings.append("Low overlap with detected required technical skills.")
    if loc_score < 50 and location:
        warnings.append(f"Location '{location}' may be outside Bengaluru / Remote - India.")
    if not cand_set:
        warnings.append("Upload or edit your resume skills to improve match accuracy.")

    # 5. Text / semantic similarity bonus (5%)
    cand_text = f"{' '.join(candidate_skills)} {candidate_summary}"
    sim_score = round(_cosine_token_similarity(cand_text, f"{title} {desc[:3000]}") * 100)

    overall = round(
        skill_score * 0.50
        + role_score * 0.20
        + loc_score * 0.15
        + exp_score * 0.10
        + sim_score * 0.05
    )

    explanation = (
        f"Matched {len(matched_req)}/{len(req_set)} required skills"
        + (f" and {len(matched_pref)}/{len(pref_set)} preferred skills" if pref_set else "")
        + f". Role relevance: {role_score}%, Location fit: {loc_score}%, Experience fit: {exp_score}%."
        + " (JobPilot internal estimate — not an employer ATS score.)"
    )

    return {
        "job_id": job.id,
        "resume_id": resume_id,
        "resume_name": resume_name,
        "job_category": job_cat,
        "title": title,
        "company": job.company,
        "url": job.url,
        "apply_url": getattr(job, "apply_url", "") or job.url,
        "location": location,
        "workplace_type": workplace,
        "employment_type": getattr(job, "employment_type", "") or "",
        "experience_requirements": exp_req,
        "ats": getattr(job, "ats", "") or "",
        "score": overall,
        "technical_score": skill_score,
        "role_score": role_score,
        "location_score": loc_score,
        "experience_score": exp_score,
        "semantic_score": sim_score,
        "matched_skills": matched_all,
        "missing_skills": missing_req,
        "missing_required_skills": missing_req,
        "missing_preferred_skills": missing_pref,
        "eligibility_warnings": warnings,
        "explanation": explanation,
        "disclaimer": "JobPilot internal matching estimate — not an employer ATS score.",
    }
