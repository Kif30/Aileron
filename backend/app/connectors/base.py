"""Base connector interface, normalized job schema, and polite HTTP/robots helpers."""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser

import httpx

log = logging.getLogger("jobpilot.connectors")

USER_AGENT = "JobPilot/2.0 (personal career research; respects robots.txt)"
_ROBOTS_CACHE: dict[str, tuple[float, RobotFileParser | None]] = {}
_ROBOTS_TTL = 3600.0


@dataclass
class NormalizedJob:
    """Common normalized representation of a job posting from any source."""

    source_id: str
    title: str
    company: str
    url: str
    apply_url: str = ""
    location: str = ""
    workplace_type: str = ""
    employment_type: str = ""
    experience_requirements: str = ""
    description: str = ""
    required_skills: list[str] = field(default_factory=list)
    preferred_skills: list[str] = field(default_factory=list)
    education_requirements: str = ""
    salary: str = ""
    posted_at: datetime | None = None
    updated_at_source: datetime | None = None
    ats: str = "unknown"
    original_source: str = ""


@dataclass
class ConnectorResult:
    """Result returned by a connector fetch."""

    jobs: list[NormalizedJob] = field(default_factory=list)
    ats: str = "unknown"
    method: str = ""
    retries: int = 0
    error: str = ""
    metadata: dict[str, Any] = field(default_factory=dict)


class BaseConnector:
    """Interface for every ATS or web career-site connector."""

    name: str = "base"
    display_name: str = "Base"
    status: str = "public_api_supported"
    requires_token: bool = False

    def can_handle(self, url: str, ats: str = "", html: str = "") -> bool:
        return ats.lower() == self.name

    async def fetch(self, company_name: str, careers_url: str, token: str = "") -> ConnectorResult:
        raise NotImplementedError


async def is_allowed_by_robots(url: str, client: httpx.AsyncClient | None = None) -> bool:
    """Check robots.txt for the target URL with a 1-hour in-memory cache."""
    parsed = urlparse(url)
    if not parsed.scheme or not parsed.netloc:
        return False
    origin = f"{parsed.scheme}://{parsed.netloc}"
    now = time.monotonic()
    cached = _ROBOTS_CACHE.get(origin)
    if cached and (now - cached[0]) < _ROBOTS_TTL:
        parser = cached[1]
        return True if parser is None else parser.can_fetch(USER_AGENT, url)

    robots_url = f"{origin}/robots.txt"
    parser: RobotFileParser | None = None
    try:
        if client is not None:
            r = await client.get(robots_url, timeout=6.0)
        else:
            async with httpx.AsyncClient(
                timeout=6.0, follow_redirects=True, headers={"User-Agent": USER_AGENT}
            ) as c:
                r = await c.get(robots_url)
        if r.status_code == 200 and r.text:
            parser = RobotFileParser()
            parser.parse(r.text.splitlines())
    except httpx.HTTPError:
        parser = None

    _ROBOTS_CACHE[origin] = (now, parser)
    return True if parser is None else parser.can_fetch(USER_AGENT, url)


async def fetch_with_retries(
    method: str,
    url: str,
    *,
    json_body: dict | None = None,
    headers: dict[str, str] | None = None,
    timeout: float = 25.0,
    max_attempts: int = 3,
) -> tuple[httpx.Response, int]:
    """Perform an HTTP request with exponential backoff retries on transient errors."""
    req_headers = {"User-Agent": USER_AGENT, **(headers or {})}
    last_err: Exception | None = None
    retries = 0
    for attempt in range(max_attempts):
        try:
            async with httpx.AsyncClient(
                timeout=timeout, follow_redirects=True, headers=req_headers
            ) as client:
                if method.upper() == "POST":
                    resp = await client.post(url, json=json_body)
                else:
                    resp = await client.get(url)
                if resp.status_code in (429, 500, 502, 503, 504) and attempt < max_attempts - 1:
                    retries += 1
                    await asyncio.sleep(min(2**attempt, 4))
                    continue
                resp.raise_for_status()
                return resp, retries
        except (httpx.HTTPError, ValueError) as exc:
            last_err = exc
            if attempt < max_attempts - 1:
                retries += 1
                await asyncio.sleep(min(2**attempt, 4))
    raise RuntimeError(f"Request failed after {max_attempts} attempts ({url}): {last_err}")
