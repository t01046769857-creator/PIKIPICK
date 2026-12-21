"""Deterministic, policy-bounded decisions from validated play observations.

Policy values are supplied by the caller. No age-based diagnosis or external
model is involved; incomplete observations never count as incorrect answers.
"""
from dataclasses import dataclass

from .learning_validation import (GAME_RULES, MUK_ATTACK_SCENARIOS, PROBLEM_ID,
                                  LearningValidationError, expected_answer, validate_learning_round)
from .play_policy import personal_time_baseline_ms


@dataclass(frozen=True)
class Observation:
    success: bool | None
    attempt: int | None
    used_hint: bool | None
    duration_ms: int | None


@dataclass(frozen=True)
class Policy:
    min_level: int
    max_level: int
    min_rounds: int
    max_rounds: int


def observe_event(event) -> Observation:
    details = event.details if isinstance(event.details, dict) else {}
    if details.get('recognition_error', False) is not False:
        return Observation(None, None, None, None)
    attempt = details.get('attempt_index')
    hint = details.get('used_hint')
    return Observation(
        success=event.success if type(event.success) is bool else None,
        attempt=attempt if type(attempt) is int and attempt > 0 else None,
        used_hint=hint if type(hint) is bool else None,
        duration_ms=event.duration_ms if type(event.duration_ms) is int and event.duration_ms >= 0 else None,
    )


def decide_next(observations: list[Observation], *, current_level: int,
                current_rounds: int, policy: Policy) -> dict:
    """Select a next-round recommendation after three scored observations."""
    scored = [value for value in observations if value.success is not None][-3:]
    level, count, reason = current_level, current_rounds, 'insufficient_evidence'
    assistance = 'standard'
    if len(scored) == 3:
        independent = sum(value.success is True and value.used_hint is False and value.attempt == 1 for value in scored)
        difficulties = sum(value.success is False or value.used_hint is True or
                           (value.attempt is not None and value.attempt > 1) for value in scored)
        if independent == 3:
            level, count, reason = current_level + 1, current_rounds - 1, 'three_independent_successes'
        elif difficulties >= 2:
            level, count, reason, assistance = current_level - 1, current_rounds + 1, 'repeated_support_needed', 'guided'
        else:
            reason = 'mixed_observations'
    return {'level': max(policy.min_level, min(policy.max_level, level)),
            'round_limit': max(policy.min_rounds, min(policy.max_rounds, count)),
            'assistance': assistance, 'reason': reason, 'observation_count': len(scored)}


FIVE_VERSION = 'synthetic-only-five-distinct-v1'
# Only the existing touch/choice event shape is comparable. Unknown input
# metadata (including recognition/validity flags) must not become outcomes.
CHOICE_FIELDS = frozenset({
    'problem_id', 'level', 'attempt_index', 'rule_id', 'used_hint', 'help_stage',
    'touch_events', 'selected_answer', 'round_active_elapsed_ms', 'time_quality', 'duration_measure', 'recognition_error',
})


@dataclass(frozen=True)
class Completed:
    event_id: str
    session_id: str
    round_id: str
    problem_id: str
    content: tuple
    independent: bool
    assisted: bool
    foreground_ms: int | None


def content_key(slug, level, index):
    """Conservative v1.0.0 prompt identity. Choice order is not a new problem."""
    if slug == 'finger-count':
        return ('count', expected_answer(slug, level, index)[0])
    if slug == 'pattern-order':
        # patterns.ts rotates three shapes. Same answer alone isn't enough.
        return ('pattern', index % 3)
    if slug == 'muk-jji-ppa':
        child, opponent = MUK_ATTACK_SCENARIOS[index % len(MUK_ATTACK_SCENARIOS)]
        return (opponent,) if level == 1 else (child, opponent)
    if slug == 'number-play':
        # numbers.ts shows the operands. Equal sums need not be equal prompts.
        answer = expected_answer(slug, level, index)[0]
        if level == 1:
            return ('missing', answer)
        if level == 2:
            left, right = 3 + (index * 3) % 8, 2 + (index * 5) % 9
            if right == left:
                right = 9 if right == 10 else right + 1
            return ('compare', *sorted((left, right)))
        if level == 3:
            return ('+', 1 + index % 5, answer)
        if level == 4:
            return ('-', 4 + index % 6, answer)
        return ('-' if index % 2 == 0 else '+', 2 + index % 7, answer)
    raise ValueError('No comparable choice problem')


def comparable_round(slug, level, rows, assisted):
    first = rows[0]
    last = rows[-1]
    if last.success is not True or any(row.success is not False for row in rows[:-1]):
        return None
    for number, row in enumerate(rows, start=1):
        details = row.details
        if (not isinstance(details, dict) or details.keys() - CHOICE_FIELDS
                or details.get('recognition_error', False) is not False
                or type(details.get('used_hint')) is not bool
                or type(details.get('level')) is not int
                or row.attempt_no != number or row.round_index != row.ordinal
                or details.get('problem_id') != last.details.get('problem_id')
                or details.get('level') != level or details.get('help_stage') not in (None, 'hint', 'answer_revealed')
                or type(details.get('attempt_index')) is not int or details['attempt_index'] < 1):
            return None
        try:
            validate_learning_round(slug, row.mode, row.event_type, row.round_index, row.success, details)
        except LearningValidationError:
            return None
        assisted |= details['used_hint'] or bool(details.get('help_stage'))
    # On reload a local attempt index can reset to 1. The persisted attempt
    # order, including attempts in an earlier session, must still win.
    independent = len(rows) == 1 and first.details['attempt_index'] == 1 and not assisted
    d = last.details
    ms = d.get('round_active_elapsed_ms')
    if (not independent or d.get('time_quality') != 'client_monotonic_foreground'
            or type(ms) is not int or not 0 < ms <= 2147483647):
        ms = None
    problem = d['problem_id']
    index = int(PROBLEM_ID.fullmatch(problem).group(3))
    return Completed(last.event_id, last.session_id, last.round_id, problem,
                     content_key(slug, level, index), independent, assisted, ms)


def decide_five(window, *, level, slug, teacher_range=None, prerequisites=None):
    problems, quality = window
    independent = sum(p.independent for p in problems)
    # A retry is not another question or evidence that a hint was given.
    support = sum(p.assisted for p in problems)
    reason = 'insufficient'
    proposal = level
    if quality != 'scoped':
        reason = quality
    elif len(problems) == 5:
        if support >= 3:
            reason = 'prioritize_support'
        elif independent >= 4:
            if (not isinstance(teacher_range, (tuple, list)) or len(teacher_range) != 2
                    or any(type(n) is not int for n in teacher_range)
                    or not 1 <= teacher_range[0] <= level < teacher_range[1]
                    or level >= len(GAME_RULES[slug][1]) or prerequisites is not True):
                reason = 'hold_for_bounds_or_prerequisites'
            else:
                reason, proposal = 'consider_next_problem', level + 1
        else:
            reason = 'mixed'
    return dict(version=FIVE_VERSION, reason=reason, proposed_level=proposal, applied=False,
                independent=independent, support=support,
                foreground_median_ms=personal_time_baseline_ms([p.foreground_ms for p in problems])
                if quality == 'scoped' else None)
