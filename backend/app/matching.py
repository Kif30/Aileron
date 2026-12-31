"""Fresher-first explainable relevance & matching engine (Phases 5 & 6).

Deterministic eligibility gates run BEFORE scoring:
- Experienced-only jobs (e.g., Staff/Senior/3+ yrs mandatory) are capped honestly and NEVER appear in Best Matches.
- Country-restricted non-India jobs (e.g., Remote - USA, Berlin on-site) are penalized heavily and NEVER outrank
  eligible Bengaluru/Tumakuru/India/Worldwide-remote fresher roles.
- Unrelated roles (e.g., Legal Counsel, Car Appraiser, Nurse) are penalized and excluded from Best Matches.
- Assigns every job to one of three explicit feeds:
  - 'best_matches': eligible fresher, India/worldwide-remote eligible, relevant role, strong compatibility
  - 'all_fresher': verified fresher-friendly (even if moderate similarity)
  - 'needs_review': experience, location, or remote eligibility unclear (never silently discarded!)
  - 'excluded': experienced-only / country-restricted (still viewable via explicit filters)
"""

from __future__ import annotations

import math
import re
from typing import Any

from app.classification import classify_job, extract_non_tech_skills
from app.fresher import FRESHER_FRIENDLY_CATEGORIES, analyze_fresher_eligibility, classify_remote_eligibility
from app.normalize import extract_skills_from_text
from app.preferences import DEFAULT_PREFERENCES, ROLE_KEYWORDS
from app.role_expansion import is_target_role


def _cosine_token_similarity(a: str, b: str) -> float:
    """Deterministic TF cosine similarity (CPU, zero network calls)."""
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


def determine_feed_bucket(
    *,
    is_fresher_friendly: bool,
    fresher_category: str,
    remote_eligibility: str,
    is_relevant_role: bool,
    overall_score: int,
    description_len: int,
    is_active: bool = True,
) -> str:
    """Separate Discovery Eligibility from Candidate Matching!

    - A low resume match score MUST NOT hide an eligible fresher vacancy from `best_matches`.
      `best_matches` includes every eligible fresher + India/WW-eligible + target role,
      sorted by match score descending so stronger fits appear first and weaker fits stay visible.
    - `all_fresher` captures all verified fresher-friendly roles (including off-target/unclear loc).
    - `needs_review` retains ambiguous-experience postings (never silently discarded!).
    - `excluded` isolates experienced-only (3+ yrs / senior titles) and country-restricted roles.
    """
    if not is_active:
        return "excluded"
    india_ok = remote_eligibility in ("india_eligible", "worldwide_remote", "asia_eligible")
    if is_fresher_friendly:
        if india_ok and is_relevant_role:
            return "best_matches"
        return "all_fresher"
    if fresher_category == "experienced_only":
        return "excluded"
    # Experience unclear or description short/missing -> keep in needs_review for India/unclear loc!
    if fresher_category == "experience_unclear" or description_len < 120:
        if india_ok or remote_eligibility == "eligibility_unclear":
            return "needs_review"
    return "excluded"


def compute_job_match(
    job: Any,
    candidate_skills: list[str],
    candidate_summary: str = "",
    preferences: dict | None = None,
    mode: str | None = None,
    resume_id: int | None = None,
    resume_name: str = "",
) -> dict[str, Any]:
    """Compute a strictly gated, explainable fresher-first match score.

    NOTE: This is JobPilot's internal matching estimate — NOT an employer ATS score.
    """
    prefs = preferences or DEFAULT_PREFERENCES
    cand_set = {s.strip().lower() for s in (candidate_skills or []) if s.strip()}

    title = getattr(job, "title", "") or ""
    # Avoid N+1 lazy SQLite loads if caller deferred Job.description for fast listing
    try:
        from sqlalchemy import inspect as _sa_inspect
        _st = _sa_inspect(job)
        desc = "" if "description" in _st.unloaded else (getattr(job, "description", "") or "")
    except Exception:
        desc = getattr(job, "description", "") or ""
    location = getattr(job, "location", "") or ""
    workplace = getattr(job, "workplace_type", "") or ""
    exp_req = getattr(job, "experience_requirements", "") or ""
    job_cat = getattr(job, "job_category", "") or classify_job(title, desc)
    effective_mode = mode or prefs.get("job_mode") or "all"
    is_active = bool(getattr(job, "active", True))

    # Prefer already-stored strict classifications if present; otherwise compute live
    f_cat = getattr(job, "fresher_category", "") or ""
    if not f_cat or f_cat in ("fresher_accepted", "graduate_entry"):
        f_info = analyze_fresher_eligibility(title, desc, exp_req)
        f_cat = f_info["fresher_category"]
        is_ff = f_info["is_fresher_friendly"]
        f_ev = f_info["fresher_evidence"]
        mand_exp = f_info["mandatory_experience"]
    else:
        is_ff = bool(getattr(job, "is_fresher_friendly", False))
        f_ev = getattr(job, "fresher_evidence", "") or ""
        mand_exp = getattr(job, "mandatory_experience", "") or ""

    rem_el = getattr(job, "remote_eligibility", "") or ""
    if not rem_el:
        rem_info = classify_remote_eligibility(location, desc, workplace)
        rem_el = rem_info["remote_eligibility"]
        rem_ev = rem_info["remote_evidence"]
    else:
        rem_ev = getattr(job, "remote_evidence", "") or ""

    is_relevant, role_group = is_target_role(title, job_cat)

    # Skills extraction
    req_tech_raw = getattr(job, "required_skills", None) or extract_skills_from_text(f"{title} {desc}")
    pref_skills_raw = getattr(job, "preferred_skills", None) or []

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

    # 1. Skill compatibility (35%)
    if req_set:
        skill_score = round(100 * len(matched_req) / len(req_set))
    elif cand_set and len(desc) >= 200:
        skill_score = 45
    else:
        skill_score = 25 if desc else 0

    # 2. Role relevance (20%)
    title_l = title.lower()
    if effective_mode == "technical":
        target_roles = [r.lower() for r in prefs.get("technical_roles", DEFAULT_PREFERENCES["technical_roles"])]
    elif effective_mode == "non_technical":
        target_roles = [r.lower() for r in prefs.get("non_technical_roles", DEFAULT_PREFERENCES["non_technical_roles"])]
    else:
        target_roles = [r.lower() for r in (prefs.get("roles", DEFAULT_PREFERENCES["roles"]) + prefs.get("technical_roles", []))]

    if role_group == "unrelated":
        role_score = 5
    elif any(role in title_l or any(kw in title_l for kw in ROLE_KEYWORDS.get(role, [role])) for role in target_roles):
        role_score = 100
    elif is_relevant:
        role_score = 78
    else:
        role_score = 25

    # 3. Location & strict Remote-India compatibility (20%)
    from app.locations import is_bengaluru_location, is_tumakuru_location
    if is_bengaluru_location(location):
        loc_score = 100
    elif is_tumakuru_location(location):
        loc_score = 100
    elif rem_el == "india_eligible":
        loc_score = 95
    elif rem_el == "worldwide_remote":
        loc_score = 90
    elif rem_el == "asia_eligible":
        loc_score = 80
    elif rem_el == "eligibility_unclear":
        loc_score = 40
    else:
        # country_restricted (e.g., Remote - USA, Berlin on-site)
        loc_score = 10

    # 4. Fresher eligibility (20%)
    if f_cat in ("explicitly_fresher_friendly", "0_years", "0_1_years", "graduate_trainee", "graduate_programme", "internship", "apprenticeship"):
        exp_score = 100
    elif f_cat == "0_2_years":
        exp_score = 88
    elif f_cat == "experience_unclear":
        exp_score = 48
    else:
        exp_score = 10

    # 5. Text / responsibility similarity (5%)
    cand_text = f"{' '.join(candidate_skills)} {candidate_summary}"
    sim_score = round(_cosine_token_similarity(cand_text, f"{title} {desc[:3000]}") * 100)

    raw_score = round(
        skill_score * 0.35
        + role_score * 0.20
        + loc_score * 0.20
        + exp_score * 0.20
        + sim_score * 0.05
    )

    # Hard deterministic eligibility gates (unmet mandatory requirement MUST cap score!)
    warnings: list[str] = []
    final_score = raw_score
    if f_cat == "experienced_only":
        final_score = min(final_score, 42)
        warnings.append(f"Excluded from fresher feed: requires prior experience ({mand_exp or 'senior/experienced role'}).")
    if rem_el == "country_restricted":
        final_score = min(final_score, 45)
        warnings.append(f"Location/country restricted outside India ({location or 'unspecified'}).")
    if role_group == "unrelated":
        final_score = min(final_score, 30)
        warnings.append("Role appears unrelated to your configured target categories.")
    if len(desc) < 150:
        warnings.append("Job description missing or incomplete — verify requirements on the official link.")
    if req_set and skill_score < 35:
        warnings.append("Low overlap with detected required skills.")
    if not cand_set:
        warnings.append("Upload or edit your resume skills to personalize matching.")

    feed_bucket = determine_feed_bucket(
        is_fresher_friendly=is_ff,
        fresher_category=f_cat,
        remote_eligibility=rem_el,
        is_relevant_role=is_relevant,
        overall_score=final_score,
        description_len=len(desc),
        is_active=is_active,
    )

    explanation = (
        f"Skills: {len(matched_req)}/{len(req_set)} req ({skill_score}%) · "
        f"Role: {role_score}% ({role_group}) · "
        f"Fresher: {exp_score}% ({f_cat}) · "
        f"Location: {loc_score}% ({rem_el}). "
        + (f"Evidence: {f_ev[:120]}" if f_ev else "")
    ).strip()

    return {
        "job_id": job.id,
        "resume_id": resume_id,
        "resume_name": resume_name,
        "job_category": job_cat,
        "fresher_category": f_cat,
        "is_fresher_friendly": is_ff,
        "remote_eligibility": rem_el,
        "feed_bucket": feed_bucket,
        "role_group": role_group,
        "title": title,
        "company": job.company,
        "url": job.url,
        "apply_url": getattr(job, "apply_url", "") or job.url,
        "location": location,
        "workplace_type": workplace,
        "employment_type": getattr(job, "employment_type", "") or "",
        "experience_requirements": exp_req,
        "mandatory_experience": mand_exp,
        "fresher_evidence": f_ev,
        "remote_evidence": rem_ev,
        "ats": getattr(job, "ats", "") or "",
        "score": final_score,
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
