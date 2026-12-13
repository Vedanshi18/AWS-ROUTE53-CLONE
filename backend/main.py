
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import String, cast, or_
from sqlalchemy.orm import Session

from bind_import import (
    MAX_IMPORT_RECORDS,
    find_conflicts_with_existing,
    insert_records_atomically,
    parse_bind_zone_file,
)
from database import Base, SessionLocal, engine, get_db
from dns_validation import (
    DNSValidationError,
    cname_exclusivity_conflict_reason,
    exact_duplicate_key,
    validate_dns_record_payload,
)
import models
import schemas
from session_cookies import clear_session_cookie, set_session_cookie
from settings import get_cors_origins

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Route53 Clone API",
    description="Hosted Zone Management API",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DEMO_EMAIL = "demo@route53.local"
DEMO_PASSWORD = "demo123"
SESSION_COOKIE_NAME = "session_token"
SESSION_DAYS = 7


def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode("utf-8")).hexdigest()


def create_demo_user():
    db = SessionLocal()
    try:
        desired_hash = hash_password(DEMO_PASSWORD)
        user = db.query(models.User).filter(
            models.User.email == DEMO_EMAIL
        ).first()

        if not user:
            user = models.User(
                email=DEMO_EMAIL,
                password_hash=desired_hash
            )
            db.add(user)
        elif user.password_hash != desired_hash:
            user.password_hash = desired_hash

        db.commit()
    finally:
        db.close()


create_demo_user()


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def apply_sorting(query, model, sort_by: schemas.SortBy, sort_order: schemas.SortOrder):
    sortable = {
        "name": model.name,
        "created_at": model.created_at,
    }
    column = sortable[sort_by]
    primary = column.asc() if sort_order == "asc" else column.desc()
    # Secondary id sort keeps ordering deterministic when values tie.
    return query.order_by(primary, model.id.asc())


def get_current_user(
    request: Request,
    db: Session = Depends(get_db)
) -> models.User:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    auth_session = db.query(models.AuthSession).filter(
        models.AuthSession.token == token
    ).first()

    if not auth_session:
        raise HTTPException(status_code=401, detail="Not authenticated")

    if _as_utc(auth_session.expires_at) < datetime.now(timezone.utc):
        db.delete(auth_session)
        db.commit()
        raise HTTPException(status_code=401, detail="Session expired")

    user = db.query(models.User).filter(
        models.User.id == auth_session.user_id
    ).first()

    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")

    return user


@app.get("/")
def home():
    return {"message": "Route53 Clone API is running"}


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.post("/auth/login", response_model=schemas.UserResponse)
def login(
    credentials: schemas.LoginRequest,
    response: Response,
    db: Session = Depends(get_db)
):
    user = db.query(models.User).filter(
        models.User.email == credentials.email
    ).first()

    if (
        not user
        or not secrets.compare_digest(
            user.password_hash,
            hash_password(credentials.password)
        )
    ):
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password"
        )

    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS)

    db.add(
        models.AuthSession(
            token=token,
            user_id=user.id,
            expires_at=expires_at
        )
    )
    db.commit()

    # Manual Set-Cookie so Partitioned works on Python 3.13 (Railway).
    set_session_cookie(
        response,
        name=SESSION_COOKIE_NAME,
        value=token,
        max_age=SESSION_DAYS * 24 * 60 * 60,
    )

    return user


@app.post("/auth/logout", response_model=schemas.MessageResponse)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db)
):
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if token:
        db.query(models.AuthSession).filter(
            models.AuthSession.token == token
        ).delete()
        db.commit()

    clear_session_cookie(response, name=SESSION_COOKIE_NAME)
    return {"message": "Logged out successfully"}


@app.get("/auth/me", response_model=schemas.UserResponse)
def get_me(current_user: models.User = Depends(get_current_user)):
    return current_user


# CREATE HOSTED ZONE
@app.post(
    "/hosted-zones",
    response_model=schemas.HostedZoneResponse,
    status_code=201
)
def create_hosted_zone(
    zone: schemas.HostedZoneCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    new_zone = models.HostedZone(
        **zone.model_dump(),
        owner_id=current_user.id
    )

    db.add(new_zone)
    db.commit()
    db.refresh(new_zone)

    return new_zone


# VIEW AND SEARCH HOSTED ZONES
@app.get("/hosted-zones", response_model=schemas.HostedZoneListResponse)
def get_hosted_zones(
    search: str | None = None,
    zone_type: Literal["public", "private"] | None = None,
    is_active: bool | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(
        default=schemas.DEFAULT_PAGE_LIMIT,
        ge=1,
        le=schemas.MAX_PAGE_LIMIT
    ),
    sort_by: schemas.SortBy = "name",
    sort_order: schemas.SortOrder = "asc",
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    query = db.query(models.HostedZone).filter(
        models.HostedZone.owner_id == current_user.id
    )

    if search:
        query = query.filter(
            models.HostedZone.name.ilike(f"%{search}%")
        )

    if zone_type is not None:
        query = query.filter(models.HostedZone.zone_type == zone_type)

    if is_active is not None:
        query = query.filter(models.HostedZone.is_active == is_active)

    total = query.count()
    items = apply_sorting(
        query,
        models.HostedZone,
        sort_by,
        sort_order
    ).offset(skip).limit(limit).all()

    return {
        "items": items,
        "total": total,
        "skip": skip,
        "limit": limit,
    }


# VIEW SINGLE HOSTED ZONE
@app.get(
    "/hosted-zones/{zone_id}",
    response_model=schemas.HostedZoneResponse
)
def get_hosted_zone(
    zone_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    return get_hosted_zone_or_404(zone_id, db, current_user.id)


# UPDATE HOSTED ZONE
@app.patch(
    "/hosted-zones/{zone_id}",
    response_model=schemas.HostedZoneResponse
)
def update_hosted_zone(
    zone_id: int,
    updates: schemas.HostedZoneUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    zone = get_hosted_zone_or_404(zone_id, db, current_user.id)

    for key, value in updates.model_dump(exclude_unset=True).items():
        setattr(zone, key, value)

    db.commit()
    db.refresh(zone)

    return zone


# DELETE HOSTED ZONE
@app.delete(
    "/hosted-zones/{zone_id}",
    response_model=schemas.MessageResponse
)
def delete_hosted_zone(
    zone_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    zone = get_hosted_zone_or_404(zone_id, db, current_user.id)

    db.delete(zone)
    db.commit()

    return {"message": "Hosted zone deleted successfully"}


def get_hosted_zone_or_404(
    zone_id: int,
    db: Session,
    owner_id: int
) -> models.HostedZone:
    zone = db.query(models.HostedZone).filter(
        models.HostedZone.id == zone_id,
        models.HostedZone.owner_id == owner_id
    ).first()

    if not zone:
        raise HTTPException(status_code=404, detail="Hosted zone not found")

    return zone


def get_dns_record_in_zone_or_404(
    zone_id: int,
    record_id: int,
    db: Session,
    owner_id: int
) -> models.DNSRecord:
    get_hosted_zone_or_404(zone_id, db, owner_id)

    record = db.query(models.DNSRecord).filter(
        models.DNSRecord.id == record_id,
        models.DNSRecord.zone_id == zone_id
    ).first()

    if not record:
        raise HTTPException(status_code=404, detail="DNS record not found")

    return record


def raise_dns_validation_error(error: DNSValidationError) -> None:
    """Surface DNS field validation failures as HTTP 422."""
    raise HTTPException(
        status_code=422,
        detail=[
            {
                "loc": ["body", error.field],
                "msg": error.message,
                "type": "value_error",
            }
        ],
    )


def find_exact_duplicate_record(
    db: Session,
    *,
    zone_id: int,
    zone_name: str,
    name: str,
    record_type: str,
    value: str,
    ttl: int,
    exclude_record_id: int | None = None,
) -> models.DNSRecord | None:
    """Return an existing zone record that is an exact duplicate, if any."""
    target = exact_duplicate_key(
        name=name,
        record_type=record_type,
        value=value,
        ttl=ttl,
        zone_name=zone_name,
    )
    existing = (
        db.query(models.DNSRecord)
        .filter(models.DNSRecord.zone_id == zone_id)
        .all()
    )
    for row in existing:
        if exclude_record_id is not None and row.id == exclude_record_id:
            continue
        candidate = exact_duplicate_key(
            name=row.name,
            record_type=row.record_type,
            value=row.value,
            ttl=row.ttl,
            zone_name=zone_name,
        )
        if candidate == target:
            return row
    return None


def find_cname_exclusivity_conflict(
    db: Session,
    *,
    zone_id: int,
    zone_name: str,
    name: str,
    record_type: str,
    exclude_record_id: int | None = None,
) -> tuple[models.DNSRecord, str] | None:
    """Return (conflicting row, reason) when CNAME exclusivity would be violated."""
    existing = (
        db.query(models.DNSRecord)
        .filter(models.DNSRecord.zone_id == zone_id)
        .all()
    )
    for row in existing:
        if exclude_record_id is not None and row.id == exclude_record_id:
            continue
        reason = cname_exclusivity_conflict_reason(
            name=name,
            record_type=record_type,
            zone_name=zone_name,
            other_name=row.name,
            other_type=row.record_type,
        )
        if reason is not None:
            return row, reason
    return None


# CREATE DNS RECORD
@app.post(
    "/hosted-zones/{zone_id}/records",
    response_model=schemas.DNSRecordResponse,
    status_code=201
)
def create_dns_record(
    zone_id: int,
    record: schemas.DNSRecordCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    zone = get_hosted_zone_or_404(zone_id, db, current_user.id)

    try:
        cleaned_name, cleaned_value = validate_dns_record_payload(
            name=record.name,
            record_type=record.record_type,
            value=record.value,
            zone_name=zone.name,
        )
    except DNSValidationError as error:
        raise_dns_validation_error(error)

    cname_conflict = find_cname_exclusivity_conflict(
        db,
        zone_id=zone_id,
        zone_name=zone.name,
        name=cleaned_name,
        record_type=record.record_type,
    )
    if cname_conflict is not None:
        _row, reason = cname_conflict
        raise_dns_validation_error(DNSValidationError(reason, field="name"))

    duplicate = find_exact_duplicate_record(
        db,
        zone_id=zone_id,
        zone_name=zone.name,
        name=cleaned_name,
        record_type=record.record_type,
        value=cleaned_value,
        ttl=record.ttl,
    )
    if duplicate is not None:
        raise_dns_validation_error(
            DNSValidationError(
                "An identical DNS record already exists in this hosted zone "
                f"(name={duplicate.name}, type={duplicate.record_type}, "
                f"value={duplicate.value}, ttl={duplicate.ttl}).",
                field="value",
            )
        )

    new_record = models.DNSRecord(
        name=cleaned_name,
        record_type=record.record_type,
        value=cleaned_value,
        ttl=record.ttl,
        zone_id=zone_id,
    )

    db.add(new_record)
    db.commit()
    db.refresh(new_record)

    return new_record


def _run_bind_import(
    *,
    zone_id: int,
    payload: schemas.BindImportRequest,
    db: Session,
    current_user: models.User,
) -> schemas.BindImportResponse:
    """
    Parse/validate the entire zone file, then insert all records in one
    SQLAlchemy transaction. Conflicts or errors leave the zone unchanged.
    """
    zone = get_hosted_zone_or_404(zone_id, db, current_user.id)
    parsed = parse_bind_zone_file(payload.zone_file, zone.name)

    issues = [
        schemas.BindImportIssue(
            line=issue.line,
            message=issue.message,
            raw=issue.raw,
        )
        for issue in parsed.issues
    ]
    conflicts = [
        schemas.BindImportConflict(
            line=conflict.line,
            name=conflict.name,
            record_type=conflict.record_type,
            reason=conflict.reason,
            raw=conflict.raw,
        )
        for conflict in parsed.conflicts
    ]

    if parsed.conflicts:
        return schemas.BindImportResponse(
            success=False,
            imported=0,
            message=(
                f"Import blocked: {len(parsed.conflicts)} conflict"
                f"{'' if len(parsed.conflicts) == 1 else 's'} in the zone file. "
                "No records were created."
            ),
            issues=issues,
            conflicts=conflicts,
        )

    if not parsed.records:
        return schemas.BindImportResponse(
            success=False,
            imported=0,
            message=(
                parsed.issues[0].message
                if parsed.issues
                else "No valid records to import."
            ),
            issues=issues,
            conflicts=conflicts,
        )

    if len(parsed.records) > MAX_IMPORT_RECORDS:
        return schemas.BindImportResponse(
            success=False,
            imported=0,
            message=(
                f"Import blocked: zone file contains {len(parsed.records)} "
                f"records; maximum is {MAX_IMPORT_RECORDS}."
            ),
            issues=issues,
            conflicts=conflicts,
        )

    existing = (
        db.query(models.DNSRecord)
        .filter(models.DNSRecord.zone_id == zone_id)
        .all()
    )
    existing_conflicts = find_conflicts_with_existing(
        parsed.records,
        existing,
        zone.name,
    )
    if existing_conflicts:
        conflict_models = [
            schemas.BindImportConflict(
                line=conflict.line,
                name=conflict.name,
                record_type=conflict.record_type,
                reason=conflict.reason,
                raw=conflict.raw,
            )
            for conflict in existing_conflicts
        ]
        return schemas.BindImportResponse(
            success=False,
            imported=0,
            message=(
                f"Import blocked: {len(existing_conflicts)} record"
                f"{'' if len(existing_conflicts) == 1 else 's'} already exist "
                "in this hosted zone. No records were created."
            ),
            issues=issues,
            conflicts=conflict_models,
        )

    try:
        imported = insert_records_atomically(
            db,
            zone_id=zone_id,
            records=parsed.records,
        )
    except Exception as error:
        db.rollback()
        return schemas.BindImportResponse(
            success=False,
            imported=0,
            message=(
                "Import failed during database write; no records were created "
                f"({error})."
            ),
            issues=issues,
            conflicts=conflicts,
        )

    return schemas.BindImportResponse(
        success=True,
        imported=imported,
        message=(
            f"Imported {imported} DNS record"
            f"{'' if imported == 1 else 's'}."
        ),
        issues=issues,
        conflicts=[],
    )


# ATOMIC BIND ZONE FILE IMPORT
# Registered before /records/{record_id} so "import" is never treated as an id.
@app.post(
    "/hosted-zones/{zone_id}/records/import",
    response_model=schemas.BindImportResponse,
)
def import_bind_zone_file(
    zone_id: int,
    payload: schemas.BindImportRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return _run_bind_import(
        zone_id=zone_id,
        payload=payload,
        db=db,
        current_user=current_user,
    )


# VIEW AND SEARCH DNS RECORDS
@app.get(
    "/hosted-zones/{zone_id}/records",
    response_model=schemas.DNSRecordListResponse
)
def get_dns_records(
    zone_id: int,
    search: str | None = None,
    record_type: schemas.RecordType | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(
        default=schemas.DEFAULT_PAGE_LIMIT,
        ge=1,
        le=schemas.MAX_PAGE_LIMIT
    ),
    sort_by: schemas.SortBy = "name",
    sort_order: schemas.SortOrder = "asc",
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    get_hosted_zone_or_404(zone_id, db, current_user.id)

    query = db.query(models.DNSRecord).filter(
        models.DNSRecord.zone_id == zone_id
    )

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                models.DNSRecord.name.ilike(term),
                models.DNSRecord.record_type.ilike(term),
                models.DNSRecord.value.ilike(term),
                cast(models.DNSRecord.ttl, String).ilike(term),
            )
        )

    if record_type is not None:
        query = query.filter(models.DNSRecord.record_type == record_type)

    total = query.count()
    items = apply_sorting(
        query,
        models.DNSRecord,
        sort_by,
        sort_order
    ).offset(skip).limit(limit).all()

    return {
        "items": items,
        "total": total,
        "skip": skip,
        "limit": limit,
    }


# VIEW SINGLE DNS RECORD
@app.get(
    "/hosted-zones/{zone_id}/records/{record_id}",
    response_model=schemas.DNSRecordResponse
)
def get_dns_record(
    zone_id: int,
    record_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    return get_dns_record_in_zone_or_404(
        zone_id,
        record_id,
        db,
        current_user.id
    )


# UPDATE DNS RECORD
@app.patch(
    "/hosted-zones/{zone_id}/records/{record_id}",
    response_model=schemas.DNSRecordResponse
)
def update_dns_record(
    zone_id: int,
    record_id: int,
    updates: schemas.DNSRecordUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    zone = get_hosted_zone_or_404(zone_id, db, current_user.id)
    record = get_dns_record_in_zone_or_404(
        zone_id,
        record_id,
        db,
        current_user.id
    )

    payload = updates.model_dump(exclude_unset=True)
    if not payload:
        return record

    # Validate the effective record after applying the patch.
    effective_name = payload.get("name", record.name)
    effective_type = payload.get("record_type", record.record_type)
    effective_value = payload.get("value", record.value)

    try:
        cleaned_name, cleaned_value = validate_dns_record_payload(
            name=effective_name,
            record_type=effective_type,
            value=effective_value,
            zone_name=zone.name,
        )
    except DNSValidationError as error:
        raise_dns_validation_error(error)

    effective_ttl = payload.get("ttl", record.ttl)

    cname_conflict = find_cname_exclusivity_conflict(
        db,
        zone_id=zone_id,
        zone_name=zone.name,
        name=cleaned_name,
        record_type=effective_type,
        exclude_record_id=record.id,
    )
    if cname_conflict is not None:
        _row, reason = cname_conflict
        raise_dns_validation_error(DNSValidationError(reason, field="name"))

    duplicate = find_exact_duplicate_record(
        db,
        zone_id=zone_id,
        zone_name=zone.name,
        name=cleaned_name,
        record_type=effective_type,
        value=cleaned_value,
        ttl=effective_ttl,
        exclude_record_id=record.id,
    )
    if duplicate is not None:
        raise_dns_validation_error(
            DNSValidationError(
                "An identical DNS record already exists in this hosted zone "
                f"(name={duplicate.name}, type={duplicate.record_type}, "
                f"value={duplicate.value}, ttl={duplicate.ttl}).",
                field="value",
            )
        )

    # Only write fields the client sent. Unchanged name/value keep exact DB text
    # (TTL-only updates must not rewrite or re-normalize them).
    if "name" in payload:
        record.name = cleaned_name
    if "record_type" in payload:
        record.record_type = effective_type
    if "value" in payload:
        record.value = cleaned_value
    if "ttl" in payload:
        record.ttl = payload["ttl"]

    db.commit()
    db.refresh(record)

    return record


# DELETE DNS RECORD
@app.delete(
    "/hosted-zones/{zone_id}/records/{record_id}",
    response_model=schemas.MessageResponse
)
def delete_dns_record(
    zone_id: int,
    record_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    record = get_dns_record_in_zone_or_404(
        zone_id,
        record_id,
        db,
        current_user.id
    )

    db.delete(record)
    db.commit()

    return {"message": "DNS record deleted successfully"}
