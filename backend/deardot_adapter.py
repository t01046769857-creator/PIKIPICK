"""Read-only evidence projection; does not perform analysis or send data."""
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ObservedAttempt(BaseModel):
    model_config = ConfigDict(extra='forbid')
    event_id: UUID
    occurred_at: datetime
    success: bool | None = None
    help_used: bool | None = None
    attempt_id: UUID | None = None
    attempt_no: int | None = Field(default=None, ge=1, strict=True)


class ObservationProjection(BaseModel):
    model_config = ConfigDict(extra='forbid')
    contract_version: Literal['1.1'] = '1.1'
    logical_round_id: UUID | None = None
    activity_slug: str = Field(min_length=1, max_length=64)
    activity_version: str = Field(min_length=1, max_length=32)
    origin: Literal['teacher_planned', 'child_added', 'free_play'] | None
    lifecycle: Literal['pending', 'in_progress', 'completed', 'paused', 'cancelled']
    data_origin: Literal['actual', 'synthetic']
    attempt_count: int | None
    first_result: bool | None
    last_result: bool | None
    help_used: bool | None
    source_event_ids: list[UUID]
    source_attempt_ids: list[UUID] | None = None
    interpretation: None = None


def project_observations(*, activity_slug: str, activity_version: str,
                         origin: Literal['teacher_planned', 'child_added', 'free_play'] | None,
                         lifecycle: Literal['pending', 'in_progress', 'completed', 'paused', 'cancelled'],
                         data_origin: Literal['actual', 'synthetic'],
                         attempts: list[ObservedAttempt] | None,
                         logical_round_id: UUID | None = None) -> ObservationProjection:
    """None means unavailable; [] is observed zero. IDs preserve source traceability."""
    attempt_ids = None
    if attempts is None:
        count, first, last, help_used, ids = None, None, None, None, []
    else:
        if len({attempt.event_id for attempt in attempts}) != len(attempts):
            raise ValueError('Duplicate source event')
        if any(attempt.occurred_at.utcoffset() is None for attempt in attempts):
            raise ValueError('Attempt timestamp must include timezone')
        identified = [item.attempt_id is not None and item.attempt_no is not None for item in attempts]
        if any(item.attempt_id is not None or item.attempt_no is not None for item in attempts):
            if not all(identified) or logical_round_id is None:
                raise ValueError('Identified attempts require a logical round and complete identifiers')
            if len({item.attempt_id for item in attempts}) != len(attempts) or len({item.attempt_no for item in attempts}) != len(attempts):
                raise ValueError('Duplicate attempt identifier or sequence')
            ordered = sorted(attempts, key=lambda attempt: attempt.attempt_no or 0)
            attempt_ids = [item.attempt_id for item in ordered]
        else:
            ordered = sorted(attempts, key=lambda attempt: (attempt.occurred_at, str(attempt.event_id)))
        count = len(ordered)
        first = ordered[0].success if ordered else None
        last = ordered[-1].success if ordered else None
        # Legacy timestamps do not establish ordering for simultaneous events.
        # Do not manufacture a first or last outcome from UUID ordering.
        if attempt_ids is None and len(ordered) > 1:
            if ordered[0].occurred_at == ordered[1].occurred_at:
                first = None
            if ordered[-1].occurred_at == ordered[-2].occurred_at:
                last = None
        help_used = (True if any(item.help_used is True for item in ordered) else
                     False if ordered and all(item.help_used is False for item in ordered) else None)
        ids = [item.event_id for item in ordered]
    return ObservationProjection(activity_slug=activity_slug, activity_version=activity_version,
        origin=origin, lifecycle=lifecycle, data_origin=data_origin, attempt_count=count,
        first_result=first, last_result=last, help_used=help_used, source_event_ids=ids,
        logical_round_id=logical_round_id, source_attempt_ids=attempt_ids)
