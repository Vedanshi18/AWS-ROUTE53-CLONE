
from pydantic import BaseModel, Field
from typing import Literal


class HostedZoneCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    description: str | None = None
    zone_type: Literal["public", "private"] = "public"


class HostedZoneUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None
    zone_type: Literal["public", "private"] | None = None
    is_active: bool | None = None


class HostedZoneResponse(BaseModel):
    id: int
    name: str
    description: str | None
    zone_type: str
    is_active: bool

    class Config:
        from_attributes = True
