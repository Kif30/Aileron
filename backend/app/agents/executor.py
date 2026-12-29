"""Validated tool executor with permission gating and persistent execution logging."""

from __future__ import annotations

import json
import time
from typing import Any

from app.agents.permissions import get_permission_level, requires_approval
from app.agents.tool_registry import registry
from app.agents.tools.application_tools import register_application_tools
from app.agents.tools.career_tools import register_career_tools
from app.agents.tools.job_tools import register_job_tools
from app.agents.tools.resume_tools import register_resume_tools
from app.agents.tools.system_tools import register_system_tools
from app.core.logging import get_logger
from app.db import AgentToolExecution, Session

log = get_logger("jobpilot.agent.executor")

_REGISTERED = False


def ensure_tools_registered() -> None:
    global _REGISTERED
    if _REGISTERED:
        return
    register_job_tools()
    register_resume_tools()
    register_application_tools()
    register_career_tools()
    register_system_tools()
    _REGISTERED = True


async def execute_tool(
    tool_name: str,
    args: dict[str, Any],
    *,
    conversation_id: int | None = None,
    approved: bool = False,
) -> dict[str, Any]:
    """Validate, permission-check, execute, and log a single agent tool call."""
    ensure_tools_registered()
    tool = registry.get(tool_name)
    if not tool:
        return {"tool": tool_name, "status": "error", "error": f"Unknown tool: {tool_name}"}

    valid, err = registry.validate_args(tool_name, args)
    if not valid:
        _log_execution(conversation_id, tool_name, tool.permission.value, args, err, "validation_error", 0)
        return {"tool": tool_name, "status": "error", "error": err}

    if requires_approval(tool_name, approved=approved):
        _log_execution(
            conversation_id,
            tool_name,
            tool.permission.value,
            args,
            f"Paused awaiting user approval ({tool.permission.value}).",
            "awaiting_approval",
            0,
        )
        return {
            "tool": tool_name,
            "permission": tool.permission.value,
            "status": "awaiting_approval",
            "args": args,
            "description": tool.description,
        }

    t0 = time.monotonic()
    try:
        if tool.is_async:
            result = await tool.handler(**args)
        else:
            result = tool.handler(**args)
        duration_ms = int((time.monotonic() - t0) * 1000)
        summary = json.dumps(result, default=str)[:800]
        _log_execution(conversation_id, tool_name, tool.permission.value, args, summary, "completed", duration_ms)
        return {
            "tool": tool_name,
            "permission": tool.permission.value,
            "status": "completed",
            "duration_ms": duration_ms,
            "result": result,
        }
    except Exception as exc:
        duration_ms = int((time.monotonic() - t0) * 1000)
        err_msg = str(exc)
        log.exception("agent_tool_failed tool=%s", tool_name)
        _log_execution(conversation_id, tool_name, tool.permission.value, args, err_msg, "failed", duration_ms)
        return {
            "tool": tool_name,
            "permission": get_permission_level(tool_name).value,
            "status": "failed",
            "duration_ms": duration_ms,
            "error": err_msg,
        }


def _log_execution(
    conversation_id: int | None,
    tool_name: str,
    permission_level: str,
    args: dict[str, Any],
    summary: str,
    status: str,
    duration_ms: int,
) -> None:
    try:
        with Session() as db:
            db.add(
                AgentToolExecution(
                    conversation_id=conversation_id,
                    tool_name=tool_name,
                    permission_level=permission_level,
                    arguments=args,
                    result_summary=summary[:2000],
                    status=status,
                    duration_ms=duration_ms,
                )
            )
            db.commit()
    except Exception:
        log.exception("failed_to_persist_tool_execution")
