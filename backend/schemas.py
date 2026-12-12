
from pydantic import BaseModel, Field, field_validator
from typing import Literal


class LoginRequest(BaseModel):
    email: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=1, max_length=255)


class UserResponse(BaseModel):
    id: int
    email: str

    class Config:
        from_attributes = True


class MessageResponse(BaseModel):
    message: str


RecordType = Literal[
    "A",
    "AAAA",
    "CNAME",
    "TXT",
    "MX",
    "NS",
    "PTR",
    "SRV",
    "CAA",
]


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


class DNSRecordCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    record_type: RecordType
    value: str = Field(min_length=1)
    ttl: int = Field(default=300, ge=0)

    @field_validator("name", "value")
    @classmethod
    def strip_and_reject_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("must not be blank")
        return cleaned


class DNSRecordUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    record_type: RecordType | None = None
    value: str | None = Field(default=None, min_length=1)
    ttl: int | None = Field(default=None, ge=0)

    @field_validator("name", "value")
    @classmethod
    def strip_and_reject_blank(cls, value: str | None) -> str | None:
        if value is None:
            return value
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("must not be blank")
        return cleaned

class DNSRecordResponse(BaseModel):
    id: int
    name: str
    record_type: str
    value: str
    ttl: int
    zone_id: int

    class Config:
        from_attributes = True
