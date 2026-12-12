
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
