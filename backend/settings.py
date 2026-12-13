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


def get_cookie_partitioned() -> bool:
    """
    COOKIE_PARTITIONED enables CHIPS for cross-site session cookies.

    Defaults to true when SameSite=None (cross-origin HTTPS frontends), so
    browsers that block unpartitioned third-party cookies can still store the
    session under the top-level site partition. Override with
    COOKIE_PARTITIONED=false if needed.
    """
    raw = os.environ.get("COOKIE_PARTITIONED")
    if raw is not None and raw.strip():
        return _parse_bool(raw, default=False)
    return get_cookie_samesite() == "none"


def session_cookie_attrs() -> dict:
    """
    Shared cookie attributes for the session token.

    Used by ``session_cookies`` helpers that emit Set-Cookie headers manually.
    Do not pass ``partitioned`` into Starlette's ``set_cookie`` on Python 3.13
    — that raises ValueError (Partitioned needs Python 3.14+ http.cookies).
    """
    samesite = get_cookie_samesite()
    secure = get_cookie_secure()
    # Browsers reject SameSite=None unless Secure is set.
    if samesite == "none":
        secure = True
    partitioned = get_cookie_partitioned()
    if partitioned and not secure:
        raise ValueError(
            "COOKIE_PARTITIONED requires a Secure cookie "
            "(set COOKIE_SECURE=true or COOKIE_SAMESITE=none)."
        )
    return {
        "httponly": True,
        "secure": secure,
        "samesite": samesite,
        "path": "/",
        "partitioned": partitioned,
    }


# Backwards-compatible alias used by older tests/imports.
def session_cookie_kwargs() -> dict:
    return session_cookie_attrs()
