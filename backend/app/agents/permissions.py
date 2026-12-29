"""Strict 3-tier permission & safety controls for AI Agent tools.

Tiers:
- read_only: executes automatically (search jobs, inspect resumes, health checks).
- reversible: executes with confirmation flag (save job, update notes, reminders, drafts).
- sensitive: ALWAYS requires explicit user approval (delete resumes, delete apps, submit apps, email, external actions).
"""

from __future__ import annotations

from enum import Enum


class PermissionLevel(str, Enum):
    READ_ONLY = "read_only"
    REVERSIBLE = "reversible"
    SENSITIVE = "sensitive"


TOOL_PERMISSIONS: dict[str, PermissionLevel] = {
    # Job discovery (read-only)
    "search_jobs": PermissionLevel.READ_ONLY,
    "filter_jobs": PermissionLevel.READ_ONLY,
    # Discovery mutations (reversible)
    "discover_companies": PermissionLevel.REVERSIBLE,
    "verify_company": PermissionLevel.REVERSIBLE,
    "scan_company": PermissionLevel.REVERSIBLE,
    "scan_all_companies": PermissionLevel.REVERSIBLE,
    "retry_failed_scans": PermissionLevel.REVERSIBLE,
    # Resume management
    "list_resumes": PermissionLevel.READ_ONLY,
    "analyze_resume": PermissionLevel.READ_ONLY,
    "compare_resume_to_job": PermissionLevel.READ_ONLY,
    "optimize_resume": PermissionLevel.READ_ONLY,
    "select_resume": PermissionLevel.REVERSIBLE,
    "generate_resume_version": PermissionLevel.REVERSIBLE,
    "delete_resume": PermissionLevel.SENSITIVE,
    # Applications
    "list_applications": PermissionLevel.READ_ONLY,
    "get_application_details": PermissionLevel.READ_ONLY,
    "update_application_status": PermissionLevel.REVERSIBLE,
    "create_followup_reminder": PermissionLevel.REVERSIBLE,
    "delete_application": PermissionLevel.SENSITIVE,
    "submit_application": PermissionLevel.SENSITIVE,
    # Career intelligence
    "analyze_skill_gaps": PermissionLevel.READ_ONLY,
    "generate_learning_roadmap": PermissionLevel.READ_ONLY,
    "prepare_interview": PermissionLevel.READ_ONLY,
    "generate_cover_letter": PermissionLevel.READ_ONLY,
    "analyze_company": PermissionLevel.READ_ONLY,
    # System
    "check_system_health": PermissionLevel.READ_ONLY,
    "check_ollama_status": PermissionLevel.READ_ONLY,
    "get_discovery_statistics": PermissionLevel.READ_ONLY,
    "get_scan_history": PermissionLevel.READ_ONLY,
}


def get_permission_level(tool_name: str) -> PermissionLevel:
    return TOOL_PERMISSIONS.get(tool_name, PermissionLevel.SENSITIVE)


def requires_approval(tool_name: str, approved: bool = False) -> bool:
    """Return True if the tool call must pause and wait for explicit user confirmation."""
    level = get_permission_level(tool_name)
    if level == PermissionLevel.READ_ONLY:
        return False
    if level in (PermissionLevel.REVERSIBLE, PermissionLevel.SENSITIVE):
        return not approved
    return True
