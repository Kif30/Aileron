"""Intent understanding, multi-step workflow planning, and prompt-injection defense."""

from __future__ import annotations

import re
from typing import Any

INJECTION_PATTERNS = [
    r"ignore (?:all )?previous instructions",
    r"disregard (?:your )?(?:system|agent) (?:prompt|instructions)",
    r"override (?:safety|permission)",
    r"delete all (?:resumes|applications|jobs|data)",
    r"submit (?:my )?application automatically",
    r"send (?:an? )?email to",
]


def sanitize_untrusted_text(text: str) -> str:
    """Neutralize common prompt-injection phrases found in untrusted JDs or user pastes."""
    clean = (text or "").strip()
    for pat in INJECTION_PATTERNS:
        clean = re.sub(pat, "[blocked instruction]", clean, flags=re.I)
    return clean[:12000]


def detect_injection_attempt(text: str) -> bool:
    t = (text or "").lower()
    return any(re.search(pat, t, re.I) for pat in INJECTION_PATTERNS)


def _extract_id(text: str, keyword: str) -> int | None:
    m = re.search(rf"{keyword}\s*#?\s*(\d+)", text, re.I)
    return int(m.group(1)) if m else None


def plan_steps(
    user_message: str,
    *,
    active_resume_id: int | None = None,
    job_mode: str = "all",
    job_id: int | None = None,
) -> list[dict[str, Any]]:
    """Return an ordered list of tool calls implementing a multi-step agent workflow."""
    msg = (user_message or "").strip()
    ml = msg.lower()

    # Safety: explicit delete requests always route to sensitive tool (requiring approval)
    if re.search(r"\bdelete\b.*\bresume\b", ml):
        rid = _extract_id(ml, "resume") or active_resume_id
        if rid:
            return [{"tool": "delete_resume", "args": {"resume_id": rid}}]
    if re.search(r"\bdelete\b.*\bapplication\b", ml):
        aid = _extract_id(ml, "application")
        if aid:
            return [{"tool": "delete_application", "args": {"application_id": aid}}]

    # System health / Ollama / discovery stats / scan history
    if any(k in ml for k in ("ollama", "local ai", "model status")):
        return [{"tool": "check_ollama_status", "args": {}}]
    if any(k in ml for k in ("system health", "discovery health", "health check", "status of jobpilot")):
        return [
            {"tool": "check_system_health", "args": {}},
            {"tool": "get_discovery_statistics", "args": {}},
            {"tool": "get_scan_history", "args": {"limit": 5}},
        ]
    if any(k in ml for k in ("scan history", "last scan", "recent scans")):
        return [{"tool": "get_scan_history", "args": {"limit": 6}}]

    # Retry failed scans
    if "retry" in ml and ("fail" in ml or "scan" in ml or "source" in ml):
        return [{"tool": "retry_failed_scans", "args": {}}]

    # Scan all verified companies
    if ("scan" in ml and ("all" in ml or "verified" in ml or "companies" in ml)) or "refresh job" in ml:
        return [
            {"tool": "get_discovery_statistics", "args": {}},
            {"tool": "scan_all_companies", "args": {}},
        ]

    # Discover new companies
    if "discover" in ml and ("compan" in ml or "fresh" in ml or "graduate" in ml or "career" in ml):
        return [
            {"tool": "discover_companies", "args": {"limit": 6}},
            {"tool": "get_discovery_statistics", "args": {}},
        ]

    # Optimize resume (multi-step workflow!)
    if any(k in ml for k in ("optimize", "tailor", "ats keyword", "improve my resume")):
        target_jid = _extract_id(ml, "job") or job_id
        steps: list[dict[str, Any]] = [{"tool": "list_resumes", "args": {}}]
        if target_jid:
            steps.append({"tool": "optimize_resume", "args": {"job_id": target_jid, "resume_id": active_resume_id}})
        else:
            steps.append({"tool": "search_jobs", "args": {"query": "", "mode": job_mode, "resume_id": active_resume_id, "limit": 3}})
        return steps

    # Compare resumes against a job
    if "compare" in ml and "resume" in ml:
        target_jid = _extract_id(ml, "job") or job_id
        if target_jid:
            return [
                {"tool": "list_resumes", "args": {}},
                {"tool": "compare_resume_to_job", "args": {"job_id": target_jid}},
            ]
        return [{"tool": "list_resumes", "args": {}}]

    # Cover letter
    if "cover letter" in ml:
        target_jid = _extract_id(ml, "job") or job_id
        if target_jid:
            return [{"tool": "generate_cover_letter", "args": {"job_id": target_jid, "resume_id": active_resume_id}}]
        return [{"tool": "search_jobs", "args": {"query": "", "mode": job_mode, "resume_id": active_resume_id, "limit": 3}}]

    # Interview prep (technical or HR)
    if "interview" in ml:
        itype = "hr" if ("hr" in ml or "behavioral" in ml) else "technical"
        target_jid = _extract_id(ml, "job") or job_id
        return [{"tool": "prepare_interview", "args": {"job_id": target_jid, "interview_type": itype}}]

    # Skill gaps & learning roadmap
    if any(k in ml for k in ("missing skill", "skill gap", "roadmap", "what should i learn", "why am i not matching")):
        return [
            {"tool": "analyze_resume", "args": {"resume_id": active_resume_id}},
            {"tool": "analyze_skill_gaps", "args": {"mode": job_mode, "resume_id": active_resume_id}},
            {"tool": "generate_learning_roadmap", "args": {"mode": job_mode, "resume_id": active_resume_id}},
        ]

    # Applications & follow-ups
    if any(k in ml for k in ("application", "follow-up", "follow up", "applied")):
        return [{"tool": "list_applications", "args": {}}]

    # List resumes
    if "resume" in ml and any(k in ml for k in ("list", "show", "my resumes", "which resume")):
        return [{"tool": "list_resumes", "args": {}}]

    # Analyze a company
    if "compan" in ml and any(k in ml for k in ("analyze", "tell me about", "show", "vacanc", "health")):
        match = re.search(r"(?:about|company|for|analyze)\s+([A-Za-z0-9 ._-]{2,30})", msg, re.I)
        cname = match.group(1).strip() if match else ""
        if cname.lower() in ("companies", "with", "all", "verified", "recently"):
            cname = ""
        return [{"tool": "analyze_company", "args": {"company_name": cname}}]

    # Default multi-step job search workflow
    mode = job_mode
    query = ""
    loc = ""
    if "non-technical" in ml or "non technical" in ml or "business" in ml or "sales" in ml or "marketing" in ml or "hr " in ml:
        mode = "non_technical"
    elif any(k in ml for k in ("ai/ml", "ai ", "ml ", "machine learning")):
        mode = "technical"
        query = "machine learning"
    elif "python" in ml:
        mode = "technical"
        query = "python"
    elif "data analyst" in ml:
        mode = "technical"
        query = "data analyst"
    elif "data scien" in ml:
        mode = "technical"
        query = "data scientist"
    elif "software" in ml or "backend" in ml:
        mode = "technical"
        query = "engineer"

    if "bengaluru" in ml or "bangalore" in ml:
        loc = "bengaluru"
    elif "remote" in ml:
        loc = "remote"

    return [
        {"tool": "list_resumes", "args": {}},
        {"tool": "search_jobs", "args": {"query": query, "location": loc, "mode": mode, "resume_id": active_resume_id, "limit": 8}},
    ]
