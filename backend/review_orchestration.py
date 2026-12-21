"""Versioned provisional settings for synthetic review; not developmental norms."""
from dataclasses import dataclass

from .learning_validation import GAME_RULES
from .play_orchestration import FIVE_VERSION
from .play_policy import validate_synthetic_difficulty


@dataclass(frozen=True)
class ReviewPolicy:
    minimum: int
    baseline: int
    maximum: int
    maximum_level: int


# Review values provide short, finite interaction flows; they are not curricula.
POLICIES = {
    'rock-paper-scissors': ReviewPolicy(2, 3, 5, 1),
    'muk-jji-ppa': ReviewPolicy(2, 3, 4, 4),
    'finger-count': ReviewPolicy(2, 4, 6, 4),
    'number-play': ReviewPolicy(2, 4, 6, 4),
    'pattern-order': ReviewPolicy(2, 3, 5, 4),
}


def initial_review_decision(slug: str, age_band: int | None) -> dict:
    policy = POLICIES.get(slug)
    if policy is None:
        raise ValueError('No provisional round policy for this activity')
    return {
        'policy_version': 'review-2026-12-15',
        'purpose': 'synthetic_review',
        'age_band': age_band if age_band in (5, 6, 7) else None,
        'initial_level': 1,
        'round_limit': policy.baseline,
        'min_rounds': policy.minimum,
        'max_rounds': policy.maximum,
        'reason': 'cold_start_unassessed',
    }


def validate_five_plan(configuration, slug, activity_version):
    if slug not in GAME_RULES or slug not in POLICIES or activity_version != '1.0.0':
        raise ValueError('Activity version does not support comparable problems')
    mode = configuration.get('adjustment_mode')
    if mode not in ('manual', 'auto') or (mode == 'manual' and 'round_limit' not in configuration):
        raise ValueError('Select a confirmed plan quantity')
    options = configuration['synthetic_difficulty']
    validate_synthetic_difficulty(options, version=FIVE_VERSION, rules=GAME_RULES[slug][1],
                                  maximum_level=POLICIES[slug].maximum_level)
    bounds = options.get('teacher_range')
    if bounds is not None and bounds[0] > 1:
        raise ValueError('The review starting level must be allowed')
