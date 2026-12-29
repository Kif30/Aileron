"""FastAPI endpoints for the JobPilot AI Agent."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from app.agents.executor import ensure_tools_registered
from app.agents.orchestrator import approve_pending_action, run_agent_turn
from app.agents.tool_registry import registry
from app.db import AgentConversation, AgentMessage, AgentToolExecution, Session

router = APIRouter(prefix="/api/agent", tags=["agent"])


@router.get("/tools")
def list_agent_tools():
    ensure_tools_registered()
    return {"items": registry.list_tools()}


@router.get("/conversations")
def list_conversations():
    with Session() as db:
        rows = db.scalars(select(AgentConversation).order_by(AgentConversation.updated_at.desc()).limit(50)).all()
        return {
            "items": [
                {
                    "id": c.id,
                    "title": c.title,
                    "active_resume_id": c.active_resume_id,
                    "job_mode": c.job_mode,
                    "created_at": c.created_at.isoformat(),
                    "updated_at": c.updated_at.isoformat(),
                }
                for c in rows
            ]
        }


@router.post("/conversations")
def create_conversation(payload: dict[str, Any] | None = None):
    body = payload or {}
    with Session() as db:
        conv = AgentConversation(
            title=str(body.get("title") or "New conversation")[:200],
            active_resume_id=body.get("active_resume_id"),
            job_mode=str(body.get("job_mode") or "all"),
        )
        db.add(conv)
        db.commit()
        db.refresh(conv)
        return {"id": conv.id, "title": conv.title, "job_mode": conv.job_mode}


@router.get("/conversations/{conversation_id}")
def get_conversation(conversation_id: int):
    with Session() as db:
        conv = db.get(AgentConversation, conversation_id)
        if not conv:
            raise HTTPException(404, "Conversation not found")
        msgs = db.scalars(
            select(AgentMessage).where(AgentMessage.conversation_id == conversation_id).order_by(AgentMessage.id.asc())
        ).all()
        return {
            "conversation": {
                "id": conv.id,
                "title": conv.title,
                "active_resume_id": conv.active_resume_id,
                "job_mode": conv.job_mode,
            },
            "messages": [
                {
                    "id": m.id,
                    "role": m.role,
                    "content": m.content,
                    "tool_calls": m.tool_calls or [],
                    "pending_approval": m.pending_approval,
                    "model": m.model,
                    "created_at": m.created_at.isoformat(),
                }
                for m in msgs
            ],
        }


@router.delete("/conversations/{conversation_id}")
def delete_conversation(conversation_id: int):
    with Session() as db:
        conv = db.get(AgentConversation, conversation_id)
        if not conv:
            raise HTTPException(404, "Conversation not found")
        for m in db.scalars(select(AgentMessage).where(AgentMessage.conversation_id == conversation_id)).all():
            db.delete(m)
        db.delete(conv)
        db.commit()
        return {"deleted": True, "id": conversation_id}


@router.post("/chat")
async def agent_chat(payload: dict[str, Any]):
    message = str(payload.get("message") or "").strip()
    if not message:
        raise HTTPException(422, "Message cannot be empty.")
    return await run_agent_turn(
        message,
        conversation_id=payload.get("conversation_id"),
        active_resume_id=payload.get("active_resume_id"),
        job_mode=str(payload.get("job_mode") or "all"),
        job_id=payload.get("job_id"),
    )


@router.post("/approve")
async def agent_approve(payload: dict[str, Any]):
    conv_id = payload.get("conversation_id")
    msg_id = payload.get("message_id")
    approved = bool(payload.get("approved", False))
    if not conv_id or not msg_id:
        raise HTTPException(422, "conversation_id and message_id are required.")
    result = await approve_pending_action(int(conv_id), int(msg_id), approved)
    if "error" in result:
        raise HTTPException(404, result["error"])
    return result


@router.get("/executions")
def list_executions(limit: int = 40):
    with Session() as db:
        rows = db.scalars(select(AgentToolExecution).order_by(AgentToolExecution.id.desc()).limit(max(1, min(limit, 100)))).all()
        return {
            "items": [
                {
                    "id": e.id,
                    "conversation_id": e.conversation_id,
                    "tool_name": e.tool_name,
                    "permission_level": e.permission_level,
                    "status": e.status,
                    "duration_ms": e.duration_ms,
                    "result_summary": e.result_summary[:300],
                    "created_at": e.created_at.isoformat(),
                }
                for e in rows
            ]
        }
