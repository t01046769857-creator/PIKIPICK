import unittest
from datetime import datetime
from unittest.mock import Mock, patch
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from backend.isolated_test_server import build_app
from backend.migrate import PHASE01_REVISION, apply_migrations, journal
from backend.models import (Activity, ActivityVersion, EnrolledChild, Institution,
                            InstitutionPlayLease, PlayEvent, PlaySession, PlaySessionContext,
                            TeacherAuthSession)
from backend.phase01_models import attempts, items, participation, plans, rounds
from backend.phase01_api import PlanRequest


class DailyTimePolicyValidationTests(unittest.TestCase):
    def test_completion_limit_is_shared_for_manual_and_synthetic_decisions(self):
        from backend.phase01_repository import plan_round_limit
        self.assertEqual(plan_round_limit({'round_limit': 4}), 4)
        self.assertEqual(plan_round_limit({'review_decision': {'purpose': 'synthetic_review', 'round_limit': 3}}), 3)
        self.assertIsNone(plan_round_limit({'review_decision': {'purpose': 'actual', 'round_limit': 3}}))
        self.assertIsNone(plan_round_limit({'round_limit': True}))
        self.assertIsNone(plan_round_limit({}))

    def test_automatic_mode_accepts_no_teacher_round_count(self):
        from backend.phase01_api import ActivitySpec
        activity_id = str(uuid4())
        spec = ActivitySpec.model_validate({'activity_version_id': activity_id,
                                            'configuration': {'adjustment_mode': 'auto'}})
        self.assertNotIn('round_limit', spec.configuration)
        with self.assertRaises(ValueError):
            ActivitySpec.model_validate({'activity_version_id': activity_id,
                'configuration': {'adjustment_mode': 'auto', 'round_limit': 3}})

    def test_actual_origin_auto_plan_is_rejected_without_transition(self):
        from types import SimpleNamespace
        from backend.phase01_repository import Phase01Conflict
        from backend.play_execution_service import start_planned_item

        db = Mock()
        db.execute.return_value.all.return_value = []
        with patch('backend.play_execution_service.PlayExecutionRepository') as repository_type:
            repo = repository_type.return_value
            repo.lock_plan.return_value = {'current_version': 1}
            repo.plan_revision.return_value = {'id': str(uuid4())}
            repo.lock_item.return_value = {'id': str(uuid4()), 'activity_version_id': str(uuid4()),
                'plan_version_id': str(uuid4()), 'status': 'pending',
                'configuration': {'adjustment_mode': 'auto'}}
            repo.session_link.return_value = None
            repo.prior_unfinished_item.return_value = None
            repo.active_item.return_value = None
            repo.active_session.return_value = None
            version = SimpleNamespace(activity_id=str(uuid4()), config={'capabilities': {'rounds': True}})
            repo.activity_version.return_value = version
            repo.activity.return_value = SimpleNamespace(slug='finger-count')

            with self.assertRaisesRegex(Phase01Conflict, 'only available for synthetic review'):
                start_planned_item(db, player_id=str(uuid4()), institution_id=str(uuid4()),
                    plan_id=str(uuid4()), item_id=str(uuid4()), session_id=str(uuid4()), data_origin='actual')

            repo.transition_item.assert_not_called()
            db.commit.assert_not_called()

    def test_two_item_time_policy_accepts_target_and_validated_allocations(self):
        request = PlanRequest.model_validate({
            'plan_id': str(uuid4()), 'local_date': '2026-12-15',
            'activities': [
                {'activity_version_id': str(uuid4()), 'configuration': {
                    'time_policy_version': '2.0.1', 'activity_budget_minutes': 6,
                    'daily_target_minutes': 12, 'daily_hard_limit_minutes': 15,
                    'include_tutorial_time': True,
                }},
                {'activity_version_id': str(uuid4()), 'configuration': {
                    'time_policy_version': '2.0.1', 'activity_budget_minutes': 6,
                    'daily_target_minutes': 12, 'daily_hard_limit_minutes': 15,
                    'include_tutorial_time': True,
                }},
            ], 'allowed_activity_version_ids': [], 'max_child_added': 0,
        })
        self.assertEqual(len(request.activities), 2)

    def test_recommended_time_target_is_not_an_elapsed_play_limit(self):
        from backend.phase01_api import ActivitySpec
        spec = ActivitySpec.model_validate({'activity_version_id': str(uuid4()), 'configuration': {
            'time_policy_version': '2.0.1', 'activity_budget_minutes': 6,
            'daily_target_minutes': 12, 'daily_time_semantics': 'recommended_target',
            'estimated_duration_ms': None, 'include_tutorial_time': True,
        }})
        self.assertEqual(spec.configuration['daily_time_semantics'], 'recommended_target')
        self.assertIsNone(spec.configuration['estimated_duration_ms'])
        legacy = ActivitySpec.model_validate({'activity_version_id': str(uuid4()), 'configuration': {
            'time_policy_version': '2.0.1', 'activity_budget_minutes': 6,
            'daily_target_minutes': 12, 'daily_hard_limit_minutes': 15,
            'include_tutorial_time': True,
        }})
        self.assertEqual(legacy.configuration['daily_hard_limit_minutes'], 15)
        with self.assertRaises(ValueError):
            ActivitySpec.model_validate({'activity_version_id': str(uuid4()), 'configuration': {
                'time_policy_version': '2.0.1', 'activity_budget_minutes': 6,
                'daily_target_minutes': 12, 'daily_time_semantics': 'forced_stop',
                'include_tutorial_time': True,
            }})

    def test_timed_plan_rejects_budget_overflow_and_missing_second_activity(self):
        payload = {
            'plan_id': str(uuid4()), 'local_date': '2026-12-15',
            'activities': [
                {'activity_version_id': str(uuid4()), 'configuration': {
                    'time_policy_version': '2.0.1', 'activity_budget_minutes': 8,
                    'daily_target_minutes': 12, 'daily_hard_limit_minutes': 15,
                    'include_tutorial_time': True,
                }},
                {'activity_version_id': str(uuid4()), 'configuration': {
                    'time_policy_version': '2.0.1', 'activity_budget_minutes': 6,
                    'daily_target_minutes': 12, 'daily_hard_limit_minutes': 15,
                    'include_tutorial_time': True,
                }},
            ], 'allowed_activity_version_ids': [], 'max_child_added': 0,
        }
        with self.assertRaises(ValueError):
            PlanRequest.model_validate(payload)
        payload['activities'].pop()
        with self.assertRaises(ValueError):
            PlanRequest.model_validate(payload)


class Phase01CompatibilityTests(unittest.TestCase):
    def test_existing_api_remains_available_before_phase01_migration(self):
        app = build_app(review_scenario=True)
        player = '20000000-0000-4000-8000-000000000001'
        with TestClient(app) as client:
            login = client.post('/api/teacher/auth/login', json={
                'email': 'teacher.fixture@example.invalid', 'password': 'safe-test-password'})
            headers = {'Authorization': 'Bearer ' + login.json()['access_token']}
            self.assertEqual(client.get('/api/activities').status_code, 200)
            self.assertFalse(client.get('/api/v1/daily/readiness', headers=headers).json()['ready'])
            self.assertEqual(client.get(f'/api/v1/daily/children/{player}/plans/2026-12-14', headers=headers).status_code, 503)


class Phase01ApiTests(unittest.TestCase):
    def setUp(self):
        self.app = build_app(review_scenario=True)
        with patch.dict('os.environ', {'PIKIPICK_ENV': '', 'DB_TARGET_ENV': ''}):
            apply_migrations(self.app.state.database.require_engine(), include_phase01=True)
        with self.app.state.database.session_factory() as db:
            self.versions = dict(db.execute(select(Activity.slug, ActivityVersion.id).join(ActivityVersion)).all())
        self.client = TestClient(self.app)
        self.client.__enter__()
        login = self.client.post('/api/teacher/auth/login', json={
            'email': 'teacher.fixture@example.invalid', 'password': 'safe-test-password'})
        self.auth = {'Authorization': 'Bearer ' + login.json()['access_token']}
        self.player = '20000000-0000-4000-8000-000000000001'
        self.base = f'/api/v1/daily/children/{self.player}/plans'
        self.plan_id = str(uuid4())
        self.payload = {'plan_id': self.plan_id, 'local_date': '2026-12-14',
            'activities': [{'activity_version_id': self.versions['rock-paper-scissors'],
                            'configuration': {'review_rounds': 2}}],
            'allowed_activity_version_ids': [self.versions['finger-count']], 'max_child_added': 1}

    def tearDown(self):
        self.client.__exit__(None, None, None)

    def test_teacher_logout_revokes_only_the_presented_auth_session(self):
        lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play',
            json={}, headers=self.auth)
        self.assertEqual(lease.status_code, 200, lease.text)
        logout = self.client.post('/api/teacher/auth/logout', headers=self.auth)
        self.assertEqual(logout.status_code, 204)
        self.assertEqual(self.client.get('/api/teacher/me', headers=self.auth).status_code, 401)
        self.assertEqual(self.client.post('/api/teacher/auth/logout', headers=self.auth).status_code, 204)
        with self.app.state.database.session_factory() as db:
            self.assertIsNone(db.scalar(select(TeacherAuthSession.id)))
            stored_lease = db.scalar(select(InstitutionPlayLease).where(
                InstitutionPlayLease.player_id == self.player))
            self.assertIsNotNone(stored_lease)
            self.assertEqual(stored_lease.status, 'active')

    def test_atomic_planned_start_rolls_back_and_retry_returns_same_session(self):
        from backend.phase01_models import item_sessions
        plan_payload = {**self.payload, 'activities': [{'activity_version_id': self.versions['finger-count'],
            'configuration': {'adjustment_mode': 'manual', 'round_limit': 2}}]}
        plan = self.client.post(self.base, json=plan_payload, headers=self.auth).json()
        item_id = plan['items'][0]['id']
        lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play', json={}, headers=self.auth).json()
        client_id, token = str(uuid4()), uuid4().hex + uuid4().hex
        request = {'activity_slug': 'finger-count', 'activity_version': '1.0.0', 'client_session_id': client_id,
            'player_id': self.player, 'session_token': token, 'mode': 'COUNT',
            'institution_play_token': lease['institution_play_token'], 'plan_id': self.plan_id, 'plan_item_id': str(uuid4())}
        denied = self.client.post('/api/sessions', json=request)
        self.assertEqual(denied.status_code, 409, denied.text)
        with self.app.state.database.session_factory() as db:
            self.assertIsNone(db.scalar(select(PlaySession).where(PlaySession.client_session_id == client_id)))
            self.assertEqual(db.execute(select(items.c.status).where(items.c.id == item_id)).scalar_one(), 'pending')
        request['plan_item_id'] = item_id
        started = self.client.post('/api/sessions', json=request)
        self.assertEqual(started.status_code, 201, started.text)
        retried = self.client.post('/api/sessions', json=request)
        self.assertEqual(retried.status_code, 200, retried.text)
        self.assertEqual(retried.json()['id'], started.json()['id'])
        self.assertEqual(retried.json()['configuration']['first_problem'], started.json()['configuration']['first_problem'])
        with self.app.state.database.session_factory() as db:
            self.assertEqual(len(db.execute(select(item_sessions).where(item_sessions.c.item_id == item_id)).all()), 1)
            self.assertEqual(len(db.execute(select(rounds).where(rounds.c.item_id == item_id)).all()), 1)
            self.assertEqual(db.scalars(select(PlayEvent).where(PlayEvent.session_id == started.json()['id'])).all(), [])

    def test_legacy_teacher_round_limit_recovers_as_manual_and_confirms_first_problem(self):
        legacy_config = {'modes': ['COUNT'], 'event_types': ['round_result', 'session_ended'],
                         'details_schema_version': 1}
        with self.app.state.database.session_factory() as db:
            version = db.get(ActivityVersion, self.versions['finger-count'])
            version.config = legacy_config
            db.commit()
        catalog = self.client.get('/api/activities').json()['activities']
        finger = next(activity for activity in catalog if activity['slug'] == 'finger-count')
        self.assertEqual(finger['versions'][0]['config']['capabilities'], {'rounds': True})
        self.assertTrue(finger['versions'][0]['config']['round_completes_on_success'])
        self.assertEqual(finger['versions'][0]['config']['participation_evidence_events'], ['round_result'])

        plan_id = str(uuid4())
        plan_payload = {**self.payload, 'plan_id': plan_id,
            'activities': [{'activity_version_id': self.versions['finger-count'],
                'configuration': {'round_limit': 1}}]}
        plan = self.client.post(self.base, json=plan_payload, headers=self.auth)
        self.assertEqual(plan.status_code, 201, plan.text)
        item = plan.json()['items'][0]
        lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play',
            json={}, headers=self.auth)
        self.assertEqual(lease.status_code, 200, lease.text)
        token = uuid4().hex + uuid4().hex
        started = self.client.post('/api/sessions', json={
            'activity_slug': 'finger-count', 'activity_version': '1.0.0',
            'client_session_id': str(uuid4()), 'player_id': self.player,
            'session_token': token, 'mode': 'COUNT',
            'institution_play_token': lease.json()['institution_play_token'],
            'plan_id': plan_id, 'plan_item_id': item['id'],
        })
        self.assertEqual(started.status_code, 201, started.text)
        configuration = started.json()['configuration']
        self.assertEqual(configuration['adjustment_mode'], 'manual')
        self.assertEqual(configuration['round_limit'], 1)
        self.assertEqual(configuration['first_problem']['level'], 1)
        self.assertEqual(configuration['first_problem']['problem_index'], 0)
        self.assertEqual(configuration['first_problem']['round_ordinal'], 1)
        with self.app.state.database.session_factory() as db:
            stored = db.execute(select(items.c.configuration).where(items.c.id == item['id'])).scalar_one()
            self.assertEqual(stored['adjustment_mode'], 'manual')
            self.assertEqual(stored['first_problem'], configuration['first_problem'])
            self.assertEqual(db.scalars(select(PlayEvent).where(PlayEvent.session_id == started.json()['id'])).all(), [])

    def test_last_valid_answer_completes_first_item_and_preserves_next(self):
        from backend.learning_validation import expected_answer
        legacy_config = {'event_types': ['round_result', 'session_ended'], 'details_schema_version': 1}
        with self.app.state.database.session_factory() as db:
            for slug in ('finger-count', 'number-play'):
                version = db.get(ActivityVersion, self.versions[slug])
                version.config = {**legacy_config,
                    'modes': ['COUNT' if slug == 'finger-count' else 'ADD']}
            db.commit()
        payload = {**self.payload, 'activities': [
            {'activity_version_id': self.versions['finger-count'],
             'configuration': {'adjustment_mode': 'manual', 'round_limit': 1}},
            {'activity_version_id': self.versions['number-play'],
             'configuration': {'adjustment_mode': 'manual', 'round_limit': 2}}]}
        created = self.client.post(self.base, json=payload, headers=self.auth)
        self.assertEqual(created.status_code, 201, created.text)
        first, second = created.json()['items']
        lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play', json={}, headers=self.auth).json()
        token = uuid4().hex + uuid4().hex
        started = self.client.post('/api/sessions', json={'activity_slug': 'finger-count',
            'activity_version': '1.0.0', 'client_session_id': str(uuid4()), 'player_id': self.player,
            'session_token': token, 'mode': 'COUNT', 'institution_play_token': lease['institution_play_token'],
            'plan_id': self.plan_id, 'plan_item_id': first['id']})
        self.assertEqual(started.status_code, 201, started.text)
        session_id = started.json()['id']
        answer, _ = expected_answer('finger-count', 1, 0)
        event = {'client_event_id': str(uuid4()), 'sequence': 1, 'event_type': 'round_result', 'round_index': 1,
            'success': True, 'occurred_at': '2026-12-14T00:00:00Z', 'details': {
                'problem_id': 'count-1-0', 'level': 1, 'rule_id': 'count-0-10', 'attempt_index': 1,
                'used_hint': False, 'touch_events': 0, 'selected_answer': answer}}
        url = f'/api/sessions/{session_id}/events'
        headers = {'Authorization': 'Bearer ' + token}
        contradictory = {**event, 'client_event_id': str(uuid4()),
                         'details': {**event['details'], 'recognition_error': True}}
        rejected = self.client.post(url, headers=headers, json=contradictory)
        self.assertEqual(rejected.status_code, 422, rejected.text)
        privacy_violation = {**event, 'client_event_id': str(uuid4()),
                             'details': {**event['details'], 'child_name': 'not-stored'}}
        self.assertEqual(self.client.post(url, headers=headers, json=privacy_violation).status_code, 422)
        with self.app.state.database.session_factory() as db:
            self.assertIsNone(db.scalar(select(PlayEvent).where(
                PlayEvent.client_event_id == contradictory['client_event_id'])))
        result = self.client.post(url, headers=headers, json=event)
        self.assertEqual(result.status_code, 201, result.text)
        retried = self.client.post(url, headers=headers, json=event)
        self.assertEqual(retried.status_code, 200, retried.text)
        self.assertEqual(result.json()['id'], retried.json()['id'])
        read = self.client.get(f'{self.base}/2026-12-14',
            headers={'X-Institution-Play-Token': lease['institution_play_token']})
        self.assertEqual(read.status_code, 200, read.text)
        self.assertEqual([item['status'] for item in read.json()['items']], ['completed', 'pending'])
        self.assertEqual(read.json()['items'][0]['round_progress'], {'confirmed': 1, 'completed': 1, 'remaining': 0})
        self.assertIsNone(read.json()['items'][1]['round_progress'])
        with self.app.state.database.session_factory() as db:
            states = db.execute(select(items.c.id, items.c.status).where(
                items.c.id.in_([first['id'], second['id']]))).all()
            self.assertEqual(dict(states), {first['id']: 'completed', second['id']: 'pending'})
            rows = db.execute(select(rounds.c.ordinal, rounds.c.state).where(rounds.c.item_id == first['id'])).all()
            self.assertEqual(rows, [(1, 'completed')])
            self.assertEqual(len(db.scalars(select(PlayEvent).where(PlayEvent.session_id == session_id)).all()), 1)

    def test_completed_planned_session_handoff_is_scoped_retryable_and_starts_next_item(self):
        from backend.learning_validation import expected_answer
        from backend.models import InstitutionPlayLease, PlaySessionContext
        from backend.phase01_models import item_sessions
        from backend.main import hash_token

        payload = {**self.payload, 'activities': [
            {'activity_version_id': self.versions['finger-count'],
             'configuration': {'adjustment_mode': 'manual', 'round_limit': 1}},
            {'activity_version_id': self.versions['number-play'],
             'configuration': {'adjustment_mode': 'manual', 'round_limit': 1}}]}
        plan = self.client.post(self.base, json=payload, headers=self.auth)
        self.assertEqual(plan.status_code, 201, plan.text)
        first, second = plan.json()['items']
        lease_response = self.client.post(f'/api/teacher/children/{self.player}/institution-play',
            json={}, headers=self.auth)
        self.assertEqual(lease_response.status_code, 200, lease_response.text)
        # A TiDB DATETIME(0) column must not round up the next lease's deadline.
        self.assertNotIn('.', lease_response.json()['expires_at'])
        original_lease_token = lease_response.json()['institution_play_token']
        original_session_token = uuid4().hex + uuid4().hex
        started = self.client.post('/api/sessions', json={
            'activity_slug': 'finger-count', 'activity_version': '1.0.0',
            'client_session_id': str(uuid4()), 'player_id': self.player,
            'session_token': original_session_token, 'mode': 'COUNT',
            'institution_play_token': original_lease_token, 'plan_id': self.plan_id,
            'plan_item_id': first['id']})
        self.assertEqual(started.status_code, 201, started.text)
        answer, _ = expected_answer('finger-count', 1, 0)
        event = {'client_event_id': str(uuid4()), 'sequence': 1, 'event_type': 'round_result',
            'round_index': 1, 'success': True, 'occurred_at': '2026-12-14T00:00:00Z',
            'details': {'problem_id': 'count-1-0', 'level': 1, 'rule_id': 'count-0-10',
                'attempt_index': 1, 'used_hint': False, 'touch_events': 0, 'selected_answer': answer}}
        result = self.client.post(f"/api/sessions/{started.json()['id']}/events",
            headers={'Authorization': f'Bearer {original_session_token}'}, json=event)
        self.assertEqual(result.status_code, 201, result.text)

        request_id = str(uuid4())
        handoff_url = f"/api/sessions/{started.json()['id']}/handoff"
        headers = {'Authorization': f'Bearer {original_session_token}',
                   'X-Institution-Play-Token': original_lease_token}
        rollback_token = 'D' * 43
        rollback_body = {'request_id': str(uuid4()), 'next_lease_token': rollback_token}
        with patch('backend.reward_service.reconcile_rewards', side_effect=RuntimeError('injected handoff rollback')):
            with self.assertRaisesRegex(RuntimeError, 'injected handoff rollback'):
                self.client.post(handoff_url, headers=headers, json=rollback_body)
        with self.app.state.database.session_factory() as db:
            prior_context = db.get(PlaySessionContext, started.json()['id'])
            prior_session = db.get(PlaySession, started.json()['id'])
            prior_lease = db.get(InstitutionPlayLease, prior_context.institution_lease_id)
            self.assertEqual((prior_session.status, prior_lease.status), ('active', 'claimed'))
            self.assertEqual(len(db.scalars(select(PlayEvent).where(
                PlayEvent.session_id == started.json()['id'], PlayEvent.event_type == 'session_ended')).all()), 0)
            target_config = db.execute(select(items.c.configuration).where(items.c.id == second['id'])).scalar_one()
            self.assertNotIn('_institution_handoff_grant', target_config)
            self.assertIsNone(db.scalar(select(InstitutionPlayLease.id).where(
                InstitutionPlayLease.token_hash == hash_token(rollback_token))))

        next_token = 'A' * 43
        handoff_body = {'request_id': request_id, 'next_lease_token': next_token}
        handed = self.client.post(handoff_url, headers=headers, json=handoff_body)
        self.assertEqual(handed.status_code, 200, handed.text)
        self.assertEqual(handed.json()['next_item']['id'], second['id'])
        self.assertEqual(handed.json()['institution_play_token'], next_token)
        recovered = self.client.post(handoff_url, headers=headers, json=handoff_body)
        self.assertEqual(recovered.status_code, 200, recovered.text)
        self.assertTrue(recovered.json()['recovered'])
        self.assertEqual(recovered.json()['institution_play_token'], next_token)
        mismatch = self.client.post(handoff_url, headers=headers,
            json={'request_id': request_id, 'next_lease_token': 'C' * 43})
        self.assertEqual(mismatch.status_code, 409, mismatch.text)

        with self.app.state.database.session_factory() as db:
            old_context = db.get(PlaySessionContext, started.json()['id'])
            old_session = db.get(PlaySession, started.json()['id'])
            old_lease = db.get(InstitutionPlayLease, old_context.institution_lease_id)
            self.assertEqual((old_session.status, old_lease.status), ('completed', 'ended'))
            self.assertEqual(db.scalars(select(InstitutionPlayLease).where(
                InstitutionPlayLease.token_hash == hash_token(next_token))).one().status, 'active')
            self.assertEqual(len(db.scalars(select(PlayEvent).where(
                PlayEvent.session_id == started.json()['id'], PlayEvent.event_type == 'session_ended')).all()), 1)

        wrong_item = self.client.post('/api/sessions', json={
            'activity_slug': 'finger-count', 'activity_version': '1.0.0', 'client_session_id': str(uuid4()),
            'player_id': self.player, 'session_token': uuid4().hex + uuid4().hex, 'mode': 'COUNT',
            'institution_play_token': next_token, 'plan_id': self.plan_id, 'plan_item_id': first['id']})
        self.assertEqual(wrong_item.status_code, 403, wrong_item.text)
        unplanned = self.client.post('/api/sessions', json={
            'activity_slug': 'number-play', 'activity_version': '1.0.0', 'client_session_id': str(uuid4()),
            'player_id': self.player, 'session_token': uuid4().hex + uuid4().hex, 'mode': 'ADD',
            'institution_play_token': next_token})
        self.assertEqual(unplanned.status_code, 403, unplanned.text)

        next_session = self.client.post('/api/sessions', json={
            'activity_slug': 'number-play', 'activity_version': '1.0.0',
            'client_session_id': str(uuid4()), 'player_id': self.player,
            'session_token': uuid4().hex + uuid4().hex, 'mode': 'ADD',
            'institution_play_token': next_token, 'plan_id': self.plan_id, 'plan_item_id': second['id']})
        self.assertEqual(next_session.status_code, 201, next_session.text)
        with self.app.state.database.session_factory() as db:
            linked = db.execute(select(item_sessions.c.item_id).where(
                item_sessions.c.session_id == next_session.json()['id'])).scalar_one()
            self.assertEqual(linked, second['id'])

    def test_handoff_rejects_incomplete_activity_and_does_not_end_session(self):
        from backend.models import InstitutionPlayLease
        payload = {**self.payload, 'activities': [
            {'activity_version_id': self.versions['finger-count'],
             'configuration': {'adjustment_mode': 'manual', 'round_limit': 2}},
            {'activity_version_id': self.versions['number-play'],
             'configuration': {'adjustment_mode': 'manual', 'round_limit': 1}}]}
        plan = self.client.post(self.base, json=payload, headers=self.auth).json()
        lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play',
            json={}, headers=self.auth).json()
        session_token = uuid4().hex + uuid4().hex
        session = self.client.post('/api/sessions', json={'activity_slug': 'finger-count',
            'activity_version': '1.0.0', 'client_session_id': str(uuid4()), 'player_id': self.player,
            'session_token': session_token, 'mode': 'COUNT', 'institution_play_token': lease['institution_play_token'],
            'plan_id': self.plan_id, 'plan_item_id': plan['items'][0]['id']}).json()
        response = self.client.post(f"/api/sessions/{session['id']}/handoff",
            headers={'Authorization': f'Bearer {session_token}',
                     'X-Institution-Play-Token': lease['institution_play_token']},
            json={'request_id': str(uuid4()), 'next_lease_token': 'B' * 43})
        self.assertEqual(response.status_code, 409, response.text)
        with self.app.state.database.session_factory() as db:
            current = db.get(PlaySession, session['id'])
            self.assertEqual(current.status, 'active')
            self.assertEqual(len(db.scalars(select(InstitutionPlayLease).where(
                InstitutionPlayLease.status == 'claimed')).all()), 1)
            self.assertEqual(len(db.scalars(select(InstitutionPlayLease).where(
                InstitutionPlayLease.status == 'ended')).all()), 0)

    def test_final_planned_item_handoff_ends_without_creating_another_lease(self):
        from backend.learning_validation import expected_answer
        from backend.models import InstitutionPlayLease, PlaySessionContext

        payload = {**self.payload, 'activities': [{'activity_version_id': self.versions['finger-count'],
            'configuration': {'adjustment_mode': 'manual', 'round_limit': 1}}]}
        plan = self.client.post(self.base, json=payload, headers=self.auth)
        self.assertEqual(plan.status_code, 201, plan.text)
        item = plan.json()['items'][0]
        lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play', json={}, headers=self.auth).json()
        session_token = uuid4().hex + uuid4().hex
        session = self.client.post('/api/sessions', json={'activity_slug': 'finger-count',
            'activity_version': '1.0.0', 'client_session_id': str(uuid4()), 'player_id': self.player,
            'session_token': session_token, 'mode': 'COUNT', 'institution_play_token': lease['institution_play_token'],
            'plan_id': self.plan_id, 'plan_item_id': item['id']})
        self.assertEqual(session.status_code, 201, session.text)
        answer, _ = expected_answer('finger-count', 1, 0)
        event = self.client.post(f"/api/sessions/{session.json()['id']}/events",
            headers={'Authorization': f'Bearer {session_token}'}, json={
                'client_event_id': str(uuid4()), 'sequence': 1, 'event_type': 'round_result', 'round_index': 1,
                'success': True, 'occurred_at': '2026-12-14T00:00:00Z',
                'details': {'problem_id': 'count-1-0', 'level': 1, 'rule_id': 'count-0-10',
                    'attempt_index': 1, 'used_hint': False, 'touch_events': 0, 'selected_answer': answer}})
        self.assertEqual(event.status_code, 201, event.text)
        handoff_url = f"/api/sessions/{session.json()['id']}/handoff"
        headers = {'Authorization': f'Bearer {session_token}',
                   'X-Institution-Play-Token': lease['institution_play_token']}
        body = {'request_id': str(uuid4()), 'next_lease_token': 'D' * 43}
        completed = self.client.post(handoff_url, headers=headers, json=body)
        self.assertEqual(completed.status_code, 200, completed.text)
        self.assertIsNone(completed.json()['next_item'])
        self.assertIsNone(completed.json()['institution_play_token'])
        recovered = self.client.post(handoff_url, headers=headers, json=body)
        self.assertEqual(recovered.status_code, 200, recovered.text)
        self.assertTrue(recovered.json()['recovered'])
        with self.app.state.database.session_factory() as db:
            context = db.get(PlaySessionContext, session.json()['id'])
            self.assertEqual(db.get(PlaySession, session.json()['id']).status, 'completed')
            self.assertEqual(db.get(InstitutionPlayLease, context.institution_lease_id).status, 'ended')
            self.assertEqual(len(db.scalars(select(InstitutionPlayLease)).all()), 1)

    def test_confirmed_target_controls_review_and_manual_progression(self):
        from backend.learning_validation import expected_answer
        from backend.phase01_repository import plan_round_limit
        for mode, target, day in [('auto', 4, '2026-12-14'), ('manual', 2, '2026-12-15'),
                                  ('manual', 4, '2026-12-16')]:
            with self.subTest(mode=mode, target=target):
                # Each plan uses a distinct date and client identities.
                plan_id = str(uuid4())
                configuration = {'adjustment_mode': mode}
                if mode == 'manual':
                    configuration['round_limit'] = target
                payload = {**self.payload, 'plan_id': plan_id,
                    'local_date': day,
                    'activities': [{'activity_version_id': self.versions['finger-count'], 'configuration': configuration}]}
                response = self.client.post(self.base, json=payload, headers=self.auth)
                self.assertEqual(response.status_code, 201, response.text)
                item_id = response.json()['items'][0]['id']
                lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play', json={}, headers=self.auth).json()
                token = uuid4().hex + uuid4().hex
                session = self.client.post('/api/sessions', json={'activity_slug': 'finger-count',
                    'activity_version': '1.0.0', 'client_session_id': str(uuid4()), 'player_id': self.player,
                    'session_token': token, 'mode': 'COUNT', 'institution_play_token': lease['institution_play_token']}).json()
                started = self.client.post(f'{self.base}/{plan_id}/items/{item_id}/start',
                    headers={'X-Institution-Play-Token': lease['institution_play_token']}, json={'session_id': session['id']})
                self.assertEqual(started.status_code, 200, started.text)
                problem = started.json()['configuration']['first_problem']
                for sequence in range(1, target + 1):
                    level, index = problem['level'], problem['problem_index']
                    answer, _ = expected_answer('finger-count', level, index)
                    rule = ('count-0-10', 'count-11-20', 'count-21-30', 'count-31-50')[level - 1]
                    event = {'client_event_id': str(uuid4()), 'sequence': sequence, 'event_type': 'round_result',
                        'round_index': sequence, 'success': True, 'occurred_at': '2026-12-14T00:00:00Z',
                        'details': {'problem_id': f'count-{level}-{index}', 'level': level, 'rule_id': rule,
                            'attempt_index': 1, 'used_hint': False, 'touch_events': 0, 'selected_answer': answer}}
                    url = f"/api/sessions/{session['id']}/events"
                    headers = {'Authorization': 'Bearer ' + token}
                    result = self.client.post(url, headers=headers, json=event)
                    self.assertEqual(result.status_code, 201, result.text)
                    retry = self.client.post(url, headers=headers, json=event)
                    self.assertEqual(retry.status_code, 200, retry.text)
                    progress = self.client.get(f'{self.base}/{day}',
                        headers={'X-Institution-Play-Token': lease['institution_play_token']})
                    self.assertEqual(progress.status_code, 200, progress.text)
                    self.assertEqual(progress.json()['items'][0]['round_progress'],
                        {'confirmed': target, 'completed': sequence, 'remaining': target - sequence})
                    with self.app.state.database.session_factory() as db:
                        config = db.execute(select(items.c.configuration).where(items.c.id == item_id)).scalar_one()
                        self.assertEqual(plan_round_limit(config), target)
                        if sequence >= 2:
                            self.assertTrue(any(entry.get('applied_event_id') == result.json()['id']
                                                for entry in config.get('decision_history', [])))
                        if mode == 'auto' and sequence == 3:
                            self.assertEqual(config['review_recommendation']['round_limit'], 3)
                        if sequence < target:
                            problem = config['current_problem']
                            self.assertEqual(problem['round_ordinal'], sequence + 1)
                        else:
                            self.assertEqual(db.execute(select(items.c.status).where(items.c.id == item_id)).scalar_one(), 'completed')
                            recorded_rounds = db.execute(select(rounds.c.ordinal, rounds.c.state)
                                .where(rounds.c.item_id == item_id).order_by(rounds.c.ordinal)).all()
                            self.assertEqual(recorded_rounds, [(number, 'completed') for number in range(1, target + 1)])
                end = self.client.post(f"/api/sessions/{session['id']}/events", headers=headers, json={
                    'client_event_id': str(uuid4()), 'sequence': target + 1, 'event_type': 'session_ended',
                    'occurred_at': '2026-12-14T00:00:01Z', 'details': {}})
                self.assertEqual(end.status_code, 201, end.text)
                with self.app.state.database.session_factory() as db:
                    self.assertEqual(db.execute(select(items.c.status).where(items.c.id == item_id)).scalar_one(), 'completed')

    def test_synthetic_auto_cold_start_is_persisted_on_real_start_api(self):
        payload = {**self.payload, 'activities': [{'activity_version_id': self.versions['rock-paper-scissors'],
                                                   'configuration': {'adjustment_mode': 'auto'}}]}
        plan = self.client.post(self.base, json=payload, headers=self.auth).json()
        lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play',
                                 json={}, headers=self.auth).json()
        session = self.client.post('/api/sessions', json={
            'activity_slug': 'rock-paper-scissors', 'activity_version': '1.0.0',
            'client_session_id': str(uuid4()), 'player_id': self.player,
            'session_token': uuid4().hex + uuid4().hex, 'mode': 'WIN',
            'institution_play_token': lease['institution_play_token']}).json()
        url = f"{self.base}/{self.plan_id}/items/{plan['items'][0]['id']}/start"
        headers = {'X-Institution-Play-Token': lease['institution_play_token']}
        started = self.client.post(url, headers=headers, json={'session_id': session['id']})
        self.assertEqual(started.status_code, 200, started.text)
        decision = started.json()['configuration']['review_decision']
        self.assertEqual((decision['purpose'], decision['reason'], decision['initial_level']),
                         ('synthetic_review', 'cold_start_unassessed', 1))
        self.assertLessEqual(decision['min_rounds'], decision['round_limit'])
        self.assertLessEqual(decision['round_limit'], decision['max_rounds'])
        again = self.client.post(url, headers=headers, json={'session_id': session['id']})
        self.assertEqual(again.json()['configuration']['review_decision'], decision)

    def test_synthetic_help_stages_are_derived_from_valid_round_events_and_persisted(self):
        from backend.learning_validation import expected_answer
        payload = {**self.payload, 'activities': [{'activity_version_id': self.versions['finger-count'],
            'configuration': {'adjustment_mode': 'auto'}}]}
        plan = self.client.post(self.base, json=payload, headers=self.auth).json()
        item = plan['items'][0]
        lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play', json={}, headers=self.auth).json()
        session_token = uuid4().hex + uuid4().hex
        session = self.client.post('/api/sessions', json={'activity_slug': 'finger-count',
            'activity_version': '1.0.0', 'client_session_id': str(uuid4()), 'player_id': self.player,
            'session_token': session_token, 'mode': 'COUNT',
            'institution_play_token': lease['institution_play_token'], 'plan_id': self.plan_id,
            'plan_item_id': item['id']}).json()
        first_problem = session['configuration']['first_problem']
        answer, options = expected_answer('finger-count', first_problem['level'], first_problem['problem_index'])
        wrong = next(value for value in options if value != answer)
        headers = {'Authorization': f'Bearer {session_token}'}
        for attempt in (1, 2):
            result = self.client.post(f"/api/sessions/{session['id']}/events", headers=headers, json={
                'client_event_id': str(uuid4()), 'sequence': attempt, 'event_type': 'round_result',
                'round_index': 1, 'success': False, 'occurred_at': '2026-12-14T00:00:00Z',
                'details': {'problem_id': f"count-{first_problem['level']}-{first_problem['problem_index']}",
                    'level': first_problem['level'], 'rule_id': 'count-0-10',
                    'attempt_index': attempt, 'used_hint': False, 'touch_events': 0, 'selected_answer': wrong}})
            self.assertEqual(result.status_code, 201, result.text)
        for attempt in (3, 4):
            result = self.client.post(f"/api/sessions/{session['id']}/events", headers=headers, json={
                'client_event_id': str(uuid4()), 'sequence': attempt, 'event_type': 'round_result',
                'round_index': 1, 'success': False, 'occurred_at': '2026-12-14T00:00:00Z',
                'details': {'problem_id': 'count-1-0', 'level': 1, 'rule_id': 'count-0-10',
                    'attempt_index': attempt, 'used_hint': True, 'help_stage': 'hint',
                    'touch_events': 0, 'selected_answer': wrong}})
            self.assertEqual(result.status_code, 201, result.text)
        read = self.client.get(f"{self.base}/2026-12-14", headers={
            'X-Institution-Play-Token': lease['institution_play_token']})
        self.assertEqual(read.status_code, 200, read.text)
        help_state = read.json()['items'][0]['configuration']['first_problem']['help_state']
        self.assertEqual(help_state['consecutive_valid_errors'], 4)
        self.assertTrue(help_state['actual_hint_shown'])
        self.assertEqual(help_state['post_hint_valid_errors'], 2)
        self.assertTrue(help_state['hint_emphasis_due'])
        self.assertTrue(help_state['answer_reveal_suggested'])

    def test_planned_counting_first_problem_is_created_before_any_event(self):
        payload = {**self.payload, 'activities': [{'activity_version_id': self.versions['finger-count'],
                                                   'configuration': {'adjustment_mode': 'auto'}}]}
        plan = self.client.post(self.base, json=payload, headers=self.auth).json()
        lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play', json={}, headers=self.auth).json()
        token = uuid4().hex + uuid4().hex
        session = self.client.post('/api/sessions', json={
            'activity_slug': 'finger-count', 'activity_version': '1.0.0', 'client_session_id': str(uuid4()),
            'player_id': self.player, 'session_token': token, 'mode': 'COUNT',
            'institution_play_token': lease['institution_play_token']}).json()
        item_id = plan['items'][0]['id']
        url = f'{self.base}/{self.plan_id}/items/{item_id}/start'
        child_auth = {'X-Institution-Play-Token': lease['institution_play_token']}
        started = self.client.post(url, headers=child_auth, json={'session_id': session['id']})
        self.assertEqual(started.status_code, 200, started.text)
        problem = started.json()['configuration']['first_problem']
        self.assertEqual((problem['level'], problem['problem_index'], problem['round_ordinal']), (1, 0, 1))
        self.assertTrue(problem['decision_id'])
        self.assertEqual(problem['policy_version'], 'review-2026-12-15')
        self.assertFalse(problem['applied'])
        self.assertEqual(problem['time_policy_version'], 'synthetic-personal-time-1')
        self.assertEqual(problem['personal_time_sample_count'], 0)
        self.assertIsNone(problem['personal_time_baseline_ms'])
        again = self.client.post(url, headers=child_auth, json={'session_id': session['id']})
        self.assertEqual(again.json()['configuration']['first_problem'], problem)
        with self.app.state.database.session_factory() as db:
            self.assertEqual(len(db.execute(select(rounds).where(rounds.c.item_id == item_id)).all()), 1)
            self.assertEqual(db.scalars(select(PlayEvent).where(PlayEvent.session_id == session['id'])).all(), [])
        from backend.learning_validation import expected_answer
        wrong_answer, _ = expected_answer('finger-count', 1, 1)
        wrong = self.client.post(f"/api/sessions/{session['id']}/events",
            headers={'Authorization': 'Bearer ' + token}, json={
                'client_event_id': str(uuid4()), 'sequence': 1, 'event_type': 'round_result',
                'round_index': 1, 'success': True, 'occurred_at': '2026-12-14T00:00:00Z',
                'details': {'problem_id': 'count-1-1', 'level': 1, 'rule_id': 'count-0-10',
                            'attempt_index': 1, 'used_hint': False, 'touch_events': 0, 'selected_answer': wrong_answer}})
        self.assertEqual(wrong.status_code, 409, wrong.text)
        answer, _ = expected_answer('finger-count', 1, 0)
        event = self.client.post(f"/api/sessions/{session['id']}/events",
            headers={'Authorization': 'Bearer ' + token}, json={
                'client_event_id': str(uuid4()), 'sequence': 1, 'event_type': 'round_result',
                'round_index': problem['round_ordinal'], 'success': True,
                'occurred_at': '2026-12-14T00:00:00Z',
                'details': {'problem_id': 'count-1-0', 'level': 1, 'rule_id': 'count-0-10',
                            'attempt_index': 1, 'used_hint': False, 'touch_events': 0, 'selected_answer': answer}})
        self.assertEqual(event.status_code, 201, event.text)
        with self.app.state.database.session_factory() as db:
            stored = db.execute(select(rounds).where(rounds.c.id == problem['round_id'])).mappings().one()
            self.assertEqual(stored['state'], 'completed')
            self.assertEqual(len(db.execute(select(attempts).where(attempts.c.round_id == problem['round_id'])).all()), 1)
            configuration = db.execute(select(items.c.configuration).where(items.c.id == item_id)).scalar_one()
            next_problem = configuration['current_problem']
            self.assertTrue(configuration['first_problem']['applied'])
            self.assertEqual(configuration['first_problem']['applied_event_id'], event.json()['id'])
            self.assertEqual(configuration['review_recommendation']['policy_validation'],
                             {'accepted': True, 'reason': 'accepted'})
            self.assertEqual((next_problem['round_ordinal'], next_problem['level'], next_problem['problem_index']), (2, 1, 1))
            self.assertEqual(next_problem['source_event_id'], event.json()['id'])
            self.assertFalse(next_problem['applied'])
            self.assertEqual(db.execute(select(rounds.c.state).where(rounds.c.id == next_problem['round_id'])).scalar_one(), 'open')
        second = self.client.post(f"/api/sessions/{session['id']}/events",
            headers={'Authorization': 'Bearer ' + token}, json={
                'client_event_id': str(uuid4()), 'sequence': 2, 'event_type': 'round_result',
                'round_index': 2, 'success': True, 'occurred_at': '2026-12-14T00:00:01Z',
                'details': {'problem_id': 'count-1-1', 'level': 1, 'rule_id': 'count-0-10',
                            'attempt_index': 1, 'used_hint': False, 'touch_events': 0, 'selected_answer': wrong_answer}})
        self.assertEqual(second.status_code, 201, second.text)
        with self.app.state.database.session_factory() as db:
            configuration = db.execute(select(items.c.configuration).where(items.c.id == item_id)).scalar_one()
            self.assertEqual(configuration['decision_history'][0]['decision_id'], next_problem['decision_id'])
            self.assertEqual(configuration['decision_history'][0]['applied_event_id'], second.json()['id'])
            self.assertEqual(configuration['current_problem']['round_ordinal'], 3)

    def test_plan_version_choices_access_and_institution_history(self):
        self.assertEqual(self.client.post(self.base, json=self.payload).status_code, 401)
        created = self.client.post(self.base, json=self.payload, headers=self.auth)
        self.assertEqual(created.status_code, 201, created.text)
        self.assertEqual(created.json()['data_origin'], 'synthetic')
        self.assertEqual(self.client.post(self.base, json=self.payload, headers=self.auth).json()['id'], self.plan_id)
        self.assertEqual(self.client.post(self.base, json={**self.payload, 'max_child_added': 2}, headers=self.auth).status_code, 409)
        lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play', json={}, headers=self.auth)
        child_auth = {'X-Institution-Play-Token': lease.json()['institution_play_token']}
        self.assertEqual(self.client.get(self.base + '/2026-12-14', headers=child_auth).status_code, 200)
        choice = {'item_id': str(uuid4()), 'activity_version_id': self.versions['finger-count'], 'configuration': {}}
        choices = f'{self.base}/{self.plan_id}/choices'
        self.assertEqual(self.client.post(choices, json=choice, headers=child_auth).status_code, 200)
        self.assertEqual(self.client.post(choices, json=choice, headers=child_auth).status_code, 200)
        self.assertEqual(self.client.post(choices, json={**choice, 'item_id': str(uuid4())}, headers=child_auth).status_code, 409)
        self.assertEqual(self.client.put(f'{self.base}/{self.plan_id}', json={**self.payload, 'expected_version': 1}, headers=self.auth).status_code, 409)
        self.assertEqual(self.client.post(f'{choices}/{choice["item_id"]}/cancel', headers=child_auth).json()['status'], 'cancelled')
        revised = self.client.put(f'{self.base}/{self.plan_id}', json={**self.payload, 'expected_version': 1}, headers=self.auth)
        self.assertEqual(revised.status_code, 200, revised.text)
        self.assertEqual(revised.json()['version'], 2)
        self.assertEqual(self.client.put(f'{self.base}/{self.plan_id}', json={**self.payload, 'expected_version': 1}, headers=self.auth).status_code, 409)
        with self.app.state.database.session_factory.begin() as db:
            new_institution = Institution(name='Other institution')
            db.add(new_institution)
            db.flush()
            enrolled = db.scalar(select(EnrolledChild).where(EnrolledChild.player_id == self.player))
            enrolled.institution_id = new_institution.id
        self.assertEqual(self.client.get(self.base + '/2026-12-14', headers=child_auth).status_code, 403)
        self.assertEqual(self.client.get(self.base + '/2026-12-14', headers=self.auth).status_code, 403)

    def test_contract_rejects_invalid_input_and_other_children(self):
        invalid = {**self.payload, 'max_child_added': -1}
        self.assertEqual(self.client.post(self.base, json=invalid, headers=self.auth).status_code, 422)
        # Provenance is owned by the server profile, not by a teacher request.
        invalid = {**self.payload, 'data_origin': 'actual'}
        self.assertEqual(self.client.post(self.base, json=invalid, headers=self.auth).status_code, 422)
        invalid = {**self.payload, 'allowed_activity_version_ids': [str(uuid4())]}
        self.assertEqual(self.client.post(self.base, json=invalid, headers=self.auth).status_code, 409)
        invalid = {**self.payload, 'activities': [{'activity_version_id': self.versions['rock-paper-scissors'],
                                                   'configuration': {'round_limit': 0}}]}
        self.assertEqual(self.client.post(self.base, json=invalid, headers=self.auth).status_code, 422)
        created = self.client.post(self.base, json=self.payload, headers=self.auth)
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()['data_origin'], 'synthetic')
        with self.assertRaises(IntegrityError):
            with self.app.state.database.session_factory.begin() as db:
                db.execute(plans.update().where(plans.c.id == self.plan_id).values(data_origin='invented'))
        other = '20000000-0000-4000-8000-000000000002'
        other_url = f'/api/v1/daily/children/{other}/plans/2026-12-14'
        self.assertEqual(self.client.get(other_url, headers=self.auth).status_code, 404)
        self.assertIn('/api/v1/daily/children/{player_id}/plans', self.app.openapi()['paths'])

    def test_readiness_requires_teacher_and_confirms_complete_phase01_schema(self):
        self.assertEqual(self.client.get('/api/v1/daily/readiness').status_code, 401)
        response = self.client.get('/api/v1/daily/readiness', headers=self.auth)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {'ready': True, 'missing_tables': [], 'migration_recorded': True})
        with self.app.state.database.session_factory.begin() as db:
            db.execute(journal.update().where(journal.c.version == PHASE01_REVISION).values(schema_hash='mismatch'))
        inconsistent = self.client.get('/api/v1/daily/readiness', headers=self.auth)
        self.assertFalse(inconsistent.json()['ready'])
        self.assertFalse(inconsistent.json()['migration_recorded'])

    def test_resumed_session_retains_round_attempts_and_guidance(self):
        payload = {**self.payload, 'activities': [{'activity_version_id': self.versions['rock-paper-scissors'],
                                                  'configuration': {'round_limit': 1}}]}
        plan = self.client.post(self.base, json=payload, headers=self.auth).json()
        item_url = f'{self.base}/{self.plan_id}/items/{plan["items"][0]["id"]}'
        round_id = str(uuid4())
        round_url = f'{item_url}/rounds/{round_id}'

        def start_session():
            lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play', json={}, headers=self.auth).json()
            token = uuid4().hex + uuid4().hex
            created = self.client.post('/api/sessions', json={'activity_slug': 'rock-paper-scissors',
                'activity_version': '1.0.0', 'client_session_id': str(uuid4()), 'player_id': self.player,
                'session_token': token, 'mode': 'WIN', 'institution_play_token': lease['institution_play_token']})
            self.assertEqual(created.status_code, 201, created.text)
            session_id = created.json()['id']
            child_auth = {'X-Institution-Play-Token': lease['institution_play_token']}
            start = self.client.post(item_url + '/start', json={'session_id': session_id}, headers=child_auth)
            self.assertEqual(start.status_code, 200, start.text)
            return session_id, token, child_auth

        def record(session_id, token, success, used_hint=False):
            session_auth = {'Authorization': 'Bearer ' + token}
            response = self.client.post(f'/api/sessions/{session_id}/events', headers=session_auth, json={
                'client_event_id': str(uuid4()), 'sequence': 1, 'event_type': 'round_result', 'round_index': 1,
                'success': success, 'occurred_at': '2026-12-14T00:00:00Z',
                'details': {'mode': 'WIN', 'player': 'ROCK', 'opponent': 'SCISSORS' if success else 'ROCK',
                            'used_hint': used_hint}})
            self.assertEqual(response.status_code, 201, response.text)
            return response.json()['id']

        def end(session_id, token):
            result = self.client.post(f'/api/sessions/{session_id}/events', headers={'Authorization': 'Bearer ' + token}, json={
                'client_event_id': str(uuid4()), 'sequence': 2, 'event_type': 'session_ended',
                'occurred_at': '2026-12-14T00:00:01Z', 'details': {}})
            self.assertEqual(result.status_code, 201, result.text)

        session, token, child_auth = start_session()
        created = self.client.post(item_url + '/rounds', headers=child_auth, json={'round_id': round_id, 'ordinal': 1})
        self.assertEqual(created.status_code, 200, created.text)
        event = record(session, token, False)
        attempt = {'attempt_id': str(uuid4()), 'event_id': event, 'attempt_no': 1}
        self.assertEqual(self.client.post(round_url + '/attempts', json=attempt, headers=self.auth).json()['attempt_count'], 1)
        self.assertEqual(self.client.post(round_url + '/attempts', json=attempt, headers=self.auth).json()['attempt_count'], 1)
        self.assertEqual(self.client.post(round_url + '/attempts', json={**attempt, 'attempt_id': str(uuid4()), 'attempt_no': 2}, headers=self.auth).status_code, 409)
        self.assertEqual(self.client.post(item_url + '/transition/pause', headers=self.auth).status_code, 409)
        end(session, token)
        self.assertEqual(self.client.get(self.base + '/2026-12-14', headers=child_auth).status_code, 401)
        self.assertEqual(self.client.post(item_url + '/transition/pause', headers=self.auth).json()['status'], 'paused')
        session2, token2, _ = start_session()
        event2 = record(session2, token2, True, used_hint=True)
        result = self.client.post(round_url + '/attempts', headers=self.auth,
            json={'attempt_id': str(uuid4()), 'event_id': event2, 'attempt_no': 2})
        self.assertEqual((result.json()['attempt_count'], result.json()['first_result'], result.json()['last_result']), (2, False, True))
        self.assertEqual(self.client.post(round_url + '/complete', headers=self.auth).json()['state'], 'completed')
        end(session2, token2)
        self.assertEqual(self.client.post(item_url + '/transition/complete', headers=self.auth).json()['status'], 'completed')
        self.assertEqual(self.client.post(item_url + '/transition/complete', headers=self.auth).json()['status'], 'completed')
        observation = self.client.get(round_url + '/observation', headers=self.auth)
        self.assertEqual(observation.status_code, 200, observation.text)
        self.assertEqual((observation.json()['logical_round_id'], observation.json()['attempt_count'],
                          observation.json()['first_result'], observation.json()['last_result']), (round_id, 2, False, True))
        self.assertTrue(observation.json()['help_used'])
        self.assertEqual(self.client.get(round_url + '/observation').status_code, 401)
        event_path = f'/api/v1/daily/children/{self.player}/participation/{event2}'
        self.assertEqual(self.client.post(event_path, headers=self.auth).status_code, 200)
        self.assertEqual(self.client.post(event_path, headers=self.auth).status_code, 200)
        guidance = f'/api/v1/daily/children/{self.player}/guidance'
        evidence = {'client_event_id': str(uuid4()), 'feature': 'rps', 'version': '1', 'kind': 'tutorial_completed'}
        self.assertEqual(self.client.post(guidance + '/events', json=evidence, headers=self.auth).status_code, 200)
        self.assertEqual(self.client.post(guidance + '/events', json=evidence, headers=self.auth).status_code, 200)
        summary = self.client.get(guidance + '/rps/1', headers=self.auth).json()
        self.assertEqual((summary['participation_days'], summary['tutorial_completed'], summary['guidance_level']), (1, True, 'full'))
        for day in range(1, 8):
            with self.app.state.database.session_factory.begin() as db:
                db.get(PlayEvent, event2).received_at = datetime(2026, 1, day, 12)
            self.assertEqual(self.client.post(event_path, headers=self.auth).status_code, 200)
        summary = self.client.get(guidance + '/rps/1', headers=self.auth).json()
        self.assertEqual((summary['participation_days'], summary['guidance_level']), (8, 'on_demand'))
        self.assertEqual(self.client.get(guidance + '/rps/2', headers=self.auth).json()['guidance_level'], 'full')

    def test_expression_participation_uses_declared_save_event_without_rounds(self):
        payload = {**self.payload, 'activities': [{'activity_version_id': self.versions['imagination-expression'],
                                                  'configuration': {}}]}
        plan = self.client.post(self.base, json=payload, headers=self.auth).json()
        item_url = f'{self.base}/{self.plan_id}/items/{plan["items"][0]["id"]}'
        lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play', json={}, headers=self.auth).json()
        child_auth = {'X-Institution-Play-Token': lease['institution_play_token']}
        session_token = uuid4().hex + uuid4().hex
        created = self.client.post('/api/sessions', json={
            'activity_slug': 'imagination-expression', 'activity_version': '1.0.0',
            'client_session_id': str(uuid4()), 'player_id': self.player,
            'session_token': session_token, 'mode': 'CREATE',
            'institution_play_token': lease['institution_play_token']})
        self.assertEqual(created.status_code, 201, created.text)
        session = created.json()
        self.assertEqual(self.client.post(item_url + '/start', json={'session_id': session['id']},
                                          headers=child_auth).status_code, 200)
        event = self.client.post(f'/api/sessions/{session["id"]}/events',
            headers={'Authorization': 'Bearer ' + session_token}, json={
                'client_event_id': str(uuid4()), 'sequence': 1, 'event_type': 'creative_work_saved',
                'occurred_at': '2026-12-14T00:00:00Z',
                'details': {'activity_id': 'number-paint', 'work_id': 'work-1', 'revision': 0, 'status': 'draft'}})
        self.assertEqual(event.status_code, 201, event.text)
        with self.app.state.database.session_factory() as db:
            participation_rows = db.execute(select(participation).where(
                participation.c.player_id == self.player)).mappings().all()
            self.assertEqual(len(participation_rows), 1)
            self.assertEqual(participation_rows[0]['source_event_id'], event.json()['id'])
        with self.app.state.database.session_factory() as db:
            saved = db.get(PlayEvent, event.json()['id'])
            context = db.get(PlaySessionContext, session['id'])
            version = db.get(ActivityVersion, db.get(PlaySession, session['id']).activity_version_id)
            self.assertEqual((saved.event_type, context.environment, version.config['participation_evidence_events']),
                             ('creative_work_saved', 'INSTITUTION', ['creative_work_saved', 'creative_work_completed']))
        path = f'/api/v1/daily/children/{self.player}/participation/{event.json()["id"]}'
        self.assertEqual(self.client.post(path, headers=self.auth).status_code, 200)
        self.assertEqual(self.client.post(path, headers=self.auth).status_code, 200)
        completed = self.client.post(f'/api/sessions/{session["id"]}/events',
            headers={'Authorization': 'Bearer ' + session_token}, json={
                'client_event_id': str(uuid4()), 'sequence': 2, 'event_type': 'creative_work_completed',
                'occurred_at': '2026-12-14T00:00:01Z',
                'details': {'activity_id': 'number-paint', 'work_id': 'work-1', 'revision': 1, 'status': 'completed'}})
        self.assertEqual(completed.status_code, 201, completed.text)
        with self.app.state.database.session_factory() as db:
            self.assertEqual(db.execute(select(items.c.status).where(items.c.id == plan['items'][0]['id'])).scalar_one(), 'completed')
        complete_path = f'/api/v1/daily/children/{self.player}/participation/{completed.json()["id"]}'
        self.assertEqual(self.client.post(complete_path, headers=self.auth).status_code, 200)
        self.assertEqual(self.client.get(f'{self.base}/{payload["local_date"]}', headers=self.auth).status_code, 200)
        with self.app.state.database.session_factory() as db:
            row = db.execute(select(plans.c.data_origin).where(plans.c.id == self.plan_id)).scalar_one()
            self.assertEqual(row, 'synthetic')

    def test_play_events_automatically_sync_plan_rounds_across_session_resume(self):
        payload = {**self.payload, 'activities': [{'activity_version_id': self.versions['rock-paper-scissors'],
                                                  'configuration': {'round_limit': 1}}]}
        plan = self.client.post(self.base, json=payload, headers=self.auth).json()
        item = plan['items'][0]
        item_url = f'{self.base}/{self.plan_id}/items/{item["id"]}'

        def start_session():
            lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play',
                                     json={}, headers=self.auth).json()
            token = uuid4().hex + uuid4().hex
            session = self.client.post('/api/sessions', json={
                'activity_slug': 'rock-paper-scissors', 'activity_version': '1.0.0',
                'client_session_id': str(uuid4()), 'player_id': self.player,
                'session_token': token, 'mode': 'WIN',
                'institution_play_token': lease['institution_play_token']}).json()
            linked = self.client.post(item_url + '/start', json={'session_id': session['id']},
                                      headers={'X-Institution-Play-Token': lease['institution_play_token']})
            self.assertEqual(linked.status_code, 200, linked.text)
            return session['id'], token

        def send(session_id, token, sequence, event_type, success=None):
            event = {'client_event_id': str(uuid4()), 'sequence': sequence, 'event_type': event_type,
                     'occurred_at': '2026-12-14T00:00:00Z', 'details': {}}
            if event_type == 'round_result':
                event.update(round_index=1, success=success,
                             details={'mode': 'WIN', 'player': 'ROCK', 'opponent': 'SCISSORS' if success else 'PAPER'})
            response = self.client.post(f'/api/sessions/{session_id}/events',
                headers={'Authorization': 'Bearer ' + token}, json=event)
            self.assertIn(response.status_code, (201, 200), response.text)
            return event, response

        session_id, token = start_session()
        from backend.phase01_repository import Phase01Conflict
        from backend.reward_models import PlayerBadge
        rejected_id = str(uuid4())
        rejected = {'client_event_id': rejected_id, 'sequence': 1, 'event_type': 'round_result',
                    'occurred_at': '2026-12-14T00:00:00Z', 'round_index': 1, 'success': True,
                    'details': {'mode': 'WIN', 'player': 'ROCK', 'opponent': 'SCISSORS'}}
        with patch('backend.play_execution_service.sync_play_event_to_plan', side_effect=Phase01Conflict('forced failure')):
            failed = self.client.post(f'/api/sessions/{session_id}/events',
                                      headers={'Authorization': 'Bearer ' + token}, json=rejected)
        self.assertEqual(failed.status_code, 409)
        with self.app.state.database.session_factory() as db:
            self.assertIsNone(db.scalar(select(PlayEvent).where(PlayEvent.client_event_id == rejected_id)))
            self.assertEqual(db.scalar(select(participation.c.local_date).where(
                participation.c.player_id == self.player)), None)
            self.assertEqual(db.scalars(select(PlayerBadge).where(PlayerBadge.player_id == self.player)).all(), [])
            self.assertEqual(db.execute(select(items.c.status).where(items.c.id == item['id'])).scalar_one(), 'in_progress')
        first_event, first_response = send(session_id, token, 1, 'round_result', False)
        self.assertEqual(first_response.status_code, 201)
        duplicate = self.client.post(f'/api/sessions/{session_id}/events',
            headers={'Authorization': 'Bearer ' + token}, json=first_event)
        self.assertEqual(duplicate.status_code, 200, duplicate.text)
        send(session_id, token, 2, 'session_ended')
        self.assertEqual(self.client.get(self.base + '/2026-12-14', headers=self.auth).json()['items'][0]['status'], 'paused')

        resumed_id, resumed_token = start_session()
        _, final_response = send(resumed_id, resumed_token, 1, 'round_result', True)
        self.assertEqual(final_response.status_code, 201, final_response.text)
        send(resumed_id, resumed_token, 2, 'session_ended')
        with self.app.state.database.session_factory() as db:
            round_rows = db.execute(select(rounds).where(rounds.c.item_id == item['id'])).mappings().all()
            attempt_rows = db.execute(select(attempts).where(attempts.c.round_id == round_rows[0]['id'])).mappings().all()
        self.assertEqual([(row['ordinal'], row['state']) for row in round_rows], [(1, 'completed')])
        self.assertEqual([row['attempt_no'] for row in attempt_rows], [1, 2])
        self.assertEqual(self.client.get(self.base + '/2026-12-14', headers=self.auth).json()['items'][0]['status'], 'completed')
        dashboard = self.client.get(f'/api/teacher/children/{self.player}/dashboard', headers=self.auth)
        self.assertEqual(dashboard.status_code, 200, dashboard.text)
        self.assertEqual(dashboard.json()['summary']['participations'], 2)
        self.assertEqual(dashboard.json()['summary']['attempts'], 2)
        self.assertEqual(dashboard.json()['summary']['target_choices'], 1)
        self.assertEqual(dashboard.json()['summary']['target_misses'], 1)

    def test_two_activity_plan_exposes_next_item_only_after_current_item_completes(self):
        payload = {**self.payload, 'activities': [
            {'activity_version_id': self.versions['rock-paper-scissors'], 'configuration': {'round_limit': 1}},
            {'activity_version_id': self.versions['finger-count'], 'configuration': {'round_limit': 1}},
        ]}
        created = self.client.post(self.base, json=payload, headers=self.auth)
        self.assertEqual(created.status_code, 201, created.text)
        ordered_items = created.json()['items']
        self.assertEqual([item['position'] for item in ordered_items], [0, 1])
        self.assertEqual([item['status'] for item in ordered_items], ['pending', 'pending'])

        lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play',
                                 json={}, headers=self.auth).json()
        token = uuid4().hex + uuid4().hex
        session = self.client.post('/api/sessions', json={
            'activity_slug': 'rock-paper-scissors', 'activity_version': '1.0.0',
            'client_session_id': str(uuid4()), 'player_id': self.player, 'session_token': token,
            'mode': 'WIN', 'institution_play_token': lease['institution_play_token']})
        self.assertEqual(session.status_code, 201, session.text)
        child_auth = {'X-Institution-Play-Token': lease['institution_play_token']}
        self.assertEqual(self.client.post(
            f"{self.base}/{self.plan_id}/items/{ordered_items[0]['id']}/start",
            json={'session_id': session.json()['id']}, headers=child_auth).status_code, 200)
        event_headers = {'Authorization': f"Bearer {token}"}
        for sequence, (player_gesture, opponent, success) in enumerate(
                (('ROCK', 'SCISSORS', True),), start=1):
            event = self.client.post(f"/api/sessions/{session.json()['id']}/events",
                headers=event_headers, json={
                    'client_event_id': str(uuid4()), 'sequence': sequence,
                    'event_type': 'round_result', 'round_index': sequence, 'success': success,
                    'occurred_at': '2026-12-14T00:00:00Z',
                    'details': {'mode': 'WIN', 'player': player_gesture, 'opponent': opponent}})
            self.assertEqual(event.status_code, 201, event.text)
        after_round = self.client.get(self.base + '/2026-12-14', headers=self.auth).json()['items']
        self.assertEqual(after_round[0]['status'], 'completed')
        self.assertEqual(after_round[0]['round_progress'], {
            'confirmed': 1, 'completed': 1, 'remaining': 0})
        self.assertEqual(after_round[1]['status'], 'pending')
        self.assertIsNone(after_round[1]['round_progress'])
        end_event = {'client_event_id': str(uuid4()), 'sequence': 2,
                     'event_type': 'session_ended', 'occurred_at': '2026-12-14T00:00:01Z', 'details': {}}
        ended = self.client.post(f"/api/sessions/{session.json()['id']}/events",
                                 headers=event_headers, json=end_event)
        self.assertEqual(ended.status_code, 201, ended.text)
        retried = self.client.post(f"/api/sessions/{session.json()['id']}/events",
                                   headers=event_headers, json=end_event)
        self.assertEqual(retried.status_code, 200, retried.text)
        self.assertEqual(retried.json()['id'], ended.json()['id'])
        self.assertEqual(retried.json()['reward_delta']['awarded_badges'], [])
        altered = self.client.post(f"/api/sessions/{session.json()['id']}/events",
                                   headers=event_headers, json={**end_event, 'sequence': 3})
        self.assertEqual(altered.status_code, 401)

        refreshed = self.client.get(self.base + '/2026-12-14', headers=self.auth).json()['items']
        self.assertEqual([item['status'] for item in refreshed], ['completed', 'pending'])
        self.assertEqual([item['activity_version_id'] for item in refreshed], [
            self.versions['rock-paper-scissors'], self.versions['finger-count']])
        dashboard = self.client.get(f'/api/teacher/children/{self.player}/dashboard', headers=self.auth)
        self.assertEqual(dashboard.status_code, 200, dashboard.text)
        self.assertEqual(dashboard.json()['summary']['participations'], 1)
        self.assertEqual(dashboard.json()['summary']['attempts'], 1)
        self.assertEqual(dashboard.json()['summary']['target_choices'], 1)
        self.assertEqual(dashboard.json()['summary']['target_misses'], 0)

    def test_planned_support_is_persisted_idempotently_and_shares_the_session_event_sequence(self):
        from backend.learning_validation import expected_answer
        from backend.models import PlayEvent

        plan = self.client.post(self.base, headers=self.auth, json={**self.payload, 'activities': [
            {'activity_version_id': self.versions['finger-count'],
             'configuration': {'adjustment_mode': 'manual', 'round_limit': 1}},
        ]})
        self.assertEqual(plan.status_code, 201, plan.text)
        item = plan.json()['items'][0]
        lease = self.client.post(f'/api/teacher/children/{self.player}/institution-play',
                                 headers=self.auth, json={}).json()
        institution_headers = {'X-Institution-Play-Token': lease['institution_play_token']}
        session_token = uuid4().hex + uuid4().hex
        started = self.client.post('/api/sessions', json={
            'activity_slug': 'finger-count', 'activity_version': '1.0.0',
            'client_session_id': str(uuid4()), 'player_id': self.player,
            'session_token': session_token, 'mode': 'COUNT',
            'institution_play_token': lease['institution_play_token'],
            'plan_id': self.plan_id, 'plan_item_id': item['id'],
        })
        self.assertEqual(started.status_code, 201, started.text)
        first = started.json()['configuration']['first_problem']
        support_url = (f"{self.base}/{self.plan_id}/items/{item['id']}/rounds/"
                       f"{first['round_id']}/support")
        support_payload = {'client_event_id': str(uuid4()), 'kind': 'hint_shown',
                           'active_elapsed_ms': 3210}
        support = self.client.post(support_url, headers=institution_headers, json=support_payload)
        self.assertEqual(support.status_code, 200, support.text)
        self.assertEqual(support.json(), {
            'client_event_id': support_payload['client_event_id'], 'sequence': 1,
            'round_id': first['round_id'], 'recorded': True,
        })
        replay = self.client.post(support_url, headers=institution_headers, json=support_payload)
        self.assertEqual(replay.status_code, 200, replay.text)
        self.assertEqual(replay.json()['sequence'], support.json()['sequence'])
        conflict = self.client.post(support_url, headers=institution_headers,
            json={**support_payload, 'kind': 'hint_closed'})
        self.assertEqual(conflict.status_code, 409, conflict.text)

        plan_read = self.client.get(self.base + '/2026-12-14', headers=institution_headers)
        self.assertEqual(plan_read.status_code, 200, plan_read.text)
        confirmed_help = plan_read.json()['items'][0]['configuration']['first_problem']['help_state']
        self.assertTrue(confirmed_help['help_requested'])
        self.assertTrue(confirmed_help['actual_hint_shown'])
        self.assertTrue(confirmed_help['hint_open'])
        self.assertEqual(confirmed_help['active_elapsed_ms'], 3210)
        self.assertEqual(confirmed_help['time_quality'], 'client_monotonic_foreground')

        answer, _ = expected_answer('finger-count', first['level'], first['problem_index'])
        result = self.client.post(f"/api/sessions/{started.json()['id']}/events",
            headers={'Authorization': f'Bearer {session_token}'}, json={
                'client_event_id': str(uuid4()), 'sequence': 2,
                'event_type': 'round_result', 'round_index': 1, 'success': True,
                'occurred_at': '2026-12-14T00:00:01Z',
                'details': {'problem_id': f"count-{first['level']}-{first['problem_index']}",
                    'level': first['level'], 'rule_id': 'count-0-10', 'attempt_index': 1,
                    'used_hint': True, 'help_stage': 'hint', 'touch_events': 0,
                    'selected_answer': answer, 'round_active_elapsed_ms': 4200,
                    'time_quality': 'client_monotonic_foreground',
                    'duration_measure': 'visible_problem_attempt_interval'},
            })
        self.assertEqual(result.status_code, 201, result.text)
        with self.app.state.database.session_factory() as db:
            rows = db.scalars(select(PlayEvent).where(
                PlayEvent.session_id == started.json()['id']).order_by(PlayEvent.sequence)).all()
            self.assertEqual([(row.sequence, row.event_type) for row in rows], [
                (1, 'support_interaction'), (2, 'round_result')])
            self.assertEqual(rows[0].duration_ms, None)
            self.assertEqual(rows[0].success, None)
        dashboard = self.client.get(f'/api/teacher/children/{self.player}/dashboard', headers=self.auth)
        self.assertEqual(dashboard.status_code, 200, dashboard.text)
        evidence = dashboard.json()['execution_evidence']
        self.assertTrue(evidence['available'])
        self.assertEqual(len(evidence['items']), 1)
        item_evidence = evidence['items'][0]
        self.assertEqual(item_evidence['data_origin'], 'synthetic')
        self.assertEqual(item_evidence['confirmed_rounds'], 1)
        self.assertEqual(item_evidence['completed_rounds'], 1)
        self.assertEqual(item_evidence['remaining_rounds'], 0)
        self.assertEqual(item_evidence['attempt_count'], 1)
        self.assertEqual(item_evidence['independent_attempt_count'], 0)
        self.assertEqual(item_evidence['help_assisted_attempt_count'], 1)
        self.assertEqual(item_evidence['unclassified_attempt_count'], 0)
        self.assertEqual(item_evidence['hint_round_count'], 1)
        self.assertEqual(item_evidence['support_event_count'], 1)
        self.assertEqual(item_evidence['round_active_elapsed_ms'], 4200)
        self.assertIsNone(item_evidence['attempt_interval_ms_total'])
