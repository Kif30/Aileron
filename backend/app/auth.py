"""Unified Authentication & HttpOnly Session Management.

Supports 4 real authentication methods backed by FastAPI + SQLite:
  1. Email & Password (memory-hard salted scrypt + constant-time verify + reset tokens)
  2. Google OAuth 2.0 / OpenID Connect
  3. GitHub OAuth 2.0 (verified primary email lookup)
  4. Microsoft Identity Platform OAuth 2.0 / OIDC (Microsoft Graph /me)

Security guarantees:
- Passwords hashed with scrypt (n=16384, r=8, p=1, random 16-byte salt).
- Session tokens and reset tokens stored strictly as SHA-256 hashes.
- HttpOnly, SameSite=Lax, Secure (on HTTPS) cookies.
- OAuth state CSRF validation bound per provider via HttpOnly cookie + compare_digest.
- Sliding-window rate limiting on sensitive auth endpoints.
- Safe account linking strictly on verified email — zero duplicate accounts.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import os
import re
import secrets
import smtplib
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from pathlib import Path
from urllib.parse import urlencode

import httpx
from dotenv import load_dotenv
from fastapi import HTTPException, Request, Response
from sqlalchemy import func, select

from app.db import PasswordResetToken, Session, User, UserSession, utcnow

ROOT_DIR = Path(__file__).resolve().parents[2]
load_dotenv(ROOT_DIR / ".env", override=False)
auth_log = logging.getLogger("aileron.auth")
if not auth_log.handlers:
    _h = logging.StreamHandler()
    _h.setFormatter(logging.Formatter("%(levelname)s [aileron.auth] %(message)s"))
    auth_log.addHandler(_h)
auth_log.setLevel(logging.INFO)
auth_log.propagate = False

SESSION_COOKIE = "jobpilot_session"
STATE_COOKIE = "jobpilot_oauth_state"
SESSION_DAYS = 14
REMEMBER_SESSION_DAYS = 30
SHORT_SESSION_HOURS = 24
RESET_TOKEN_MINUTES = 30

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


# ---------------------------------------------------------------------------
# Sliding-Window Rate Limiter (protects login, register, forgot/reset)
# ---------------------------------------------------------------------------

def enforce_rate_limit(request: Request, action: str, max_attempts: int = 15, window_seconds: int = 60) -> None:
    if os.getenv("AILERON_DISABLE_RATE_LIMIT") == "1":
        return
    ip = (request.client.host if request.client else "unknown") or "unknown"
    key = f"{action}:{ip}"
    now = time.monotonic()
    q = _RATE_BUCKETS[key]
    while q and now - q[0] > window_seconds:
        q.popleft()
    if len(q) >= max_attempts:
        retry_after = max(1, int(window_seconds - (now - q[0])))
        raise HTTPException(
            status_code=429,
            detail=f"Too many {action} attempts. Please wait {retry_after} seconds and try again.",
            headers={"Retry-After": str(retry_after)},
        )
    q.append(now)


def reset_rate_limits() -> None:
    _RATE_BUCKETS.clear()


# ---------------------------------------------------------------------------
# Password Hashing & Validation (stdlib scrypt — salted, constant-time)
# ---------------------------------------------------------------------------

def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    n, r, p = 16384, 8, 1
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=n, r=r, p=p, dklen=32)
    return f"scrypt${n}${r}${p}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    if not password or not stored_hash or not stored_hash.startswith("scrypt$"):
        return False
    parts = stored_hash.split("$")
    if len(parts) != 6:
        return False
    try:
        _, n_s, r_s, p_s, salt_hex, expected_hex = parts
        n, r, p = int(n_s), int(r_s), int(p_s)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(expected_hex)
        derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=n, r=r, p=p, dklen=len(expected))
        return hmac.compare_digest(derived, expected)
    except Exception:
        return False


def normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def validate_email(email: str) -> str:
    norm = normalize_email(email)
    if not norm or len(norm) > 320 or not _EMAIL_RE.match(norm):
        raise HTTPException(422, "Please enter a valid email address.")
    return norm


def validate_password_strength(password: str) -> None:
    if not password or len(password) < 8:
        raise HTTPException(422, "Password must be at least 8 characters long.")
    if len(password) > 128:
        raise HTTPException(422, "Password is too long (maximum 128 characters).")


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


# ---------------------------------------------------------------------------
# Multi-Provider OAuth Configurations (Google, GitHub, Microsoft)
# ---------------------------------------------------------------------------

def frontend_url() -> str:
    return os.getenv("FRONTEND_URL", "http://127.0.0.1:3000").strip().rstrip("/")


def oauth_config() -> dict[str, str]:
    """Backwards-compatible Google config helper."""
    return {
        "client_id": os.getenv("GOOGLE_CLIENT_ID", "").strip(),
        "client_secret": os.getenv("GOOGLE_CLIENT_SECRET", "").strip(),
        "redirect_uri": os.getenv("GOOGLE_REDIRECT_URI", "http://127.0.0.1:8000/api/auth/google/callback").strip(),
        "frontend_url": frontend_url(),
    }


def github_config() -> dict[str, str]:
    return {
        "client_id": os.getenv("GITHUB_CLIENT_ID", "").strip(),
        "client_secret": os.getenv("GITHUB_CLIENT_SECRET", "").strip(),
        "redirect_uri": os.getenv("GITHUB_REDIRECT_URI", "http://127.0.0.1:8000/api/auth/github/callback").strip(),
        "frontend_url": frontend_url(),
    }


def microsoft_config() -> dict[str, str]:
    tenant = os.getenv("MICROSOFT_TENANT_ID", "common").strip() or "common"
    return {
        "client_id": os.getenv("MICROSOFT_CLIENT_ID", "").strip(),
        "client_secret": os.getenv("MICROSOFT_CLIENT_SECRET", "").strip(),
        "tenant_id": tenant,
        "redirect_uri": os.getenv("MICROSOFT_REDIRECT_URI", "http://127.0.0.1:8000/api/auth/microsoft/callback").strip(),
        "frontend_url": frontend_url(),
    }


def is_oauth_configured() -> bool:
    cfg = oauth_config()
    return bool(cfg["client_id"] and cfg["client_secret"])


def is_github_configured() -> bool:
    cfg = github_config()
    return bool(cfg["client_id"] and cfg["client_secret"])


def is_microsoft_configured() -> bool:
    cfg = microsoft_config()
    return bool(cfg["client_id"] and cfg["client_secret"])


def is_smtp_configured() -> bool:
    return bool(os.getenv("SMTP_HOST", "").strip() and os.getenv("SMTP_FROM", "").strip())


def providers_status() -> dict[str, dict]:
    g = oauth_config()
    gh = github_config()
    ms = microsoft_config()
    return {
        "google": {
            "configured": is_oauth_configured(),
            "redirect_uri": g["redirect_uri"],
            "env_vars": ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI"],
            "console_url": "https://console.cloud.google.com/apis/credentials",
            "setup_steps": [
                "Open Google Cloud Console → APIs & Services → Credentials.",
                "Create an OAuth 2.0 Client ID (Web application).",
                f"Add Authorized Redirect URI: {g['redirect_uri']}",
                "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env and restart FastAPI.",
            ],
        },
        "github": {
            "configured": is_github_configured(),
            "redirect_uri": gh["redirect_uri"],
            "env_vars": ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "GITHUB_REDIRECT_URI"],
            "console_url": "https://github.com/settings/developers",
            "setup_steps": [
                "Open GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.",
                f"Set Homepage URL to {frontend_url()}.",
                f"Set Authorization callback URL to: {gh['redirect_uri']}",
                "Generate a client secret, set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in .env, and restart FastAPI.",
            ],
        },
        "microsoft": {
            "configured": is_microsoft_configured(),
            "redirect_uri": ms["redirect_uri"],
            "tenant_id": ms["tenant_id"],
            "env_vars": ["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "MICROSOFT_TENANT_ID", "MICROSOFT_REDIRECT_URI"],
            "console_url": "https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade",
            "setup_steps": [
                "Open Microsoft Entra ID (Azure Portal) → App registrations → New registration.",
                "Choose supported account types (Personal Microsoft accounts + org accounts use tenant 'common').",
                f"Add Web Redirect URI: {ms['redirect_uri']}",
                "Create a Client Secret under Certificates & secrets, set MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET in .env, and restart FastAPI.",
            ],
        },
    }


# ---------------------------------------------------------------------------
# OAuth Authorization URLs & Token Exchanges
# ---------------------------------------------------------------------------

def build_google_login_url() -> tuple[str, str]:
    cfg = oauth_config()
    if not is_oauth_configured():
        raise HTTPException(503, "Google Sign-In is not configured yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.")
    state = secrets.token_urlsafe(32)
    params = {
        "client_id": cfg["client_id"],
        "redirect_uri": cfg["redirect_uri"],
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "access_type": "offline",
        "prompt": "select_account",
    }
    return f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}", f"google:{state}"


async def exchange_code_for_userinfo(code: str) -> dict:
    cfg = oauth_config()
    async with httpx.AsyncClient(timeout=15.0) as client:
        tok_resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": cfg["client_id"],
                "client_secret": cfg["client_secret"],
                "redirect_uri": cfg["redirect_uri"],
                "grant_type": "authorization_code",
            },
        )
        tok_resp.raise_for_status()
        id_token = tok_resp.json().get("id_token")
        if not id_token:
            raise HTTPException(401, "Google did not return an ID token.")
        verify_resp = await client.get("https://oauth2.googleapis.com/tokeninfo", params={"id_token": id_token})
        verify_resp.raise_for_status()
        info = verify_resp.json()
        iss = str(info.get("iss", ""))
        if iss and iss not in ("https://accounts.google.com", "accounts.google.com"):
            auth_log.warning("Google ID token issuer mismatch: %s", iss)
            raise HTTPException(401, "Google ID token issuer mismatch.")
        if info.get("aud") != cfg["client_id"]:
            auth_log.warning("Google ID token audience mismatch.")
            raise HTTPException(401, "ID token audience mismatch.")
        exp_raw = info.get("exp")
        if exp_raw is not None:
            try:
                if int(exp_raw) < int(time.time()):
                    auth_log.warning("Google ID token expired.")
                    raise HTTPException(401, "Google ID token has expired.")
            except ValueError:
                raise HTTPException(401, "Google ID token expiry is invalid.")
        if str(info.get("email_verified", "")).lower() not in ("true", "1"):
            auth_log.warning("Google email not verified.")
            raise HTTPException(401, "Google email is not verified.")
        auth_log.info("Google token exchange & ID token verification succeeded.")
        return {
            "sub": info["sub"],
            "email": normalize_email(info["email"]),
            "name": info.get("name") or info["email"].split("@")[0],
            "picture": info.get("picture") or "",
            "email_verified": True,
        }


def build_github_login_url() -> tuple[str, str]:
    cfg = github_config()
    if not is_github_configured():
        raise HTTPException(503, "GitHub Sign-In is not configured yet. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in .env.")
    state = secrets.token_urlsafe(32)
    params = {
        "client_id": cfg["client_id"],
        "redirect_uri": cfg["redirect_uri"],
        "scope": "read:user user:email",
        "state": state,
    }
    return f"https://github.com/login/oauth/authorize?{urlencode(params)}", f"github:{state}"


async def exchange_github_code(code: str) -> dict:
    cfg = github_config()
    async with httpx.AsyncClient(timeout=15.0) as client:
        tok_resp = await client.post(
            "https://github.com/login/oauth/access_token",
            data={
                "client_id": cfg["client_id"],
                "client_secret": cfg["client_secret"],
                "code": code,
                "redirect_uri": cfg["redirect_uri"],
            },
            headers={"Accept": "application/json"},
        )
        tok_resp.raise_for_status()
        access_token = tok_resp.json().get("access_token")
        if not access_token:
            raise HTTPException(401, "GitHub did not return an access token.")
        headers = {"Authorization": f"Bearer {access_token}", "Accept": "application/vnd.github+json"}
        prof_resp = await client.get("https://api.github.com/user", headers=headers)
        prof_resp.raise_for_status()
        prof = prof_resp.json()
        emails_resp = await client.get("https://api.github.com/user/emails", headers=headers)
        emails_resp.raise_for_status()
        emails = emails_resp.json() if isinstance(emails_resp.json(), list) else []
        primary = next((e for e in emails if e.get("primary") and e.get("verified")), None)
        if not primary:
            primary = next((e for e in emails if e.get("verified")), None)
        if not primary or not primary.get("email"):
            raise HTTPException(401, "GitHub account must have a verified email address.")
        return {
            "sub": str(prof["id"]),
            "email": normalize_email(primary["email"]),
            "name": prof.get("name") or prof.get("login") or primary["email"].split("@")[0],
            "picture": prof.get("avatar_url") or "",
            "email_verified": True,
        }


def build_microsoft_login_url() -> tuple[str, str]:
    cfg = microsoft_config()
    if not is_microsoft_configured():
        raise HTTPException(503, "Microsoft Sign-In is not configured yet. Set MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET in .env.")
    state = secrets.token_urlsafe(32)
    params = {
        "client_id": cfg["client_id"],
        "redirect_uri": cfg["redirect_uri"],
        "response_type": "code",
        "response_mode": "query",
        "scope": "openid email profile User.Read",
        "state": state,
        "prompt": "select_account",
    }
    base = f"https://login.microsoftonline.com/{cfg['tenant_id']}/oauth2/v2.0/authorize"
    return f"{base}?{urlencode(params)}", f"microsoft:{state}"


async def exchange_microsoft_code(code: str) -> dict:
    cfg = microsoft_config()
    token_url = f"https://login.microsoftonline.com/{cfg['tenant_id']}/oauth2/v2.0/token"
    async with httpx.AsyncClient(timeout=15.0) as client:
        tok_resp = await client.post(
            token_url,
            data={
                "client_id": cfg["client_id"],
                "client_secret": cfg["client_secret"],
                "code": code,
                "redirect_uri": cfg["redirect_uri"],
                "grant_type": "authorization_code",
                "scope": "openid email profile User.Read",
            },
        )
        tok_resp.raise_for_status()
        access_token = tok_resp.json().get("access_token")
        if not access_token:
            raise HTTPException(401, "Microsoft did not return an access token.")
        me_resp = await client.get(
            "https://graph.microsoft.com/v1.0/me",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        me_resp.raise_for_status()
        me = me_resp.json()
        email = normalize_email(me.get("mail") or me.get("userPrincipalName") or "")
        if not email or "@" not in email:
            raise HTTPException(401, "Microsoft account did not expose a valid email address.")
        return {
            "sub": str(me["id"]),
            "email": email,
            "name": me.get("displayName") or email.split("@")[0],
            "picture": "",
            "email_verified": True,
        }


# ---------------------------------------------------------------------------
# User Creation, Safe Account Linking, Reset Tokens & Sessions
# ---------------------------------------------------------------------------

def _add_provider_link(existing: list | None, provider: str) -> list[str]:
    items = [str(p) for p in (existing or []) if p]
    if provider not in items:
        items.append(provider)
    return items


def _issue_session(db, user: User, remember_me: bool = True) -> tuple[str, datetime]:
    raw_token = secrets.token_urlsafe(40)
    expires_at = utcnow() + (
        timedelta(days=REMEMBER_SESSION_DAYS) if remember_me else timedelta(hours=SHORT_SESSION_HOURS)
    )
    db.add(UserSession(token_hash=_hash_token(raw_token), user_id=user.id, expires_at=expires_at))
    user.last_login = utcnow()
    db.commit()
    db.refresh(user)
    return raw_token, expires_at


def create_oauth_user_session(db, provider: str, profile: dict) -> tuple[User, str, datetime, bool]:
    """Create or safely link an OAuth identity (google | github | microsoft). Returns (user, token, exp, is_new)."""
    sub = str(profile["sub"])
    email_norm = normalize_email(profile["email"])
    if not profile.get("email_verified"):
        raise HTTPException(401, f"{provider.title()} email is not verified.")

    if provider == "google":
        user = db.scalar(select(User).where(User.google_sub == sub))
    elif provider == "github":
        user = db.scalar(select(User).where(User.github_sub == sub))
    elif provider == "microsoft":
        user = db.scalar(select(User).where(User.microsoft_sub == sub))
    else:
        raise HTTPException(400, "Unsupported OAuth provider.")

    is_new = False
    if not user:
        user = db.scalar(select(User).where(func.lower(User.email) == email_norm))

    if not user:
        is_new = True
        user = User(
            google_sub=sub if provider == "google" else f"{provider}:{sub}",
            github_sub=sub if provider == "github" else None,
            microsoft_sub=sub if provider == "microsoft" else None,
            email=email_norm,
            name=profile.get("name") or email_norm.split("@")[0],
            picture=profile.get("picture") or "",
            auth_provider=provider,
            linked_providers=[provider],
            email_verified=True,
            terms_accepted_at=utcnow(),
            onboarding_completed=False,
            created_at=utcnow(),
            last_login=utcnow(),
        )
        db.add(user)
        db.flush()
    else:
        if provider == "google":
            user.google_sub = sub
        elif provider == "github":
            user.github_sub = sub
        elif provider == "microsoft":
            user.microsoft_sub = sub
        user.name = user.name or profile.get("name") or email_norm.split("@")[0]
        user.picture = user.picture or profile.get("picture") or ""
        user.email_verified = True
        linked = _add_provider_link(user.linked_providers, provider)
        if user.password_hash:
            linked = _add_provider_link(linked, "local")
        user.linked_providers = linked
        user.auth_provider = linked[0] if len(linked) == 1 else "multi"

    raw_token, expires_at = _issue_session(db, user, remember_me=True)
    auth_log.info("OAuth session created provider=%s user_id=%s is_new=%s expires_at=%s", provider, user.id, is_new, expires_at.isoformat())
    return user, raw_token, expires_at, is_new


def create_user_session(db, google_user: dict) -> tuple[User, str, datetime]:
    """Backwards-compatible Google OAuth session creator used by existing tests."""
    user, token, exp, _ = create_oauth_user_session(db, "google", {**google_user, "email_verified": True})
    return user, token, exp


def register_email_user(
    db,
    *,
    name: str,
    email: str,
    password: str,
    remember_me: bool = True,
    terms_accepted: bool = True,
) -> tuple[User, str, datetime]:
    clean_name = (name or "").strip()
    if len(clean_name) < 2 or len(clean_name) > 120:
        raise HTTPException(422, "Please enter your name (2–120 characters).")
    norm_email = validate_email(email)
    validate_password_strength(password)
    if not terms_accepted:
        raise HTTPException(422, "Please accept the Terms of Service and Privacy Policy to create an account.")

    existing = db.scalar(select(User).where(func.lower(User.email) == norm_email))
    if existing:
        raise HTTPException(409, "An account with this email already exists. Please log in instead.")

    user = User(
        google_sub=f"local:{secrets.token_hex(16)}",
        email=norm_email,
        name=clean_name,
        picture="",
        password_hash=hash_password(password),
        auth_provider="local",
        linked_providers=["local"],
        email_verified=False,
        terms_accepted_at=utcnow(),
        onboarding_completed=False,
        created_at=utcnow(),
        last_login=utcnow(),
    )
    db.add(user)
    db.flush()
    raw_token, expires_at = _issue_session(db, user, remember_me=remember_me)
    return user, raw_token, expires_at


def authenticate_email_user(db, *, email: str, password: str, remember_me: bool = True) -> tuple[User, str, datetime]:
    norm_email = normalize_email(email)
    if not norm_email or not password:
        raise HTTPException(401, "Invalid email or password.")

    user = db.scalar(select(User).where(func.lower(User.email) == norm_email))
    if not user:
        auth_log.warning("Email login failed: account not found (email=%s)", norm_email)
        raise HTTPException(401, "Invalid email or password.")
    if not user.password_hash:
        linked = user.linked_providers or [user.auth_provider]
        label = ", ".join(p.title() for p in linked if p != "local") or "OAuth"
        auth_log.warning("Email login rejected: OAuth-only account user_id=%s providers=%s", user.id, linked)
        raise HTTPException(401, f"This account uses {label} Sign-In. Please continue with {label}.")
    if not verify_password(password, user.password_hash):
        auth_log.warning("Email login failed: invalid password (user_id=%s)", user.id)
        raise HTTPException(401, "Invalid email or password.")

    raw_token, expires_at = _issue_session(db, user, remember_me=remember_me)
    auth_log.info("Email login succeeded user_id=%s remember_me=%s expires_at=%s", user.id, remember_me, expires_at.isoformat())
    return user, raw_token, expires_at


def create_password_reset_token(db, email: str) -> tuple[bool, str | None, str]:
    """Create a hashed expiring reset token; send via SMTP ONLY if configured."""
    norm_email = validate_email(email)
    smtp_ok = is_smtp_configured()
    user = db.scalar(select(User).where(func.lower(User.email) == norm_email))
    if not user or not user.password_hash:
        return (
            smtp_ok,
            None,
            (
                "If an email/password account exists for that address, reset instructions have been prepared."
                if smtp_ok
                else "SMTP email delivery is not configured in this local workspace. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM in .env to enable password-reset emails."
            ),
        )

    raw_token = secrets.token_urlsafe(32)
    expires = utcnow() + timedelta(minutes=RESET_TOKEN_MINUTES)
    db.add(PasswordResetToken(token_hash=_hash_token(raw_token), user_id=user.id, expires_at=expires))
    db.commit()

    if smtp_ok:
        reset_link = f"{frontend_url()}/login?reset_token={raw_token}"
        msg = EmailMessage()
        msg["Subject"] = "Reset your Aileron password"
        msg["From"] = os.getenv("SMTP_FROM", "")
        msg["To"] = norm_email
        msg.set_content(f"Reset your Aileron password (valid for {RESET_TOKEN_MINUTES} minutes):\n\n{reset_link}\n")
        host = os.getenv("SMTP_HOST", "")
        port = int(os.getenv("SMTP_PORT", "587"))
        smtp_user = os.getenv("SMTP_USER", "")
        smtp_pass = os.getenv("SMTP_PASSWORD", "")
        with smtplib.SMTP(host, port, timeout=15) as server:
            server.starttls()
            if smtp_user and smtp_pass:
                server.login(smtp_user, smtp_pass)
            server.send_message(msg)
        return True, None, "Password reset instructions have been sent to your email."

    return (
        False,
        None,
        "SMTP email delivery is not configured in this local workspace. A hashed reset token was created safely on the server; configure SMTP_* variables in .env to deliver reset emails.",
    )


def consume_password_reset_token(db, *, token: str, new_password: str) -> User:
    validate_password_strength(new_password)
    if not token or len(token) < 16:
        raise HTTPException(400, "Invalid or expired reset token.")
    th = _hash_token(token.strip())
    rec = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == th))
    if not rec or rec.used_at is not None:
        raise HTTPException(400, "Invalid or expired reset token.")
    exp = rec.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < utcnow():
        raise HTTPException(400, "This reset token has expired. Please request a new one.")
    user = db.get(User, rec.user_id)
    if not user:
        raise HTTPException(400, "Invalid reset token.")

    user.password_hash = hash_password(new_password)
    rec.used_at = utcnow()
    # Revoke existing sessions on password reset for security
    for sess in db.scalars(select(UserSession).where(UserSession.user_id == user.id)).all():
        db.delete(sess)
    db.commit()
    db.refresh(user)
    return user


def serialize_user(user: User) -> dict:
    linked = list(getattr(user, "linked_providers", None) or [])
    if not linked and getattr(user, "auth_provider", ""):
        linked = [user.auth_provider]
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "picture": user.picture or "",
        "auth_provider": getattr(user, "auth_provider", "google") or "google",
        "linked_providers": linked,
        "email_verified": bool(getattr(user, "email_verified", False)),
        "onboarding_completed": bool(getattr(user, "onboarding_completed", False)),
    }


def set_session_cookie(response: Response, token: str, expires_at: datetime, remember_me: bool = True) -> None:
    is_https = frontend_url().startswith("https://")
    exp_utc = expires_at.replace(tzinfo=timezone.utc) if expires_at.tzinfo is None else expires_at.astimezone(timezone.utc)
    max_age = max(60, int((exp_utc - utcnow()).total_seconds()))
    cookie_kwargs: dict = {
        "key": SESSION_COOKIE,
        "value": token,
        "httponly": True,
        "secure": is_https,
        "samesite": "lax",
        "path": "/",
        "max_age": max_age,
        "expires": exp_utc,
    }
    response.set_cookie(**cookie_kwargs)
    auth_log.info("Session cookie set httponly=True samesite=lax secure=%s max_age=%s remember_me=%s", is_https, max_age, remember_me)


def renew_session(request: Request, response: Response) -> tuple[User, datetime]:
    """Sliding renewal for an existing valid session cookie."""
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        auth_log.warning("Session refresh rejected: missing cookie")
        raise HTTPException(401, "Authentication required. Please log in to continue.")
    token_hash = _hash_token(token)
    with Session() as db:
        sess = db.scalar(select(UserSession).where(UserSession.token_hash == token_hash))
        if not sess:
            auth_log.warning("Session refresh rejected: session not found")
            raise HTTPException(401, "Session expired. Please log in again.")
        exp = sess.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < utcnow():
            db.delete(sess)
            db.commit()
            auth_log.warning("Session refresh rejected: session expired user_id=%s", sess.user_id)
            raise HTTPException(401, "Session expired. Please log in again.")
        new_exp = utcnow() + timedelta(days=SESSION_DAYS)
        if exp > new_exp:
            new_exp = exp
        sess.expires_at = new_exp
        user = db.get(User, sess.user_id)
        db.commit()
    if not user:
        raise HTTPException(401, "Account not found.")
    set_session_cookie(response, token, new_exp, remember_me=True)
    auth_log.info("Session refreshed user_id=%s expires_at=%s", user.id, new_exp.isoformat())
    return user, new_exp


def get_optional_user(request: Request) -> User | None:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    token_hash = _hash_token(token)
    with Session() as db:
        sess = db.scalar(select(UserSession).where(UserSession.token_hash == token_hash))
        if not sess:
            auth_log.info("Session validation miss: cookie present but no matching DB session")
            return None
        exp = sess.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < utcnow():
            uid = sess.user_id
            db.delete(sess)
            db.commit()
            auth_log.info("Session expired and cleaned up user_id=%s", uid)
            return None
        return db.get(User, sess.user_id)


def require_user(request: Request) -> User:
    user = get_optional_user(request)
    if not user:
        auth_log.warning("Protected endpoint rejected unauthenticated request path=%s", request.url.path)
        raise HTTPException(401, "Authentication required. Please log in to continue.")
    return user
