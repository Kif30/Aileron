"""Comprehensive ATS detection from career URLs and HTML content."""

from __future__ import annotations

import re
from urllib.parse import urlparse


def detect_ats(url: str, html: str = "") -> tuple[str, str]:
    """Return (ats_provider, board_token) for a given careers URL and optional HTML."""
    parsed = urlparse(str(url or ""))
    host = (parsed.hostname or "").lower()
    path = [p for p in parsed.path.split("/") if p]

    # Direct host matches
    if "greenhouse.io" in host:
        token = path[0] if path else ""
        if token in ("v1", "boards") and len(path) > 1:
            token = path[1]
        return "greenhouse", token
    if host.endswith("lever.co"):
        return "lever", path[0] if path else ""
    if "ashbyhq.com" in host:
        return "ashby", path[0] if path else ""
    if "myworkdayjobs.com" in host:
        return "workday", "/".join(path[:2])
    if "smartrecruiters.com" in host:
        return "smartrecruiters", path[0] if path else ""
    if host.endswith(".recruitee.com"):
        slug = host.split(".")[0]
        return "recruitee", slug
    if host.endswith(".breezy.hr"):
        slug = host.split(".")[0]
        return "breezyhr", slug
    if "workable.com" in host:
        if path and path[0] == "j":
            return "workable", ""
        return "workable", path[0] if path else ""
    if "icims.com" in host:
        return "icims", host.split(".")[0]
    if "oraclecloud.com" in host or "taleo.net" in host:
        return "oracle", ""
    if "successfactors.com" in host or "jobs2web.com" in host:
        return "successfactors", ""

    # Embedded ATS links/scripts in HTML
    if html:
        patterns: list[tuple[str, str]] = [
            ("greenhouse", r"(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io/(?:embed/job_board\?for=)?([a-zA-Z0-9_-]+)"),
            ("greenhouse", r"boards-api\.greenhouse\.io/v1/boards/([a-zA-Z0-9_-]+)"),
            ("lever", r"jobs(?:\.eu)?\.lever\.co/([a-zA-Z0-9_-]+)"),
            ("ashby", r"(?:jobs|boards)\.ashbyhq\.com/([a-zA-Z0-9_-]+)"),
            ("smartrecruiters", r"(?:jobs|careers)\.smartrecruiters\.com/([a-zA-Z0-9_-]+)"),
            ("recruitee", r"https?://([a-zA-Z0-9-]+)\.recruitee\.com"),
            ("breezyhr", r"https?://([a-zA-Z0-9-]+)\.breezy\.hr"),
            ("workable", r"apply\.workable\.com/([a-zA-Z0-9_-]+)"),
            ("workday", r"https?://([a-zA-Z0-9-]+\.wd\d+\.myworkdayjobs\.com/[a-zA-Z0-9_/-]+)"),
            ("icims", r"https?://([a-zA-Z0-9-]+)\.icims\.com"),
            ("oracle", r"https?://[a-zA-Z0-9.-]+\.oraclecloud\.com/hcmUI/CandidateExperience"),
            ("successfactors", r"https?://[a-zA-Z0-9.-]+\.successfactors\.com"),
        ]
        for kind, pattern in patterns:
            match = re.search(pattern, html, re.I)
            if match:
                token = match.group(1) if match.lastindex else ""
                if token.lower() in ("embed", "jobs", "careers", "www", "api", "app"):
                    continue
                return kind, token

    return "unknown", ""
