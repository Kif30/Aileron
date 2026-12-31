"""FastAPI endpoints for Email/Password, Google, GitHub, Microsoft OAuth, Password Resets & Onboarding."""

from __future__ import annotations

import secrets

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from sqlalchemy import select

from app.auth import (
    SESSION_COOKIE,
    STATE_COOKIE,
    _hash_token,
    auth_log,
    authenticate_email_user,
    build_github_login_url,
    build_google_login_url,
    build_microsoft_login_url,
    consume_password_reset_token,
    create_oauth_user_session,
    create_password_reset_token,
    enforce_rate_limit,
    exchange_code_for_userinfo,
    exchange_github_code,
    exchange_microsoft_code,
    frontend_url,
    get_optional_user,
    is_oauth_configured,
    is_smtp_configured,
    oauth_config,
    providers_status,
    register_email_user,
    renew_session,
    require_user,
    serialize_user,
    set_session_cookie,
)
from app.db import AgentConversation, Application, Resume, Session, User, UserSession

router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegisterInput(BaseModel):
    name: str
    email: str
    password: str
    confirm_password: str | None = None
    remember_me: bool = True
    terms_accepted: bool = True


class LoginInput(BaseModel):
    email: str
    password: str
    remember_me: bool = True


class ForgotPasswordInput(BaseModel):
    email: str


class ResetPasswordInput(BaseModel):
    token: str
    new_password: str
    confirm_password: str | None = None


def _set_state_cookie(request: Request, resp: RedirectResponse, combined_state: str) -> None:
    """Store up to 5 recent per-browser CSRF states so multi-tab/double-clicks do not break OAuth."""
    existing = [s for s in request.cookies.get(STATE_COOKIE, "").split("|") if s]
    values = ([combined_state] + [s for s in existing if s != combined_state])[:5]
    resp.set_cookie(
        key=STATE_COOKIE,
        value="|".join(values),
        httponly=True,
        secure=frontend_url().startswith("https://"),
        samesite="lax",
        max_age=600,
        path="/",
    )


def _validate_oauth_state(request: Request, provider: str, state: str) -> bool:
    saved_values = [s for s in request.cookies.get(STATE_COOKIE, "").split("|") if s]
    expected = f"{provider}:{state}" if state else ""
    if not saved_values or not expected:
        return False
    return any(secrets.compare_digest(saved, expected) for saved in saved_values)


@router.get("/status")
def auth_status(request: Request):
    cfg = oauth_config()
    user = get_optional_user(request)
    return {
        "configured": is_oauth_configured(),
        "email_auth_enabled": True,
        "smtp_configured": is_smtp_configured(),
        "providers": providers_status(),
        "redirect_uri": cfg["redirect_uri"],
        "authenticated": user is not None,
        "user": serialize_user(user) if user else None,
        "setup_instructions": (
            "Create OAuth apps for Google, GitHub, and/or Microsoft, add the listed Redirect URIs, "
            "and set their client IDs/secrets in .env before restarting FastAPI."
        ),
    }


@router.post("/register")
def register(payload: RegisterInput, request: Request, response: Response):
    enforce_rate_limit(request, "register", max_attempts=10, window_seconds=60)
    if payload.confirm_password is not None and payload.password != payload.confirm_password:
        raise HTTPException(422, "Passwords do not match.")
    with Session() as db:
        user, raw_token, expires_at = register_email_user(
            db,
            name=payload.name,
            email=payload.email,
            password=payload.password,
            remember_me=payload.remember_me,
            terms_accepted=payload.terms_accepted,
        )
    set_session_cookie(response, raw_token, expires_at, remember_me=payload.remember_me)
    return {"authenticated": True, "is_new_user": True, "user": serialize_user(user)}


@router.post("/login")
def login(payload: LoginInput, request: Request, response: Response):
    enforce_rate_limit(request, "login", max_attempts=15, window_seconds=60)
    with Session() as db:
        user, raw_token, expires_at = authenticate_email_user(
            db,
            email=payload.email,
            password=payload.password,
            remember_me=payload.remember_me,
        )
    set_session_cookie(response, raw_token, expires_at, remember_me=payload.remember_me)
    return {"authenticated": True, "user": serialize_user(user)}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordInput, request: Request):
    enforce_rate_limit(request, "forgot-password", max_attempts=6, window_seconds=60)
    with Session() as db:
        sent, _, message = create_password_reset_token(db, payload.email)
    return {"supported": sent, "message": message}


@router.post("/reset-password")
def reset_password(payload: ResetPasswordInput, request: Request):
    enforce_rate_limit(request, "reset-password", max_attempts=10, window_seconds=60)
    if payload.confirm_password is not None and payload.new_password != payload.confirm_password:
        raise HTTPException(422, "Passwords do not match.")
    with Session() as db:
        consume_password_reset_token(db, token=payload.token, new_password=payload.new_password)
    return {"reset": True, "message": "Password updated. Please log in with your new password."}


# ---------------------------------------------------------------------------
# Google OAuth 2.0 / OIDC
# ---------------------------------------------------------------------------

@router.get("/google/login")
def google_login(request: Request):
    cfg = oauth_config()
    auth_log.info("Google OAuth initiated redirect_uri=%s configured=%s", cfg["redirect_uri"], is_oauth_configured())
    auth_url, combined_state = build_google_login_url()
    resp = RedirectResponse(url=auth_url, status_code=302)
    _set_state_cookie(request, resp, combined_state)
    return resp


@router.get("/google/callback")
async def google_callback(request: Request, code: str = "", state: str = "", error: str = ""):
    fe = frontend_url()
    auth_log.info("Google OAuth callback received has_code=%s has_state=%s error=%s", bool(code), bool(state), error or "none")
    if error:
        return RedirectResponse(url=f"{fe}/login?auth_error=google_{error}", status_code=302)
    if not _validate_oauth_state(request, "google", state):
        auth_log.warning("Google OAuth callback state validation failed")
        return RedirectResponse(url=f"{fe}/login?auth_error=invalid_state", status_code=302)
    if not code:
        return RedirectResponse(url=f"{fe}/login?auth_error=missing_code", status_code=302)
    try:
        profile = await exchange_code_for_userinfo(code)
    except HTTPException as exc:
        auth_log.warning("Google OAuth verification rejected status=%s detail=%s", exc.status_code, exc.detail)
        return RedirectResponse(url=f"{fe}/login?auth_error=google_email_unverified", status_code=302)
    except Exception as exc:
        auth_log.error("Google OAuth token exchange error type=%s msg=%s", type(exc).__name__, str(exc)[:180])
        return RedirectResponse(url=f"{fe}/login?auth_error=google_token_exchange_failed", status_code=302)

    with Session() as db:
        _, raw_token, expires_at, is_new = create_oauth_user_session(db, "google", profile)
    resp = RedirectResponse(url=f"{fe}/?{'onboarding=1' if is_new else 'auth=success'}", status_code=302)
    resp.delete_cookie(STATE_COOKIE, path="/")
    set_session_cookie(resp, raw_token, expires_at, remember_me=True)
    return resp


# ---------------------------------------------------------------------------
# GitHub OAuth 2.0
# ---------------------------------------------------------------------------

@router.get("/github/login")
def github_login(request: Request):
    auth_url, combined_state = build_github_login_url()
    resp = RedirectResponse(url=auth_url, status_code=302)
    _set_state_cookie(request, resp, combined_state)
    return resp


@router.get("/github/callback")
async def github_callback(request: Request, code: str = "", state: str = "", error: str = ""):
    fe = frontend_url()
    if error:
        return RedirectResponse(url=f"{fe}/login?auth_error=github_{error}", status_code=302)
    if not _validate_oauth_state(request, "github", state):
        return RedirectResponse(url=f"{fe}/login?auth_error=invalid_state", status_code=302)
    if not code:
        return RedirectResponse(url=f"{fe}/login?auth_error=missing_code", status_code=302)
    try:
        profile = await exchange_github_code(code)
    except HTTPException:
        return RedirectResponse(url=f"{fe}/login?auth_error=github_email_unverified", status_code=302)
    except Exception:
        return RedirectResponse(url=f"{fe}/login?auth_error=github_token_exchange_failed", status_code=302)

    with Session() as db:
        _, raw_token, expires_at, is_new = create_oauth_user_session(db, "github", profile)
    resp = RedirectResponse(url=f"{fe}/?{'onboarding=1' if is_new else 'auth=success'}", status_code=302)
    resp.delete_cookie(STATE_COOKIE, path="/")
    set_session_cookie(resp, raw_token, expires_at, remember_me=True)
    return resp


# ---------------------------------------------------------------------------
# Microsoft Identity Platform OAuth 2.0 / OIDC
# ---------------------------------------------------------------------------

@router.get("/microsoft/login")
def microsoft_login(request: Request):
    auth_url, combined_state = build_microsoft_login_url()
    resp = RedirectResponse(url=auth_url, status_code=302)
    _set_state_cookie(request, resp, combined_state)
    return resp


@router.get("/microsoft/callback")
async def microsoft_callback(request: Request, code: str = "", state: str = "", error: str = ""):
    fe = frontend_url()
    if error:
        return RedirectResponse(url=f"{fe}/login?auth_error=microsoft_{error}", status_code=302)
    if not _validate_oauth_state(request, "microsoft", state):
        return RedirectResponse(url=f"{fe}/login?auth_error=invalid_state", status_code=302)
    if not code:
        return RedirectResponse(url=f"{fe}/login?auth_error=missing_code", status_code=302)
    try:
        profile = await exchange_microsoft_code(code)
    except HTTPException:
        return RedirectResponse(url=f"{fe}/login?auth_error=microsoft_email_unverified", status_code=302)
    except Exception:
        return RedirectResponse(url=f"{fe}/login?auth_error=microsoft_token_exchange_failed", status_code=302)

    with Session() as db:
        _, raw_token, expires_at, is_new = create_oauth_user_session(db, "microsoft", profile)
    resp = RedirectResponse(url=f"{fe}/?{'onboarding=1' if is_new else 'auth=success'}", status_code=302)
    resp.delete_cookie(STATE_COOKIE, path="/")
    set_session_cookie(resp, raw_token, expires_at, remember_me=True)
    return resp


# ---------------------------------------------------------------------------
# Session, Onboarding & Local Data Linking
# ---------------------------------------------------------------------------

@router.get("/me")
def get_me(request: Request):
    user = require_user(request)
    return serialize_user(user)


@router.post("/refresh")
def refresh_session(request: Request, response: Response):
    user, expires_at = renew_session(request, response)
    return {"authenticated": True, "expires_at": expires_at.isoformat(), "user": serialize_user(user)}


@router.post("/onboarding/complete")
def complete_onboarding(request: Request):
    user = require_user(request)
    with Session() as db:
        u = db.get(User, user.id)
        if u:
            u.onboarding_completed = True
            db.commit()
    return {"onboarding_completed": True}


@router.post("/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get(SESSION_COOKIE)
    uid = None
    if token:
        with Session() as db:
            sess = db.scalar(select(UserSession).where(UserSession.token_hash == _hash_token(token)))
            if sess:
                uid = sess.user_id
                db.delete(sess)
                db.commit()
    auth_log.info("Logout completed had_cookie=%s user_id=%s", bool(token), uid)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"logged_out": True}


@router.post("/claim-local")
def claim_local_data(request: Request):
    """Safely associate existing unowned local records (user_id IS NULL) to the signed-in user."""
    user = require_user(request)
    claimed = {"resumes": 0, "applications": 0, "conversations": 0}
    with Session() as db:
        for model, key in (
            (Resume, "resumes"),
            (Application, "applications"),
            (AgentConversation, "conversations"),
        ):
            rows = db.scalars(select(model).where(model.user_id.is_(None))).all()
            for r in rows:
                r.user_id = user.id
                claimed[key] += 1
        db.commit()
    return {"claimed": claimed, "user_email": user.email}
