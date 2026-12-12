
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from database import Base, SessionLocal, engine, get_db
from dns_validation import DNSValidationError, validate_dns_record_payload
import models
import schemas
from settings import get_cors_origins, session_cookie_kwargs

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

    cookie_kwargs = session_cookie_kwargs()
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=SESSION_DAYS * 24 * 60 * 60,
        **cookie_kwargs,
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

    cookie_kwargs = session_cookie_kwargs()
    response.delete_cookie(
        SESSION_COOKIE_NAME,
        **cookie_kwargs,
    )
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

    if search:
        query = query.filter(
            models.DNSRecord.name.ilike(f"%{search}%")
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
