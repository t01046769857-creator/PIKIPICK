"""Pure policy functions for existing planned-play contracts."""
from dataclasses import dataclass
from statistics import median

PERSONAL_TIME_POLICY_VERSION = 'synthetic-personal-time-1'

# These versions were published with a round_result event contract in the
# original migration seed. Some existing TiDB rows predate the capability
# fields. Fill only missing fields for those known contracts; an explicit
# capability or completion value always wins.
ROUND_RESULT_ACTIVITIES = frozenset({
    'rock-paper-scissors',
    'muk-jji-ppa',
    'finger-count',
    'number-play',
    'pattern-order',
})


def effective_activity_config(activity_slug: str, configuration: object) -> dict:
    """Resolve omitted legacy capability fields from the published seed contract.

    This is a read-time compatibility projection. It never changes persisted
    ActivityVersion data and never overrides an explicitly stored value.
    """
    if not isinstance(configuration, dict):
        return {}
    result = dict(configuration)
    event_types = result.get('event_types')
    has_round_results = isinstance(event_types, list) and 'round_result' in event_types
    known_contract = activity_slug in ROUND_RESULT_ACTIVITIES and has_round_results
    capabilities = result.get('capabilities')
    capabilities = dict(capabilities) if isinstance(capabilities, dict) else {}

    if (activity_slug == 'imagination-expression' and isinstance(event_types, list)
            and 'creative_work_completed' in event_types and 'round_result' not in event_types):
        capabilities.setdefault('rounds', False)
        if capabilities['rounds'] is False:
            result.setdefault('completion_event_types', ['creative_work_completed'])
            result.setdefault('participation_evidence_events', [
                event for event in ('creative_work_saved', 'creative_work_completed') if event in event_types
            ])

    if 'rounds' not in capabilities and known_contract:
        capabilities['rounds'] = True
    if capabilities:
        result['capabilities'] = capabilities

    if known_contract and capabilities.get('rounds') is True:
        if activity_slug == 'muk-jji-ppa' and 'muk_turn' not in event_types:
            # Non-scored free matches share the published gesture activity.
            result['event_types'] = [*event_types, 'muk_turn']
        result.setdefault('round_completes_on_success', True)
        result.setdefault('participation_evidence_events', ['round_result'])
    return result


@dataclass(frozen=True)
class ReviewLevelResult:
    level: int
    accepted: bool
    reason: str


def validate_review_level(*, current_level: int, recommendation: object,
                          source_event_id: str, policy_version: str,
                          min_level: int, max_level: int,
                          synthetic_settings=None, rules=()) -> ReviewLevelResult:
    """Validate a synthetic-review recommendation without changing the target."""
    def reject(reason: str) -> ReviewLevelResult:
        return ReviewLevelResult(current_level, False, reason)

    if not isinstance(recommendation, dict):
        return reject('recommendation_missing')
    if recommendation.get('source_event_id') != source_event_id:
        return reject('source_event_mismatch')
    if recommendation.get('policy_version') != policy_version:
        return reject('policy_version_mismatch')
    if recommendation.get('previous_level') != current_level:
        return reject('previous_level_mismatch')
    level = recommendation.get('level')
    if type(level) is not int or not min_level <= level <= max_level:
        return reject('level_out_of_bounds')
    if rules and level != current_level:
        if level != current_level + 1 or level > len(rules):
            return reject('invalid_transition')
        if not isinstance(synthetic_settings, dict) or synthetic_settings.get('policy_version') != policy_version:
            return reject('settings_missing')
        bounds = synthetic_settings.get('teacher_range')
        if not bounds or not bounds[0] <= current_level < level <= bounds[1]:
            return reject('outside_teacher_range')
        if rules[level - 1] not in synthetic_settings.get('prerequisite_rules', []):
            return reject('prerequisite_unconfirmed')
    return ReviewLevelResult(level, True, 'accepted')


def plan_round_limit(configuration: object) -> int | None:
    """Return the confirmed target, never an unapproved recommendation."""
    if not isinstance(configuration, dict):
        return None
    value = configuration.get('round_limit')
    if value is None:
        decision = configuration.get('review_decision')
        if isinstance(decision, dict) and decision.get('purpose') == 'synthetic_review':
            value = decision.get('round_limit')
    return value if type(value) is int and value > 0 else None


def personal_time_baseline_ms(samples):
    """Median of latest valid independent first-try round durations.

    The caller scopes and orders samples. First-try independent successes are
    the only existing events whose duration covers the whole measured round.
    """
    if not isinstance(samples, (list, tuple)):
        return None
    valid = [value for value in samples if type(value) in (int, float)
             and value > 0 and value < float('inf')][-10:]
    if len(valid) < 5:
        return None
    return float(median(valid))


def should_emphasize_help(*, elapsed_ms, baseline_ms, consecutive_valid_errors):
    """Emphasize the existing help affordance; never reveal an answer."""
    if type(consecutive_valid_errors) is not int or consecutive_valid_errors < 0:
        return False
    if consecutive_valid_errors >= 2:
        return True
    if (type(elapsed_ms) not in (int, float) or elapsed_ms < 0
            or type(baseline_ms) not in (int, float) or baseline_ms <= 0):
        return False
    return elapsed_ms >= baseline_ms * 1.5


def should_suggest_answer_reveal(*, actual_hint_shown, post_hint_valid_errors,
                                 help_requested_after_hint=False):
    if type(post_hint_valid_errors) is not int or post_hint_valid_errors < 0:
        return False
    return actual_hint_shown is True and (post_hint_valid_errors >= 2 or help_requested_after_hint is True)


def validate_synthetic_difficulty(options, *, version, rules, maximum_level):
    """Validate a teacher's explicit synthetic fixture, scoped to one activity version."""
    if not isinstance(options, dict) or options.get('policy_version') != version:
        raise ValueError('Unsupported synthetic difficulty version')
    if set(options) - {'policy_version', 'teacher_range', 'prerequisite_rules'}:
        raise ValueError('Unknown synthetic difficulty setting')
    bounds = options.get('teacher_range')
    if bounds is not None and (not isinstance(bounds, list) or len(bounds) != 2
            or any(type(value) is not int for value in bounds)
            or not 1 <= bounds[0] <= bounds[1] <= min(maximum_level, len(rules))):
        raise ValueError('Invalid synthetic level range')
    ready = options.get('prerequisite_rules', [])
    if not isinstance(ready, list) or any(not isinstance(rule, str) or rule not in rules for rule in ready):
        raise ValueError('Unknown prerequisite target rule')
