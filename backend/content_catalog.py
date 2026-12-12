"""Static content contracts shared by the LXP API.

The database remains the source of truth for which activity versions are
published. This module holds product contracts only, so analytics do not treat
rock-paper-scissors outcomes as universal child metrics.
"""
from dataclasses import dataclass
from typing import Literal


ContentStatus = Literal["PLAYABLE", "COMING_SOON"]


@dataclass(frozen=True)
class ContentDefinition:
    slug: str
    client_id: str
    title: str
    status: ContentStatus
    event_types: tuple[str, ...]
    metric_keys: tuple[str, ...]
    book_topic: str | None


CONTENTS: tuple[ContentDefinition, ...] = (
    ContentDefinition("rock-paper-scissors", "RPS", "피키와 가위바위보", "COMING_SOON",
                      ("round_result", "session_ended"),
                      ("participation", "rule_attempt", "goal_matched_choice", "retry"),
                      "rock-paper-scissors"),
    ContentDefinition("muk-jji-ppa", "MUK_JJI_PPA", "묵찌빠", "COMING_SOON", (), (), "muk-jji-ppa"),
    ContentDefinition("finger-count", "FINGER_COUNT", "손가락 수 세기", "COMING_SOON", (), (), "finger-count"),
    ContentDefinition("number-play", "NUMBER", "숫자 놀이", "COMING_SOON", (), (), "addition"),
    ContentDefinition("pattern-order", "PATTERN", "패턴·순서 놀이", "COMING_SOON", (), (), "pattern"),
    ContentDefinition("imagination-expression", "IMAGINATION", "상상표현놀이", "COMING_SOON",
                      ("creative_activity_started", "creative_work_saved", "creative_work_completed", "session_ended"),
                      (), None),
    ContentDefinition("picture-book", "PICTURE_BOOK", "그림책 놀이", "COMING_SOON", (), (), None),
)


def get_content(slug: str) -> ContentDefinition | None:
    return next((content for content in CONTENTS if content.slug == slug), None)


def public_catalog(published_slugs: set[str] | None = None) -> list[dict[str, object]]:
    """Return discovery metadata with publication state from active DB versions.

    The static definitions describe the product contract only.  A content item
    is executable in a given environment only when its activity and version are
    both active in that environment's database.
    """
    published = published_slugs or set()
    return [{"id": content.client_id, "slug": content.slug, "title": content.title,
             "status": "PLAYABLE" if content.slug in published else content.status,
             "metric_keys": list(content.metric_keys),
             "book_topic": content.book_topic} for content in CONTENTS]
