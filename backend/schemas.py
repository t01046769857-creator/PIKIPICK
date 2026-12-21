from datetime import datetime, timezone
import json
import re
from typing import Any, Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, field_validator


_FORBIDDEN_EVENT_DETAIL_KEYS = frozenset({
    'name', 'childname', 'email', 'phone', 'address', 'birthdate', 'password', 'token',
    'authorization', 'cookie', 'image', 'photo', 'video', 'audio', 'media', 'camera',
    'frame', 'face', 'biometric', 'handlandmarks', 'rawinput', 'rawimage', 'rawvideo', 'rawaudio',
    'playerid', 'childid', 'institutionid', 'teacherid', 'userid', 'accountid',
})


def _validate_event_detail_keys(value):
    if isinstance(value, dict):
        for key, item in value.items():
            normalized = re.sub(r'[^a-z0-9]', '', str(key).lower())
            if (normalized in _FORBIDDEN_EVENT_DETAIL_KEYS
                    or any(part in normalized for part in ('password', 'authorization', 'face', 'image',
                        'photo', 'video', 'audio', 'media', 'camera', 'frame', 'landmark', 'biometric',
                        'childname', 'email', 'phone', 'address', 'birthdate', 'cookie', 'token',
                        'playerid', 'childid', 'institutionid', 'teacherid', 'userid', 'accountid'))):
                raise ValueError('details must not contain personal identifiers, credentials, or raw media')
            _validate_event_detail_keys(item)
    elif isinstance(value, list):
        for item in value:
            _validate_event_detail_keys(item)


class ApiInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("details", check_fields=False)
    @classmethod
    def bounded_details(cls, value):
        try:
            encoded = json.dumps(value, ensure_ascii=False, allow_nan=False)
        except (ValueError, TypeError, RecursionError):
            raise ValueError("details must contain finite JSON values") from None
        if len(encoded.encode("utf-8")) > 16384:
            raise ValueError("details must not exceed 16 KiB")
        _validate_event_detail_keys(value)
        return value


class SessionCreate(ApiInput):
    activity_slug: str = Field(default="rock-paper-scissors", min_length=1, max_length=64, pattern=r"^[a-z0-9-]+$")
    activity_version: str | None = Field(default=None, min_length=1, max_length=32)
    client_session_id: UUID = Field(default_factory=uuid4)
    # 클라이언트가 생성한 권한 토큰으로 응답이 유실된 뒤 재시도해도 같은 요청으로 처리한다.
    session_token: str | None = Field(default=None, min_length=32, max_length=128, repr=False, pattern=r"^[A-Za-z0-9_-]+$")
    institution_play_token: str | None = Field(default=None, min_length=32, max_length=128, repr=False, pattern=r"^[A-Za-z0-9_-]+$")
    plan_id: UUID | None = None
    plan_item_id: UUID | None = None
    player_id: UUID | None = None
    age_band: Literal[5, 6, 7] | None = None
    mode: str | None = Field(default=None, max_length=32)
    details: dict[str, Any] = Field(default_factory=dict)


class EventCreate(ApiInput):
    client_event_id: UUID
    sequence: int = Field(gt=0, le=2147483647, strict=True)
    event_type: str = Field(min_length=1, max_length=64, pattern=r"^[a-z][a-z0-9_]*$")
    round_index: int | None = Field(default=None, gt=0, le=2147483647, strict=True)
    success: bool | None = Field(default=None, strict=True)
    score: int | None = Field(default=None, ge=-2147483648, le=2147483647, strict=True)
    duration_ms: int | None = Field(default=None, ge=0, le=2147483647, strict=True)
    occurred_at: datetime
    details: dict[str, Any] = Field(default_factory=dict)

    @field_validator("occurred_at")
    @classmethod
    def utc_timestamp(cls, value):
        if value.tzinfo is None:
            raise ValueError("occurred_at must include a timezone")
        # play_events.occurred_at is DATETIME(0) in the current SQLite/TiDB
        # schema. Normalize at the API boundary so a committed event compares
        # equal on retry after the database drops fractional seconds.
        return value.astimezone(timezone.utc).replace(tzinfo=None, microsecond=0)


class TeacherLogin(ApiInput):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=256, repr=False)


class InstitutionPlayLeaseCreate(ApiInput):
    expires_in_minutes: int = Field(default=30, ge=5, le=120, strict=True)


class InstitutionPlayHandoffRequest(ApiInput):
    request_id: UUID
    # A client-generated, CSPRNG token lets a retry recover the same lease
    # without persisting or logging the token plaintext on the server.
    next_lease_token: str = Field(min_length=43, max_length=128, repr=False,
                                  pattern=r"^[A-Za-z0-9_-]+$")


class InstitutionPlayHandoffItem(BaseModel):
    id: UUID
    activity_version_id: UUID
    activity_slug: str
    title: str


class InstitutionPlayHandoffResponse(BaseModel):
    completed: bool
    recovered: bool
    next_item: InstitutionPlayHandoffItem | None
    institution_play_token: str | None = Field(default=None, repr=False)
    expires_at: datetime | None


class RagSearch(BaseModel):
    query: str = Field(min_length=2, max_length=200)
    limit: int = Field(default=5, ge=1, le=10)
    document_type: Literal["notice", "explanation", "play_understanding", "play_implementation"] | None = None


class RagPlayAnalysis(BaseModel):
    observation: str = Field(min_length=2, max_length=4000)
