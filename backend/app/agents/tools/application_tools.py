"""Application CRM & follow-up reminder tools for the JobPilot AI Agent."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select

from app.agents.tool_registry import registry
from app.db import Application, FollowupReminder, Job, Session, utcnow


def list_applications(status: str = "") -> dict[str, Any]:
    with Session() as db:
        q = select(Application).order_by(Application.updated.desc())
        if status:
            q = q.where(Application.status == status)
        rows = db.scalars(q).all()
        items = []
        needs_followup = []
        now = datetime.now(timezone.utc)
        for a in rows:
            j = db.get(Job, a.job_id)
            upd = a.updated.replace(tzinfo=timezone.utc) if a.updated and a.updated.tzinfo is None else a.updated
            days_old = (now - upd).days if upd else 0
            rec = {
                "id": a.id,
                "job_id": a.job_id,
                "title": j.title if j else "",
                "company": j.company if j else "",
                "status": a.status,
                "resume_name": a.resume_name or "",
                "days_since_update": days_old,
                "notes": a.notes,
            }
            items.append(rec)
            if a.status in ("applied", "assessment", "interview_completed") and days_old >= 5:
                needs_followup.append(rec)
        return {"total": len(items), "needs_followup": needs_followup, "applications": items}


def get_application_details(application_id: int) -> dict[str, Any]:
    with Session() as db:
        a = db.get(Application, int(application_id))
        if not a:
            return {"error": f"Application #{application_id} not found"}
        j = db.get(Job, a.job_id)
        reminders = db.scalars(select(FollowupReminder).where(FollowupReminder.application_id == a.id)).all()
        return {
            "id": a.id,
            "job": j.title if j else "",
            "company": j.company if j else "",
            "url": j.url if j else "",
            "status": a.status,
            "resume_name": a.resume_name,
            "resume_version_id": a.resume_version_id,
            "notes": a.notes,
            "reminders": [{"id": r.id, "due_date": r.due_date, "note": r.note, "completed": r.completed} for r in reminders],
        }


def update_application_status(application_id: int, status: str, notes: str = "") -> dict[str, Any]:
    allowed = {"saved", "ready_to_apply", "applied", "assessment", "interview_scheduled", "interview_completed", "offer", "rejected", "withdrawn"}
    if status not in allowed:
        return {"error": f"Invalid status '{status}'. Allowed: {sorted(allowed)}"}
    with Session() as db:
        a = db.get(Application, int(application_id))
        if not a:
            return {"error": f"Application #{application_id} not found"}
        a.status = status
        if notes:
            a.notes = notes
        a.updated = utcnow()
        db.commit()
        return {"id": a.id, "status": a.status, "updated": True}


def create_followup_reminder(application_id: int, note: str = "Follow up on application", days_from_now: int = 5) -> dict[str, Any]:
    with Session() as db:
        a = db.get(Application, int(application_id))
        if not a:
            return {"error": f"Application #{application_id} not found"}
        due = (datetime.now(timezone.utc) + timedelta(days=int(days_from_now or 5))).date().isoformat()
        rem = FollowupReminder(application_id=a.id, job_id=a.job_id, due_date=due, note=note)
        db.add(rem)
        db.commit()
        db.refresh(rem)
        return {"reminder_id": rem.id, "application_id": a.id, "due_date": due, "note": note}


def delete_application(application_id: int) -> dict[str, Any]:
    with Session() as db:
        a = db.get(Application, int(application_id))
        if not a:
            return {"error": f"Application #{application_id} not found"}
        db.delete(a)
        db.commit()
        return {"deleted": True, "id": application_id}


def register_application_tools() -> None:
    registry.register("list_applications", "List tracked applications and identify any needing follow-up.", "applications", list_applications, optional_args=["status"])
    registry.register("get_application_details", "Retrieve full details and reminders for a tracked application.", "applications", get_application_details, required_args=["application_id"])
    registry.register("update_application_status", "Update the status or notes of a tracked application.", "applications", update_application_status, required_args=["application_id", "status"], optional_args=["notes"])
    registry.register("create_followup_reminder", "Create a follow-up reminder for an application.", "applications", create_followup_reminder, required_args=["application_id"], optional_args=["note", "days_from_now"])
    registry.register("delete_application", "Delete a tracked application (SENSITIVE — requires explicit approval).", "applications", delete_application, required_args=["application_id"])
