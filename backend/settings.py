"""
Environment-driven deployment settings with local-safe defaults.

Does not log secrets or connection strings.
"""

from __future__ import annotations

import os
from typing import Literal

DEFAULT_DATABASE_URL = "sqlite:///./route53.db"
DEFAULT_CORS_ORIGIN = "http://localhost:3000"
SUPPORTED_SAMESITE = ("lax", "strict", "none")

SameSiteValue = Literal["lax", "strict", "none"]


def normalize_database_url(url: str) -> str:
    """
    Normalize common Postgres URL schemes for SQLAlchemy + psycopg3.

    Local SQLite URLs are returned unchanged. Does not log the URL.
    """
    if url.startswith("sqlite:"):
        return url
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def get_database_url() -> str:
    """Return DATABASE_URL from the environment, or the local SQLite default."""
    raw = os.environ.get("DATABASE_URL")
    if raw is None:
        return DEFAULT_DATABASE_URL
    cleaned = raw.strip()
    if not cleaned:
        return DEFAULT_DATABASE_URL
    return normalize_database_url(cleaned)


def parse_cors_origins(raw: str | None = None) -> list[str]:
    """
    Parse comma-separated CORS origins.

    Empty / whitespace-only entries are ignored. Credentialed CORS must never
    use a bare wildcard origin.
    """
    if raw is None:
        value = os.environ.get("CORS_ORIGINS")
    else:
        value = raw

    if value is None or not value.strip():
        origins = [DEFAULT_CORS_ORIGIN]
    else:
        origins = [part.strip() for part in value.split(",") if part.strip()]
        if not origins:
            origins = [DEFAULT_CORS_ORIGIN]

    if any(origin == "*" for origin in origins):
        raise ValueError(
            "CORS_ORIGINS cannot include '*' when credentialed requests are enabled"
        )

    return origins


def get_cors_origins() -> list[str]:
    return parse_cors_origins()


def _parse_bool(raw: str | None, default: bool) -> bool:
    if raw is None or not raw.strip():
        return default
    normalized = raw.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    raise ValueError(
        f"Invalid boolean value {raw!r}. Use true/false (or 1/0)."
    )


def get_cookie_secure() -> bool:
    """COOKIE_SECURE defaults to false for local HTTP."""
    return _parse_bool(os.environ.get("COOKIE_SECURE"), default=False)


def get_cookie_samesite() -> SameSiteValue:
    """COOKIE_SAMESITE defaults to lax. Supported: lax, strict, none."""
    raw = os.environ.get("COOKIE_SAMESITE")
    if raw is None or not raw.strip():
        return "lax"
    normalized = raw.strip().lower()
    if normalized not in SUPPORTED_SAMESITE:
        raise ValueError(
            "Invalid COOKIE_SAMESITE "
            f"{raw!r}. Supported values: {', '.join(SUPPORTED_SAMESITE)}."
        )
    return normalized  # type: ignore[return-value]


def session_cookie_kwargs() -> dict:
    """Shared attributes for setting and clearing the session cookie."""
    return {
        "httponly": True,
        "secure": get_cookie_secure(),
        "samesite": get_cookie_samesite(),
        "path": "/",
    }
