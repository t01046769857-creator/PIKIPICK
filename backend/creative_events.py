"""Allowlisted, low-volume events for the six free-creation activities."""

from __future__ import annotations

import re
from typing import Any


EXPRESSION_ACTIVITY_SLUG = "imagination-expression"
CREATIVE_ACTIVITY_IDS = frozenset({
    "number-paint",
    "shape-invention",
    "mirror-drawing",
    "pattern-workshop",
    "magic-garden",
    "block-workshop",
})
CREATIVE_EVENT_TYPES = frozenset({
    "creative_activity_started",
    "creative_work_saved",
    "creative_work_completed",
})
_WORK_ID = re.compile(r"^[a-zA-Z0-9_-]{1,120}$")


def valid_creative_event(event_type: str, details: Any) -> bool:
    """Validate metadata only; artwork JSON and child-entered text are never sent."""
    if event_type not in CREATIVE_EVENT_TYPES or not isinstance(details, dict):
        return False
    if details.get("activity_id") not in CREATIVE_ACTIVITY_IDS:
        return False
    if event_type == "creative_activity_started":
        return set(details) == {"activity_id"}

    if not _WORK_ID.fullmatch(str(details.get("work_id", ""))):
        return False
    revision = details.get("revision")
    if type(revision) is not int or revision < 0:
        return False
    if details.get("status") not in {"draft", "completed"}:
        return False
    if event_type == "creative_work_completed" and details.get("status") != "completed":
        return False
    if "content_count" in details and (type(details["content_count"]) is not int or not 0 <= details["content_count"] <= 10000):
        return False
    return set(details) in ({"activity_id", "work_id", "revision", "status"}, {"activity_id", "work_id", "revision", "status", "content_count"})
