"""Server-side reward policy.

The policy is deliberately data driven.  Badge rows and theme thresholds are
seeded only by an explicit operator action; importing this module never writes
to a database.
"""

from dataclasses import dataclass

from .reward_rules import ALL_GAME_SLUGS, active_badge_rules


@dataclass(frozen=True)
class Theme:
    slug: str
    phaser_id: str
    title: str


THEMES = (
    Theme("sprout-hill", "sprout", "새싹 언덕"),
    Theme("magic-spring", "spring", "마법 샘"),
    Theme("rainbow-bridge", "bridge", "무지개 다리"),
    Theme("cloud-garden", "castle", "구름 정원"),
    Theme("starlight-palace", "gate", "별빛 궁전"),
)

# These legacy values are proposals used only when a new theme row is seeded;
# they are not active database values. The B option below is the current
# review baseline and must be approved separately before any seed/activation.
PROPOSED_THEME_REQUIREMENTS = {
    "sprout-hill": 0,
    "magic-spring": 1,
    "rainbow-bridge": 2,
    "cloud-garden": 3,
    "starlight-palace": 4,
}

THEME_THRESHOLD_OPTIONS = {
    "A_fast": (0, 2, 4, 6, 8),
    "B_balanced": (0, 3, 5, 7, 9),
    "C_slow_but_single_game_reachable": (0, 3, 6, 8, 11),
}

# Lower-bound simulation for earning every active candidate in one game. The
# rounds are validated round_result events, not elapsed seconds or app opens.
MIN_SINGLE_GAME_ROUNDS = {
    "rock-paper-scissors": 7,
    "muk-jji-ppa": 13,
    "finger-count": 13,
    "number-play": 16,
    "pattern-order": 16,
}
MIN_HINT_FREE_ROUNDS = {
    "rock-paper-scissors": 6,
    "muk-jji-ppa": 12,
    "finger-count": 12,
    "number-play": 15,
    "pattern-order": 15,
}

THEME_SLUGS = tuple(theme.slug for theme in THEMES)


def single_game_badge_capacity(game_slug: str) -> int:
    """Upper bound from active evidence rules for one preferred game."""
    if game_slug not in ALL_GAME_SLUGS:
        raise ValueError("Unknown game slug")
    total = 0
    for rule in active_badge_rules():
        criteria = rule.criteria
        if criteria.get("activity") == game_slug:
            total += 1
        elif game_slug == "rock-paper-scissors" and criteria.get("kind") in {
            "rps_mode", "rps_gesture_variety", "rps_mode_variety",
        }:
            total += 1
    return total


def compare_theme_thresholds() -> list[dict]:
    capacities = {slug: single_game_badge_capacity(slug) for slug in ALL_GAME_SLUGS}
    minimum_capacity = min(capacities.values())
    return [
        {"option": name, "thresholds": list(thresholds), "single_game_reachable": thresholds[-1] <= minimum_capacity,
         "capacities": capacities, "minimum_validated_sessions": 3,
         "minimum_validated_rounds": MIN_SINGLE_GAME_ROUNDS,
         "minimum_hint_free_rounds": MIN_HINT_FREE_ROUNDS,
         "hint_free_required_for_max": True}
        for name, thresholds in THEME_THRESHOLD_OPTIONS.items()
    ]


def calculate_theme_states(
    active_rules: dict[str, int],
    earned_badge_count: int,
    persisted_unlocks: set[str],
) -> list[dict]:
    if type(earned_badge_count) is not int or earned_badge_count < 0:
        raise ValueError("Invalid badge count")

    result = []
    preceding_unlocked = True

    for index, theme in enumerate(THEMES):
        required = active_rules.get(theme.slug)

        rule_active = (
            type(required) is int
            and required >= 0
        )

        stored = theme.slug in persisted_unlocks

        if index == 0:
            unlocked = True
        else:
            unlocked = (
                preceding_unlocked
                and rule_active
                and stored
            )

        eligible = (
            index > 0
            and preceding_unlocked
            and rule_active
            and earned_badge_count >= required
        )

        result.append({
            "slug": theme.slug,
            "phaser_id": theme.phaser_id,
            "title": theme.title,
            "unlocked": unlocked,
            "eligible": eligible,
            "required_badges": required if rule_active else None,
            "earned_badges": earned_badge_count,
        })

        preceding_unlocked = unlocked

    return result
