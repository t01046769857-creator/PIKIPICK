"""A scalable, server-evidence-based badge catalogue.

The catalogue intentionally contains more than the first release needs.
``active`` is false whenever the current event contract cannot prove a
condition. No rule in this module writes to a database.
"""

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class BadgeRule:
    slug: str
    title: str
    category: str
    criteria: dict[str, Any]
    active: bool = True


LEARNING_SLUGS = ("muk-jji-ppa", "finger-count", "number-play", "pattern-order")
ALL_GAME_SLUGS = ("rock-paper-scissors",) + LEARNING_SLUGS
LEVELS = {"muk-jji-ppa": 4, "finger-count": 4, "number-play": 5, "pattern-order": 5}


def _experience_rules() -> list[BadgeRule]:
    return [
        BadgeRule("draft-v1:RPS:experience", "가위바위보 첫 경험", "experience", {"kind": "first_session", "activity": "rock-paper-scissors"}),
        *[
            BadgeRule(f"draft-v1:{slug}:experience", f"{slug} 첫 경험", "experience", {"kind": "first_session", "activity": slug})
            for slug in LEARNING_SLUGS
        ],
        BadgeRule("draft-v1:EXPRESSION:experience", "표현 놀이 첫 경험", "experience", {"kind": "expression_experience"}, active=False),
    ]


def _level_rules() -> list[BadgeRule]:
    return [
        BadgeRule(f"draft-v1:{slug}:level-{level}", f"{slug} {level}단계", "level",
                  {"kind": "independent_rule", "activity": slug, "level": level, "attempts": 3})
        for slug, max_level in LEVELS.items()
        for level in range(1, max_level + 1)
    ]


def _level_independence_rules() -> list[BadgeRule]:
    return [
        BadgeRule(f"draft-v2:{slug}:independent-level-{level}", f"{slug} {level}단계 혼자 해보기", "independent",
                  {"kind": "distinct_problem_rule", "activity": slug, "level": level, "distinct": 3})
        for slug, max_level in LEVELS.items()
        for level in range(1, max_level + 1)
    ]


def _rules_for(kind: str, category: str, title: str, criteria: dict[str, Any]) -> list[BadgeRule]:
    return [
        BadgeRule(f"draft-v2:{slug}:{kind}", f"{slug} {title}", category, {**criteria, "activity": slug})
        for slug in ALL_GAME_SLUGS
    ]


def _rps_rules() -> list[BadgeRule]:
    return [
        *[
            BadgeRule(f"draft-v1:RPS:{mode}", f"가위바위보 {mode} 모드", "rule", {"kind": "rps_mode", "mode": mode})
            for mode in ("WIN", "LOSE", "DRAW")
        ],
        BadgeRule("draft-v2:RPS:gesture-variety", "세 가지 손동작 살펴보기", "exploration", {"kind": "rps_gesture_variety", "distinct": 3}),
        BadgeRule("draft-v2:RPS:balanced-choices", "손동작을 골고루 시도하기", "exploration", {"kind": "rps_gesture_variety", "distinct": 3, "require_success": False}),
        BadgeRule("draft-v2:RPS:mode-variety", "세 가지 규칙을 경험하기", "rule", {"kind": "rps_mode_variety", "distinct": 3}),
    ]


def _expression_rules() -> list[BadgeRule]:
    return [
        BadgeRule("draft-v1:EXPRESSION:experience", "표현 놀이 첫 경험", "experience", {"kind": "expression_experience"}),
        BadgeRule("draft-v1:EXPRESSION:ROCK", "ROCK 표현 작품", "creation", {"kind": "expression_nonempty_work"}),
        BadgeRule("draft-v1:EXPRESSION:SCISSORS", "SCISSORS 표현 작품", "creation", {"kind": "expression_activity_variety", "distinct": 3}),
        BadgeRule("draft-v1:EXPRESSION:PAPER", "PAPER 표현 작품", "creation", {"kind": "expression_work", "gesture": "PAPER"}, active=False),
    ]


# 71 candidate rules: the expression-start milestone is now supported; three
# expression-work drafts remain inactive pending an explicit evidence contract.
BADGE_RULES: tuple[BadgeRule, ...] = tuple(
    _experience_rules()[:5]
    + _level_rules()
    + _level_independence_rules()
    + _rules_for("growth", "growth", "다시 도전해 성장하기", {"kind": "growth_rule"})
    + _rules_for("variety", "exploration", "여러 문제 살펴보기", {"kind": "variety_rule", "distinct": 6})
    + _rules_for("retry-recovery", "growth", "다시 시도해 해결하기", {"kind": "retry_recovery"})
    + _rules_for("return-3", "persistence", "세 번의 놀이 기록", {"kind": "session_count", "sessions": 3})
    + _rps_rules()
    + _expression_rules()
)


def active_badge_rules() -> tuple[BadgeRule, ...]:
    return tuple(rule for rule in BADGE_RULES if rule.active)


def badge_counts() -> dict[str, int]:
    return {"total": len(BADGE_RULES), "active_candidates": len(active_badge_rules()),
            "inactive_drafts": len(BADGE_RULES) - len(active_badge_rules())}
