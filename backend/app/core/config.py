"""Centralized application configuration loaded from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parents[3]
load_dotenv(ROOT_DIR / ".env", override=False)
DEFAULT_DB_PATH = (ROOT_DIR / "jobpilot.db").as_posix()


@dataclass(frozen=True)
class Settings:
    app_name: str = "JobPilot API"
    app_version: str = "2.1.0"
    database_url: str = os.getenv("DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH}")
    ollama_url: str = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434")
    ollama_model: str = os.getenv("OLLAMA_MODEL", "")
    company_search_url: str = os.getenv("COMPANY_SEARCH_URL", "")
    company_search_key: str = os.getenv("COMPANY_SEARCH_KEY", "")
    bing_search_key: str = os.getenv("BING_SEARCH_KEY", "")
    timezone: str = "Asia/Kolkata"


settings = Settings()
