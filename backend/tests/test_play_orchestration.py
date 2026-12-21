from backend.play_orchestration import Observation, Policy, decide_next


def test_observations_drive_distinct_bounded_next_round_decisions():
    policy = Policy(min_level=1, max_level=4, min_rounds=2, max_rounds=6)
    success = [Observation(True, 1, False, 5000)] * 3
    support = [Observation(False, 1, True, 10000)] * 3
    higher = decide_next(success, current_level=2, current_rounds=4, policy=policy)
    lower = decide_next(support, current_level=2, current_rounds=4, policy=policy)
    assert (higher['level'], higher['round_limit']) == (3, 3)
    assert (lower['level'], lower['round_limit'], lower['assistance']) == (1, 5, 'guided')


def test_missing_results_never_count_as_failures():
    policy = Policy(1, 4, 2, 6)
    decision = decide_next([Observation(None, None, None, None)],
                           current_level=1, current_rounds=4, policy=policy)
    assert (decision['level'], decision['round_limit'], decision['reason']) == (1, 4, 'insufficient_evidence')


def test_missing_independence_does_not_raise_level_and_missing_duration_stays_missing():
    from types import SimpleNamespace
    from backend.play_orchestration import observe_event
    observation = observe_event(SimpleNamespace(details={'attempt_index': 1}, success=True, duration_ms=None))
    assert observation.used_hint is None and observation.duration_ms is None
    decision = decide_next([observation] * 3, current_level=2, current_rounds=4, policy=Policy(1, 4, 2, 6))
    assert decision['level'] == 2


def test_review_policy_rejects_stale_and_out_of_range_without_changing_target():
    from backend.play_policy import plan_round_limit, validate_review_level
    def validate(recommendation):
        return validate_review_level(current_level=2, recommendation=recommendation, source_event_id='event-1',
                                     policy_version='review-v1', min_level=1, max_level=4)
    base = {'source_event_id': 'event-1', 'policy_version': 'review-v1', 'previous_level': 2, 'level': 3}
    assert validate(base).accepted and validate(base).level == 3
    for changed in ({'level': 5}, {'source_event_id': 'event-2'},
                    {'policy_version': 'old'}, {'previous_level': 1}, {'level': True}):
        result = validate({**base, **changed})
        assert not result.accepted and result.level == 2
    assert plan_round_limit({'review_decision': {'purpose': 'synthetic_review', 'round_limit': 4},
                             'review_recommendation': {**base, 'round_limit': 3}}) == 4


def test_legacy_published_round_contract_is_resolved_without_overriding_explicit_values():
    from backend.play_policy import effective_activity_config

    legacy = {'modes': ['COUNT'], 'event_types': ['round_result', 'session_ended'],
              'details_schema_version': 1}
    resolved = effective_activity_config('finger-count', legacy)
    assert resolved['capabilities'] == {'rounds': True}
    assert resolved['round_completes_on_success'] is True
    assert resolved['participation_evidence_events'] == ['round_result']
    assert 'capabilities' not in legacy  # read-time projection only

    explicit_false = effective_activity_config('finger-count', {
        **legacy, 'capabilities': {'rounds': False}, 'round_completes_on_success': False,
    })
    assert explicit_false['capabilities']['rounds'] is False
    assert explicit_false['round_completes_on_success'] is False
    assert 'participation_evidence_events' not in explicit_false

    assert 'capabilities' not in effective_activity_config('unregistered-activity', legacy)
    assert 'capabilities' not in effective_activity_config('finger-count', {
        **legacy, 'event_types': ['session_ended'],
    })


def test_personal_time_baseline_requires_five_valid_whole_round_samples():
    from backend.play_policy import personal_time_baseline_ms, should_emphasize_help
    assert personal_time_baseline_ms([12000, 15000, 20000, 23000]) is None
    assert personal_time_baseline_ms([12000, 15000, 20000, 23000, 90000]) == 20000
    assert personal_time_baseline_ms([12000, 15000, 20000, 24000, 30000, 90000]) == 22000
    assert personal_time_baseline_ms([0, None, 12000, 15000, 20000, 23000]) is None
    assert not should_emphasize_help(elapsed_ms=29999, baseline_ms=20000, consecutive_valid_errors=0)
    assert should_emphasize_help(elapsed_ms=30000, baseline_ms=20000, consecutive_valid_errors=0)
    assert should_emphasize_help(elapsed_ms=0, baseline_ms=None, consecutive_valid_errors=2)
    assert should_emphasize_help(elapsed_ms=40000, baseline_ms=20000, consecutive_valid_errors=0)
    from backend.play_policy import should_suggest_answer_reveal
    assert not should_suggest_answer_reveal(actual_hint_shown=False, post_hint_valid_errors=2)
    assert should_suggest_answer_reveal(actual_hint_shown=True, post_hint_valid_errors=2)
    assert not should_suggest_answer_reveal(actual_hint_shown=True, post_hint_valid_errors=0)
