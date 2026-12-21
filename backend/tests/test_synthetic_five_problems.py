"""Test the shared five-problem policy and the synthetic-only plan path."""
from uuid import uuid4

import pytest
from sqlalchemy import select

from backend.learning_validation import GAME_RULES, expected_answer
from backend.models import PlayEvent
from backend.phase01_models import items, rounds
from backend.phase01_repository import PlayExecutionRepository
from backend.play_orchestration import (FIVE_VERSION as VERSION, comparable_round as _choice_round,
                                        decide_five as evaluate)
from backend.tests import test_phase01_api as api_fixture


@pytest.fixture
def review():
    # Reuse the isolated FastAPI, authenticated teacher and official schema fixture.
    case = api_fixture.Phase01ApiTests()
    case.setUp()
    try:
        yield case
    finally:
        case.tearDown()


def play(case, day, chunks, *, slug='finger-count', hints=(), retries=(), invalid=(), reject_bad_answer=False,
         difficulty=None, raised_at=None):
    """One manual item played over one or more real institution leases."""
    prefix, rules, mode = GAME_RULES[slug]
    limit = sum(chunks)
    plan = {**case.payload, 'plan_id': str(uuid4()), 'local_date': f'2026-12-{day:02d}',
            'activities': [{'activity_version_id': case.versions[slug],
                            'configuration': {'adjustment_mode': 'manual', 'round_limit': limit}}]}
    if difficulty is not None:
        plan['activities'][0]['configuration']['synthetic_difficulty'] = difficulty
    created = case.client.post(case.base, json=plan, headers=case.auth)
    assert created.status_code == 201, created.text
    item_id = created.json()['items'][0]['id']
    index = 0
    for size in chunks:
        lease = case.client.post(f'/api/teacher/children/{case.player}/institution-play', json={}, headers=case.auth)
        assert lease.status_code in (200, 201)
        token = uuid4().hex + uuid4().hex
        started = case.client.post('/api/sessions', json={
            'activity_slug': slug, 'activity_version': '1.0.0', 'mode': mode,
            'client_session_id': str(uuid4()), 'session_token': token, 'player_id': case.player,
            'institution_play_token': lease.json()['institution_play_token'],
            'plan_id': plan['plan_id'], 'plan_item_id': item_id})
        assert started.status_code == 201, started.text
        url = '/api/sessions/' + started.json()['id'] + '/events'
        headers = {'Authorization': 'Bearer ' + token}
        sequence = 0

        def send(**payload):
            nonlocal sequence
            sequence += 1
            body = {'client_event_id': str(uuid4()), 'sequence': sequence,
                    'occurred_at': plan['local_date'] + 'T00:00:00Z', **payload}
            if payload.get('details', {}).get('recognition_error') is True:
                rejected = case.client.post(url, headers=headers, json=body)
                assert rejected.status_code == 422
                with case.app.state.database.session_factory() as db:
                    assert db.scalar(select(PlayEvent.id).where(
                        PlayEvent.client_event_id == body['client_event_id'])) is None
                body = {**body, 'client_event_id': str(uuid4()),
                        'details': {key: value for key, value in body['details'].items()
                                    if key != 'recognition_error'}}
            if reject_bad_answer and sequence == 1 and payload['event_type'] == 'round_result':
                malformed = {**body, 'client_event_id': str(uuid4()), 'success': False,
                             'details': {**body['details'], 'selected_answer': -999}}
                rejected = case.client.post(url, headers=headers, json=malformed)
                assert rejected.status_code == 422
                with case.app.state.database.session_factory() as db:
                    assert db.scalar(select(PlayEvent.id).where(
                        PlayEvent.client_event_id == malformed['client_event_id'])) is None
            result = case.client.post(url, headers=headers, json=body)
            assert result.status_code == 201, result.text
            if sequence == 1:
                again = case.client.post(url, headers=headers, json=body)
                assert again.status_code == 200 and again.json()['id'] == result.json()['id']

        for _ in range(size):
            level, problem_index = (2, 0) if index == raised_at else (1, index)
            answer, options = expected_answer(slug, level, problem_index)
            wrong = next(option for option in options if option != answer)
            for attempt, correct in enumerate([False, True] if index in retries else [True], 1):
                details = dict(problem_id=f'{prefix}-{level}-{problem_index}', level=level, rule_id=rules[level - 1],
                               used_hint=index in hints, touch_events=0, attempt_index=attempt,
                               selected_answer=answer if correct else wrong,
                               round_active_elapsed_ms=1000 + index * 100,
                               time_quality='client_monotonic_foreground',
                               duration_measure='visible_problem_attempt_interval')
                if index in invalid:
                    # The API rejects a contradictory recognized answer before
                    # persistence. A subsequent valid response remains eligible.
                    details['recognition_error'] = True
                send(event_type='round_result', round_index=index + 1, success=correct,
                     duration_ms=400, details=details)
            index += 1
        send(event_type='session_ended', details={})
    result = case.client.get(case.base + '/' + plan['local_date'], headers=case.auth).json()['items'][0]
    assert result['status'] == 'completed'
    assert result['round_progress'] == {'confirmed': limit, 'completed': limit, 'remaining': 0}
    assert result['configuration']['round_limit'] == limit
    if difficulty is None:
        assert 'review_decision' not in result['configuration']
    else:
        assert result['configuration']['review_decision']['policy_version'] == VERSION
    return item_id


def read(case, item_id, slug='finger-count', **overrides):
    with case.app.state.database.session_factory() as db:
        repo = PlayExecutionRepository(db)
        scope = dict(repo.plan_scope_for_item(item_id), player_id=case.player,
                     activity_version_id=case.versions[slug], level=1)
        return repo.completed_problem_window(**{**scope, **overrides})


def test_two_short_plans_are_not_five_distinct_questions(review):
    play(review, 11, [2])
    item_id = play(review, 12, [3])
    problems, quality = read(review, item_id)
    assert quality == 'scoped'
    assert [p.problem_id for p in problems] == ['count-1-2', 'count-1-1', 'count-1-0']
    assert evaluate((problems, quality), slug='finger-count', level=1)['reason'] == 'insufficient'
    with review.app.state.database.session_factory() as db:
        repo = PlayExecutionRepository(db)
        times = repo.independent_round_durations(player_id=review.player,
            activity_version_id=review.versions['finger-count'], level=1, **repo.plan_scope_for_item(item_id))
        assert len(times) == 5  # old API intentionally exposes durations, not unique prompts


def test_distinct_history_across_resumed_sessions_and_recent_plan(review):
    old = play(review, 11, [2, 3])
    window = read(review, old)
    assert len({p.session_id for p in window[0]}) == 2
    assert len({p.round_id for p in window[0]}) == len({p.event_id for p in window[0]}) == 5
    assert evaluate(window, slug='finger-count', level=1)['foreground_median_ms'] == 1200
    recent = play(review, 12, [2], hints={0})
    window = read(review, recent)
    assert len({p.session_id for p in window[0]}) == 2
    assert [p.problem_id for p in window[0]] == ['count-1-1', 'count-1-0', 'count-1-4', 'count-1-3', 'count-1-2']
    for bounds, ready in [(None, True), ((1, 1), True), ((1, 4), None), ((1, 4), False)]:
        held = evaluate(window, slug='finger-count', level=1, teacher_range=bounds, prerequisites=ready)
        assert held['proposed_level'] == 1 and held['reason'] == 'hold_for_bounds_or_prerequisites'
    proposal = evaluate(window, slug='finger-count', level=1, teacher_range=(1, 4), prerequisites=True)
    assert proposal == dict(version=VERSION, reason='consider_next_problem', proposed_level=2,
                            applied=False, independent=4, support=1, foreground_median_ms=None)
    with review.app.state.database.session_factory() as db:
        config = db.scalar(select(items.c.configuration).where(items.c.id == recent))
        assert config['round_limit'] == 2 and config['current_problem']['level'] == 1
        assert 'review_recommendation' not in config


def test_support_is_not_a_demotion_and_retry_is_not_an_extra_sample(review):
    item_id = play(review, 11, [3, 2], hints={0, 1, 3}, retries={0, 2, 3})
    window = read(review, item_id)
    recommendation = evaluate(window, slug='finger-count', level=1, teacher_range=(1, 4), prerequisites=True)
    assert len(window[0]) == 5
    assert recommendation['reason'] == 'prioritize_support'
    assert recommendation['independent'] == 1 and recommendation['support'] == 3
    assert recommendation['proposed_level'] == 1 and recommendation['applied'] is False


def test_scope_and_input_quality_guards(review):
    item_id = play(review, 11, [6], invalid={4}, reject_bad_answer=True)
    window = read(review, item_id)
    assert len(window[0]) == 5
    assert evaluate(window, level=1, slug='finger-count', teacher_range=(1, 4),
                    prerequisites=True)['reason'] == 'consider_next_problem'
    for mismatch in [dict(institution_id=str(uuid4())), dict(player_id=str(uuid4())),
                     dict(activity_version_id=str(uuid4())), dict(level=2), dict(slug='number-play')]:
        assert not read(review, item_id, **mismatch)[0]
    with pytest.raises(ValueError, match='synthetic'):
        read(review, item_id, data_origin='actual')
    for activity in ['rock-paper-scissors', 'imagination-expression']:
        assert read(review, item_id, slug=activity) == ([], 'unsupported')


def test_recent_five_and_ambiguous_observations_hold_level(review):
    item_id = play(review, 11, [3, 3], hints={0, 2}, retries={3})
    window = read(review, item_id)
    assert [p.problem_id for p in window[0]] == [f'count-1-{i}' for i in [5, 4, 3, 2, 1]]
    proposal = evaluate(window, slug='finger-count', level=1, teacher_range=(1, 4), prerequisites=True)
    assert proposal['independent'] == 3 and proposal['support'] == 1
    assert proposal['reason'] == 'mixed' and proposal['proposed_level'] == 1
    assert proposal['foreground_median_ms'] is None


def test_uncomparable_attempts_and_restored_retry():
    from types import SimpleNamespace
    answer, options = expected_answer('finger-count', 1, 0)
    details = dict(problem_id='count-1-0', level=1, attempt_index=1, rule_id='count-0-10',
                   selected_answer=answer, used_hint=False, touch_events=0)
    base = dict(event_type='round_result', round_index=1, ordinal=1, session_id='one',
                round_id='r', mode='COUNT', attempt_no=1, event_id='a', success=True)
    for invalid in [dict(problem_id=None), dict(level=None), dict(used_hint=None), dict(attempt_index=None),
                    dict(selected_answer=-999), dict(input_valid=False), dict(recognition_status='uncertain'),
                    dict(rule_id='number-order'), dict(help_stage='unknown')]:
        row = SimpleNamespace(**base, details={**details, **invalid})
        assert _choice_round('finger-count', 1, [row], False) is None
    first = SimpleNamespace(**{**base, 'success': False}, details={**details,
        'selected_answer': next(value for value in options if value != answer)})
    restored = SimpleNamespace(**{**base, 'attempt_no': 2, 'session_id': 'two', 'event_id': 'b'}, details=details)
    sample = _choice_round('finger-count', 1, [first, restored], False)
    assert not sample.independent and not sample.assisted and sample.foreground_ms is None
    assert _choice_round('finger-count', 1, [first, restored], True).assisted


@pytest.mark.parametrize('slug,unique', [('number-play', 5), ('pattern-order', 3), ('muk-jji-ppa', 3)])
def test_generator_cycles_do_not_inflate_evidence(review, slug, unique):
    item_id = play(review, 11, [3, 3], slug=slug)
    window = read(review, item_id, slug)
    assert len(window[0]) == unique
    assert evaluate(window, slug=slug, level=1)['proposed_level'] == 1


FIVE = {'policy_version': VERSION, 'teacher_range': [1, 2], 'prerequisite_rules': ['count-11-20']}


def test_confirmed_fifth_result_carries_over_to_sixth_problem(review):
    item_id = play(review, 13, [2, 4], hints={1}, invalid={4}, difficulty=FIVE, raised_at=5)
    with review.app.state.database.session_factory() as db:
        config = db.scalar(select(items.c.configuration).where(items.c.id == item_id))
        current = config['current_problem']
        decision = current['recommendation']
        assert current['level'] == 2 and current['problem_index'] == 0 and current['round_ordinal'] == 6
        assert decision['decision_id'] == current['decision_id']
        assert decision['source_event_id'] == current['source_event_id']
        assert decision['policy_validation']['accepted'] and decision['applied']
        assert decision['sample_problem_ids'] == [f'count-1-{i}' for i in reversed(range(5))]
        assert decision['independent'] == 4 and decision['support'] == 1
        assert decision['previous_level'] == 1 and decision['confirmed_level'] == 2
        assert db.get(PlayEvent, current['applied_event_id']).details['problem_id'] == 'count-2-0'
        assert config['decision_history'][-1] == current
        assert len(config['review_observations']) == 6
        assert len({db.get(PlayEvent, key).session_id for key in decision['sample_event_ids']}) == 2


def test_last_problem_keeps_proposal_without_creating_round(review):
    item_id = play(review, 13, [2, 3], hints={1}, difficulty=FIVE)
    with review.app.state.database.session_factory() as db:
        config = db.scalar(select(items.c.configuration).where(items.c.id == item_id))
        rec = config['review_recommendation']
        assert rec['level'] == 2 and rec['previous_level'] == 1
        assert rec['application_state'] == 'no_next_problem' and rec['applied'] is False
        assert 'target_round_id' not in rec
        assert config['current_problem']['level'] == 1
        assert PlayExecutionRepository(db).round_counts(item_id) == (5, False)


@pytest.mark.parametrize('options', [{**FIVE, 'teacher_range': [1, 1]}, {**FIVE, 'prerequisite_rules': []},
                                     {'policy_version': VERSION}])
def test_service_holds_if_teacher_bounds_or_prerequisite_missing(review, options):
    item_id = play(review, 13, [6], difficulty=options)
    with review.app.state.database.session_factory() as db:
        config = db.scalar(select(items.c.configuration).where(items.c.id == item_id))
        assert config['current_problem']['level'] == 1
        assert config['current_problem']['recommendation']['reason'] == 'hold_for_bounds_or_prerequisites'


def test_review_policy_cannot_be_injected_by_child_or_forged_decision(review):
    version = review.versions['finger-count']
    for invalid in [{'review_decision': {'purpose': 'synthetic_review'}},
                    {'synthetic_difficulty': {**FIVE, 'policy_version': 'unknown'}},
                    {'synthetic_difficulty': {**FIVE, 'teacher_range': [1, 5]}},
                    {'synthetic_difficulty': {**FIVE, 'prerequisite_rules': ['number-order']}}]:
        spec = {'activity_version_id': version, 'configuration': {
            'adjustment_mode': 'manual', 'round_limit': 6, **invalid}}
        result = review.client.post(review.base, json={**review.payload, 'activities': [spec]}, headers=review.auth)
        assert result.status_code == 422
    plan = review.client.post(review.base, json=review.payload, headers=review.auth).json()
    choice = {'activity_version_id': version, 'item_id': str(uuid4()),
              'configuration': {'adjustment_mode': 'manual', 'round_limit': 6, 'synthetic_difficulty': FIVE}}
    assert review.client.post(review.base + '/' + plan['id'] + '/choices',
                              json=choice, headers=review.auth).status_code == 403
