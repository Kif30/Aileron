"""Comprehensive tests for Aileron Multi-Provider Authentication:
- Email/Password (scrypt, terms acceptance, forgot/reset tokens, session revocation)
- Google, GitHub, and Microsoft OAuth 2.0 mocked exchanges & CSRF state checks
- Safe multi-provider account linking (zero duplicate users on verified email)
- Sliding-window rate limiting (429 + Retry-After)
- Onboarding completion & provider status metadata
"""

from __future__ import annotations

import secrets
import sys
from datetime import timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import auth, main
from app.api.v1.endpoints import auth as auth_ep
from app.db import Base, PasswordResetToken, User, UserSession, utcnow


@pytest.fixture
def auth_client(monkeypatch):
    auth.reset_rate_limits()
    monkeypatch.setenv("AILERON_DISABLE_RATE_LIMIT", "0")
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    sf = sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(main, "Session", sf)
    monkeypatch.setattr(auth, "Session", sf)
    monkeypatch.setattr(auth_ep, "Session", sf)

    async def _noop():
        return None

    monkeypatch.setattr(main, "scheduled_scan", _noop)
    with TestClient(main.app) as c:
        yield c, sf
    auth.reset_rate_limits()
    engine.dispose()


def test_full_email_auth_lifecycle_and_security(auth_client):
    c, sf = auth_client

    # 1. Logged-out status exposes all 3 OAuth provider metadata entries honestly
    st = c.get("/api/auth/status").json()
    assert st["authenticated"] is False
    assert st["email_auth_enabled"] is True
    for prov in ("google", "github", "microsoft"):
        assert prov in st["providers"]
        assert "configured" in st["providers"][prov]
        assert "redirect_uri" in st["providers"][prov]
        assert "env_vars" in st["providers"][prov]
        assert "setup_steps" in st["providers"][prov]
    assert c.get("/api/auth/me").status_code == 401
    assert c.post("/api/auth/claim-local").status_code == 401
    assert c.post("/api/auth/onboarding/complete").status_code == 401

    # 2. Validation: short password, mismatch, missing terms acceptance
    assert c.post("/api/auth/register", json={"name": "Test User", "email": "u@example.com", "password": "short"}).status_code == 422
    assert c.post(
        "/api/auth/register",
        json={"name": "Test User", "email": "u@example.com", "password": "StrongPassword1!", "confirm_password": "OtherPassword1!"},
    ).status_code == 422
    assert c.post(
        "/api/auth/register",
        json={
            "name": "Test User",
            "email": "u@example.com",
            "password": "StrongPassword1!",
            "confirm_password": "StrongPassword1!",
            "terms_accepted": False,
        },
    ).status_code == 422

    # 3. Successful registration (salted scrypt hash — NEVER plaintext!)
    r_reg = c.post(
        "/api/auth/register",
        json={
            "name": "Asha Grad",
            "email": "Asha@Example.com",
            "password": "StrongPassword1!",
            "confirm_password": "StrongPassword1!",
            "remember_me": True,
            "terms_accepted": True,
        },
    )
    assert r_reg.status_code == 200
    assert r_reg.json()["authenticated"] is True
    assert r_reg.json()["is_new_user"] is True
    assert r_reg.json()["user"]["email"] == "asha@example.com"
    assert r_reg.json()["user"]["onboarding_completed"] is False
    assert "local" in r_reg.json()["user"]["linked_providers"]

    with sf() as db:
        u = db.scalar(select(User).where(User.email == "asha@example.com"))
        assert u is not None
        assert u.password_hash.startswith("scrypt$")
        assert u.terms_accepted_at is not None
        assert "StrongPassword1!" not in u.password_hash
        assert auth.verify_password("StrongPassword1!", u.password_hash) is True
        assert auth.verify_password("WrongPassword!", u.password_hash) is False

    # 4. Onboarding completion persists
    assert c.post("/api/auth/onboarding/complete").json()["onboarding_completed"] is True
    me = c.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == "asha@example.com"
    assert me.json()["onboarding_completed"] is True

    # 5. Duplicate registration returns 409 Conflict
    r_dup = c.post(
        "/api/auth/register",
        json={"name": "Duplicate", "email": "asha@example.com", "password": "AnotherPassword1!"},
    )
    assert r_dup.status_code == 409

    # 6. Logout clears cookie & deletes DB session row
    assert c.post("/api/auth/logout").json()["logged_out"] is True
    assert c.get("/api/auth/me").status_code == 401
    with sf() as db:
        assert db.scalars(select(UserSession)).all() == []

    # 7. Invalid credentials rejected with generic 401
    assert c.post("/api/auth/login", json={"email": "asha@example.com", "password": "WrongPassword!"}).status_code == 401
    assert c.post("/api/auth/login", json={"email": "nobody@example.com", "password": "StrongPassword1!"}).status_code == 401

    # 8. Valid login succeeds again (case-insensitive email)
    r_login = c.post(
        "/api/auth/login",
        json={"email": "ASHA@example.com", "password": "StrongPassword1!", "remember_me": False},
    )
    assert r_login.status_code == 200
    assert r_login.json()["user"]["name"] == "Asha Grad"
    assert c.get("/api/auth/me").status_code == 200

    # 9. Honest forgot-password notice when SMTP is unset, plus hashed reset token created
    r_fp = c.post("/api/auth/forgot-password", json={"email": "asha@example.com"})
    assert r_fp.status_code == 200 and r_fp.json()["supported"] is False
    with sf() as db:
        tokens = db.scalars(select(PasswordResetToken)).all()
        assert len(tokens) == 1
        assert len(tokens[0].token_hash) == 64  # SHA-256 hex digest


def test_password_reset_token_expiry_and_session_revocation(auth_client):
    c, sf = auth_client

    r_reg = c.post(
        "/api/auth/register",
        json={
            "name": "Reset Tester",
            "email": "reset@example.com",
            "password": "OldPassword1!",
            "confirm_password": "OldPassword1!",
            "terms_accepted": True,
        },
    )
    assert r_reg.status_code == 200
    assert c.get("/api/auth/me").status_code == 200

    # Invalid & short reset tokens rejected
    assert c.post("/api/auth/reset-password", json={"token": "bad", "new_password": "NewPassword1!"}).status_code == 400
    assert c.post(
        "/api/auth/reset-password",
        json={"token": "x" * 32, "new_password": "NewPassword1!", "confirm_password": "MismatchPassword1!"},
    ).status_code == 422

    # Expired token rejected
    expired_raw = secrets.token_urlsafe(24)
    valid_raw = secrets.token_urlsafe(24)
    with sf() as db:
        u = db.scalar(select(User).where(User.email == "reset@example.com"))
        db.add(PasswordResetToken(token_hash=auth._hash_token(expired_raw), user_id=u.id, expires_at=utcnow() - timedelta(minutes=5)))
        db.add(PasswordResetToken(token_hash=auth._hash_token(valid_raw), user_id=u.id, expires_at=utcnow() + timedelta(minutes=30)))
        db.commit()

    assert c.post("/api/auth/reset-password", json={"token": expired_raw, "new_password": "NewPassword1!"}).status_code == 400

    # Valid reset updates password hash and revokes existing session!
    r_ok = c.post(
        "/api/auth/reset-password",
        json={"token": valid_raw, "new_password": "NewPassword1!", "confirm_password": "NewPassword1!"},
    )
    assert r_ok.status_code == 200 and r_ok.json()["reset"] is True
    # Old session cookie is now revoked
    assert c.get("/api/auth/me").status_code == 401
    # Token cannot be reused
    assert c.post("/api/auth/reset-password", json={"token": valid_raw, "new_password": "AnotherPassword1!"}).status_code == 400
    # Old password fails, new password works
    assert c.post("/api/auth/login", json={"email": "reset@example.com", "password": "OldPassword1!"}).status_code == 401
    assert c.post("/api/auth/login", json={"email": "reset@example.com", "password": "NewPassword1!"}).status_code == 200


def test_oauth_callbacks_csrf_and_safe_multi_provider_linking(auth_client, monkeypatch):
    c, sf = auth_client

    # Register local account first
    r_reg = c.post(
        "/api/auth/register",
        json={
            "name": "Multi User",
            "email": "multi@example.com",
            "password": "LocalPassword1!",
            "confirm_password": "LocalPassword1!",
            "terms_accepted": True,
        },
    )
    assert r_reg.status_code == 200
    c.post("/api/auth/logout")

    # Mock Google, GitHub, and Microsoft token exchanges
    async def mock_google(code: str):
        return {"sub": "g-123", "email": "multi@example.com", "name": "Multi User", "picture": "", "email_verified": True}

    async def mock_github(code: str):
        return {"sub": "gh-456", "email": "MULTI@example.com", "name": "Multi GH", "picture": "", "email_verified": True}

    async def mock_microsoft(code: str):
        return {"sub": "ms-789", "email": "multi@example.com", "name": "Multi MS", "picture": "", "email_verified": True}

    async def mock_github_new(code: str):
        return {"sub": "gh-new-1", "email": "newgh@example.com", "name": "New GH", "picture": "", "email_verified": True}

    monkeypatch.setattr(auth_ep, "exchange_code_for_userinfo", mock_google)
    monkeypatch.setattr(auth_ep, "exchange_github_code", mock_github)
    monkeypatch.setattr(auth_ep, "exchange_microsoft_code", mock_microsoft)

    # 1. Invalid CSRF state is rejected and redirects to /login?auth_error=invalid_state
    for prov in ("google", "github", "microsoft"):
        r_bad = c.get(f"/api/auth/{prov}/callback?code=abc&state=wrong", follow_redirects=False)
        assert r_bad.status_code == 302
        assert "auth_error=invalid_state" in r_bad.headers["location"]

    # 2. Cross-provider state confusion is rejected (state issued for google cannot complete github callback!)
    c.cookies.set(auth.STATE_COOKIE, "google:sharedtoken")
    r_cross = c.get("/api/auth/github/callback?code=abc&state=sharedtoken", follow_redirects=False)
    assert r_cross.status_code == 302
    assert "auth_error=invalid_state" in r_cross.headers["location"]

    # 3. Valid callbacks link Google, GitHub, and Microsoft onto the SAME local account (zero duplicate rows!)
    for prov, expected_redirect in (
        ("google", "auth=success"),
        ("github", "auth=success"),
        ("microsoft", "auth=success"),
    ):
        st_tok = f"tok-{prov}"
        c.cookies.set(auth.STATE_COOKIE, f"{prov}:{st_tok}")
        r_cb = c.get(f"/api/auth/{prov}/callback?code=ok&state={st_tok}", follow_redirects=False)
        assert r_cb.status_code == 302
        assert expected_redirect in r_cb.headers["location"]

    with sf() as db:
        users = db.scalars(select(User).where(User.email == "multi@example.com")).all()
        assert len(users) == 1
        u = users[0]
        assert u.google_sub == "g-123"
        assert u.github_sub == "gh-456"
        assert u.microsoft_sub == "ms-789"
        assert u.email_verified is True
        assert set(u.linked_providers) == {"local", "google", "github", "microsoft"}

    # 4. Brand-new OAuth user redirects to /?onboarding=1
    monkeypatch.setattr(auth_ep, "exchange_github_code", mock_github_new)
    c.cookies.set(auth.STATE_COOKIE, "github:newtok")
    r_new = c.get("/api/auth/github/callback?code=ok&state=newtok", follow_redirects=False)
    assert r_new.status_code == 302
    assert "onboarding=1" in r_new.headers["location"]


def test_session_refresh_and_cookie_attributes(auth_client):
    c, _ = auth_client
    # Unauthenticated refresh returns 401
    assert c.post("/api/auth/refresh").status_code == 401

    r_reg = c.post(
        "/api/auth/register",
        json={
            "name": "Refresh User",
            "email": "refresh@example.com",
            "password": "StrongPassword1!",
            "confirm_password": "StrongPassword1!",
            "remember_me": True,
            "terms_accepted": True,
        },
    )
    assert r_reg.status_code == 200
    set_cookie = r_reg.headers.get("set-cookie", "").lower()
    assert "httponly" in set_cookie
    assert "samesite=lax" in set_cookie
    assert "max-age=" in set_cookie

    r_ref = c.post("/api/auth/refresh")
    assert r_ref.status_code == 200
    assert r_ref.json()["authenticated"] is True
    assert r_ref.json()["user"]["email"] == "refresh@example.com"
    assert "max-age=" in r_ref.headers.get("set-cookie", "").lower()


def test_rate_limiter_returns_429_with_retry_after(auth_client):
    c, _ = auth_client
    auth.reset_rate_limits()
    statuses = []
    for _ in range(16):
        r = c.post("/api/auth/login", json={"email": "rl@example.com", "password": "wrongpassword"})
        statuses.append(r.status_code)
    assert 429 in statuses
    last = c.post("/api/auth/login", json={"email": "rl@example.com", "password": "wrongpassword"})
    assert last.status_code == 429
    assert int(last.headers["Retry-After"]) >= 1
    auth.reset_rate_limits()
