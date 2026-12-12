
from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from database import Base, engine, get_db, SessionLocal
import models
import schemas

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Route53 Clone API",
    description="Hosted Zone Management API",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Temporary demo owner until authentication is implemented.
def create_demo_user():
    db = SessionLocal()
    try:
        user = db.query(models.User).filter(
            models.User.email == "demo@route53.local"
        ).first()

        if not user:
            user = models.User(
                email="demo@route53.local",
                password_hash="authentication-not-configured"
            )
            db.add(user)
            db.commit()
    finally:
        db.close()


create_demo_user()


@app.get("/")
def home():
    return {"message": "Route53 Clone API is running"}


@app.get("/health")
def health():
    return {"status": "healthy"}


# CREATE HOSTED ZONE
@app.post(
    "/hosted-zones",
    response_model=schemas.HostedZoneResponse,
    status_code=201
)
def create_hosted_zone(
    zone: schemas.HostedZoneCreate,
    db: Session = Depends(get_db)
):
    owner = db.query(models.User).filter(
        models.User.email == "demo@route53.local"
    ).first()

    new_zone = models.HostedZone(
        **zone.model_dump(),
        owner_id=owner.id
    )

    db.add(new_zone)
    db.commit()
    db.refresh(new_zone)

    return new_zone


# VIEW AND SEARCH HOSTED ZONES
@app.get("/hosted-zones", response_model=list[schemas.HostedZoneResponse])
def get_hosted_zones(
    search: str | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=10, ge=1, le=100),
    db: Session = Depends(get_db)
):
    query = db.query(models.HostedZone)

    if search:
        query = query.filter(
            models.HostedZone.name.ilike(f"%{search}%")
        )

    return query.offset(skip).limit(limit).all()


# VIEW SINGLE HOSTED ZONE
@app.get(
    "/hosted-zones/{zone_id}",
    response_model=schemas.HostedZoneResponse
)
def get_hosted_zone(
    zone_id: int,
    db: Session = Depends(get_db)
):
    zone = db.query(models.HostedZone).filter(
        models.HostedZone.id == zone_id
    ).first()

    if not zone:
        raise HTTPException(status_code=404, detail="Hosted zone not found")

    return zone


# UPDATE HOSTED ZONE
@app.patch(
    "/hosted-zones/{zone_id}",
    response_model=schemas.HostedZoneResponse
)
def update_hosted_zone(
    zone_id: int,
    updates: schemas.HostedZoneUpdate,
    db: Session = Depends(get_db)
):
    zone = db.query(models.HostedZone).filter(
        models.HostedZone.id == zone_id
    ).first()

    if not zone:
        raise HTTPException(status_code=404, detail="Hosted zone not found")

    for key, value in updates.model_dump(exclude_unset=True).items():
        setattr(zone, key, value)

    db.commit()
    db.refresh(zone)

    return zone


# DELETE HOSTED ZONE
@app.delete("/hosted-zones/{zone_id}")
def delete_hosted_zone(
    zone_id: int,
    db: Session = Depends(get_db)
):
    zone = db.query(models.HostedZone).filter(
        models.HostedZone.id == zone_id
    ).first()

    if not zone:
        raise HTTPException(status_code=404, detail="Hosted zone not found")

    db.delete(zone)
    db.commit()

    return {"message": "Hosted zone deleted successfully"}


def get_hosted_zone_or_404(zone_id: int, db: Session) -> models.HostedZone:
    zone = db.query(models.HostedZone).filter(
        models.HostedZone.id == zone_id
    ).first()

    if not zone:
        raise HTTPException(status_code=404, detail="Hosted zone not found")

    return zone


def get_dns_record_in_zone_or_404(
    zone_id: int,
    record_id: int,
    db: Session
) -> models.DNSRecord:
    get_hosted_zone_or_404(zone_id, db)

    record = db.query(models.DNSRecord).filter(
        models.DNSRecord.id == record_id,
        models.DNSRecord.zone_id == zone_id
    ).first()

    if not record:
        raise HTTPException(status_code=404, detail="DNS record not found")

    return record


# CREATE DNS RECORD
@app.post(
    "/hosted-zones/{zone_id}/records",
    response_model=schemas.DNSRecordResponse,
    status_code=201
)
def create_dns_record(
    zone_id: int,
    record: schemas.DNSRecordCreate,
    db: Session = Depends(get_db)
):
    get_hosted_zone_or_404(zone_id, db)

    new_record = models.DNSRecord(
        **record.model_dump(),
        zone_id=zone_id
    )

    db.add(new_record)
    db.commit()
    db.refresh(new_record)

    return new_record


# VIEW AND SEARCH DNS RECORDS
@app.get(
    "/hosted-zones/{zone_id}/records",
    response_model=list[schemas.DNSRecordResponse]
)
def get_dns_records(
    zone_id: int,
    search: str | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=10, ge=1, le=100),
    db: Session = Depends(get_db)
):
    get_hosted_zone_or_404(zone_id, db)

    query = db.query(models.DNSRecord).filter(
        models.DNSRecord.zone_id == zone_id
    )

    if search:
        query = query.filter(
            models.DNSRecord.name.ilike(f"%{search}%")
        )

    return query.offset(skip).limit(limit).all()


# VIEW SINGLE DNS RECORD
@app.get(
    "/hosted-zones/{zone_id}/records/{record_id}",
    response_model=schemas.DNSRecordResponse
)
def get_dns_record(
    zone_id: int,
    record_id: int,
    db: Session = Depends(get_db)
):
    return get_dns_record_in_zone_or_404(zone_id, record_id, db)


# UPDATE DNS RECORD
@app.patch(
    "/hosted-zones/{zone_id}/records/{record_id}",
    response_model=schemas.DNSRecordResponse
)
def update_dns_record(
    zone_id: int,
    record_id: int,
    updates: schemas.DNSRecordUpdate,
    db: Session = Depends(get_db)
):
    record = get_dns_record_in_zone_or_404(zone_id, record_id, db)

    for key, value in updates.model_dump(exclude_unset=True).items():
        setattr(record, key, value)

    db.commit()
    db.refresh(record)

    return record


# DELETE DNS RECORD
@app.delete("/hosted-zones/{zone_id}/records/{record_id}")
def delete_dns_record(
    zone_id: int,
    record_id: int,
    db: Session = Depends(get_db)
):
    record = get_dns_record_in_zone_or_404(zone_id, record_id, db)

    db.delete(record)
    db.commit()

    return {"message": "DNS record deleted successfully"}
