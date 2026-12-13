
from datetime import datetime

from pydantic import BaseModel, Field, field_validator
from typing import Literal


DEFAULT_PAGE_LIMIT = 10
MAX_PAGE_LIMIT = 100

SortBy = Literal["name", "created_at"]
SortOrder = Literal["asc", "desc"]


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

    @field_validator("name")
    @classmethod
    def strip_and_reject_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("must not be blank")
        return cleaned


class HostedZoneUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None
    zone_type: Literal["public", "private"] | None = None
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def strip_and_reject_blank(cls, value: str | None) -> str | None:
        if value is None:
            return value
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("must not be blank")
        return cleaned


class HostedZoneResponse(BaseModel):
    id: int
    name: str
    description: str | None
    zone_type: str
    is_active: bool
    created_at: datetime | None = None

    class Config:
        from_attributes = True


class HostedZoneListResponse(BaseModel):
    items: list[HostedZoneResponse]
    total: int
    skip: int
    limit: int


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
    created_at: datetime | None = None

    class Config:
        from_attributes = True


class DNSRecordListResponse(BaseModel):
    items: list[DNSRecordResponse]
    total: int
    skip: int
    limit: int


class BindImportRequest(BaseModel):
    zone_file: str = Field(min_length=1)

    @field_validator("zone_file")
    @classmethod
    def reject_blank_zone_file(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("must not be blank")
        return value


class BindImportIssue(BaseModel):
    line: int
    message: str
    raw: str | None = None


class BindImportConflict(BaseModel):
    line: int
    name: str = ""
    record_type: str = ""
    reason: str
    raw: str | None = None


class BindImportResponse(BaseModel):
    success: bool
    imported: int
    message: str
    issues: list[BindImportIssue] = Field(default_factory=list)
    conflicts: list[BindImportConflict] = Field(default_factory=list)
