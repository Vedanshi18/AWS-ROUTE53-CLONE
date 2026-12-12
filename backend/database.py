
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import declarative_base, sessionmaker

from settings import get_database_url

DATABASE_URL = get_database_url()


def is_sqlite_url(url: str) -> bool:
    return url.startswith("sqlite:")


def enable_sqlite_foreign_keys(target_engine: Engine) -> None:
    """Turn on SQLite foreign key checks for every new connection."""

    @event.listens_for(target_engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


def create_db_engine(url: str | None = None) -> Engine:
    """
    Create a SQLAlchemy engine for SQLite (local default) or PostgreSQL.

    SQLite keeps check_same_thread=False and FK pragmas. PostgreSQL uses
    driver defaults (no SQLite-only connect args).
    """
    database_url = url if url is not None else get_database_url()
    connect_args: dict = {}
    if is_sqlite_url(database_url):
        connect_args = {"check_same_thread": False}

    created = create_engine(
        database_url,
        connect_args=connect_args,
    )
    if is_sqlite_url(database_url):
        enable_sqlite_foreign_keys(created)
    return created


engine = create_db_engine(DATABASE_URL)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
