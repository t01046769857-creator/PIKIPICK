import unittest
from datetime import date, datetime
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.exc import IntegrityError
from backend.daily_play_schema import apply_isolated_daily_schema, plans, items
from backend.isolated_test_server import build_app
from backend.models import Player, PlayEvent
from fastapi.testclient import TestClient


class DailyPlaySchemaTests(unittest.TestCase):
    def test_lifecycle_preserves_sessions_retries_and_plan_order(self):
        from uuid import uuid4
        app = build_app(reward_scenario=True, production_profile=True, review_scenario=True, daily_review=True)
        player = '20000000-0000-4000-8000-000000000001'
        with TestClient(app) as client:
            login = client.post('/api/teacher/auth/login', json={'email': 'teacher.fixture@example.invalid', 'password': 'safe-test-password'})
            headers = {'Authorization': 'Bearer ' + login.json()['access_token']}
            base = f'/api/__isolated/daily/children/{player}/plans'
            plan_response = client.post(base, headers=headers, json={'local_date': '2026-12-14',
                'max_child_added': 0, 'allowed_activities': [], 'activities': [
                    {'activity': 'rock-paper-scissors', 'level': 1, 'review_rounds': 2},
                    {'activity': 'finger-count', 'level': 1, 'review_rounds': 1}]})
            self.assertEqual(plan_response.status_code, 201, plan_response.text)
            plan_id = plan_response.json()['id']
            first, second = client.get(base + '/2026-12-14', headers=headers).json()['items']
            item_url = f'{base}/{plan_id}/items/{first["id"]}'
            lease_url = f'/api/teacher/children/{player}/institution-play'
            def start_session():
                lease = client.post(lease_url, json={}, headers=headers).json()['institution_play_token']
                token = uuid4().hex + uuid4().hex
                created = client.post('/api/sessions', json={'activity_slug': 'rock-paper-scissors',
                    'activity_version': '1.0.0', 'client_session_id': str(uuid4()), 'player_id': player,
                    'session_token': token, 'mode': 'WIN', 'institution_play_token': lease})
                self.assertEqual(created.status_code, 201, created.text)
                return created.json()['id'], token
            def record_and_end(sid, token, success):
                auth = {'Authorization': 'Bearer ' + token}
                payload = {'client_event_id': str(uuid4()), 'sequence': 1, 'event_type': 'round_result',
                    'round_index': 1, 'success': success, 'occurred_at': '2026-01-01T16:30:00Z',
                    'details': {'mode': 'WIN', 'player': 'ROCK', 'opponent': 'SCISSORS' if success else 'ROCK'}}
                event = client.post(f'/api/sessions/{sid}/events', headers=auth, json=payload)
                self.assertEqual(event.status_code, 201, event.text)
                self.assertEqual(client.post(f'/api/sessions/{sid}/events', headers=auth, json=payload).status_code, 200)
                ended = client.post(f'/api/sessions/{sid}/events', headers=auth, json={
                    'client_event_id': str(uuid4()), 'sequence': 2, 'event_type': 'session_ended',
                    'occurred_at': '2026-01-01T16:31:00Z', 'details': {}})
                self.assertEqual(ended.status_code, 201, ended.text)
            sid1, token1 = start_session()
            self.assertEqual(client.post(f'{base}/{plan_id}/items/{second["id"]}/start', headers=headers, json={'session_id': sid1}).status_code, 409)
            self.assertEqual(client.post(item_url + '/start', headers=headers, json={'session_id': sid1}).status_code, 200)
            self.assertEqual(client.post(item_url + '/start', headers=headers, json={'session_id': sid1}).status_code, 200)
            self.assertEqual(client.post(item_url + '/finish', headers=headers).status_code, 409)
            record_and_end(sid1, token1, True)
            self.assertEqual(client.post(item_url + '/finish', headers=headers).json()['status'], 'paused')
            sid2, token2 = start_session()
            self.assertEqual(client.post(item_url + '/start', headers=headers, json={'session_id': sid2}).status_code, 200)
            record_and_end(sid2, token2, False)
            self.assertEqual(client.post(item_url + '/finish', headers=headers).json(),
                {'id': first['id'], 'status': 'completed', 'completed_rounds': 2})
            self.assertEqual(client.post(item_url + '/finish', headers=headers).json()['status'], 'completed')

    def test_guidance_counts_real_institution_play_dates_per_child_and_version(self):
        from uuid import uuid4
        app = build_app(reward_scenario=True, production_profile=True, review_scenario=True, daily_review=True)
        player = '20000000-0000-4000-8000-000000000001'
        other = '20000000-0000-4000-8000-000000000002'
        with TestClient(app) as client:
            login = client.post('/api/teacher/auth/login', json={'email': 'teacher.fixture@example.invalid', 'password': 'safe-test-password'})
            headers = {'Authorization': 'Bearer ' + login.json()['access_token']}
            base = f'/api/__isolated/daily/children/{player}'
            event_id = str(uuid4())
            evidence = {'client_event_id': event_id, 'feature': 'rps', 'version': '1', 'kind': 'independent'}
            self.assertEqual(client.post(base + '/guidance/events', json=evidence).status_code, 401)
            self.assertEqual(client.post(base + '/guidance/events', json=evidence, headers=headers).status_code, 200)
            self.assertFalse(client.get(base + '/guidance/rps/1', headers=headers).json()['tutorial_completed'])
            self.assertEqual(client.post(base + '/guidance/events', json={**evidence, 'kind': 'shown'}, headers=headers).status_code, 409)
            complete = {**evidence, 'kind': 'tutorial_completed', 'client_event_id': str(uuid4())}
            self.assertEqual(client.post(base + '/guidance/events', json=complete, headers=headers).status_code, 200)
            self.assertEqual(client.post(base + '/guidance/events', json=complete, headers=headers).status_code, 200)
            expected = ['full', 'full', 'partial', 'partial', 'independent', 'independent', 'on_demand']
            for index in range(7):
                lease = client.post(f'/api/teacher/children/{player}/institution-play', json={}, headers=headers).json()
                token = uuid4().hex + uuid4().hex
                created = client.post('/api/sessions', json={'activity_slug': 'rock-paper-scissors',
                    'activity_version': '1.0.0', 'client_session_id': str(uuid4()), 'player_id': player,
                    'session_token': token, 'mode': 'WIN', 'institution_play_token': lease['institution_play_token']})
                self.assertEqual(created.status_code, 201, created.text)
                sid = created.json()['id']
                self.assertEqual(client.post(base + f'/participation/{sid}', headers=headers).status_code, 409)
                result = client.post(f'/api/sessions/{sid}/events', headers={'Authorization': 'Bearer ' + token}, json={
                    'client_event_id': str(uuid4()), 'sequence': 1, 'event_type': 'round_result', 'round_index': 1,
                    'success': True, 'occurred_at': f'2026-01-{index + 1:02d}T16:30:00Z',
                    'details': {'mode': 'WIN', 'player': 'ROCK', 'opponent': 'SCISSORS'}})
                self.assertEqual(result.status_code, 201, result.text)
                # Isolated clock fixture: server receipt time, not client-reported occurred_at.
                with app.state.database.session_factory() as db:
                    stored = db.get(PlayEvent, result.json()['id'])
                    stored.received_at = datetime(2026, 1, index + 1, 16, 30)
                    db.commit()
                first = client.post(base + f'/participation/{sid}', headers=headers)
                self.assertEqual(first.json()['local_date'], f'2026-01-{index + 2:02d}')
                self.assertEqual(client.post(base + f'/participation/{sid}', headers=headers).status_code, 200)
                state = client.get(base + '/guidance/rps/1', headers=headers).json()
                self.assertEqual((state['participation_days'], state['guidance_level']), (index + 1, expected[index]))
                self.assertEqual(client.post(f'/api/__isolated/daily/children/{other}/participation/{sid}', headers=headers).status_code, 404)
            self.assertEqual(client.get(base + '/guidance/rps/2', headers=headers).json()['guidance_level'], 'full')
            self.assertEqual(client.get(f'/api/__isolated/daily/children/{other}/guidance/rps/1', headers=headers).json()['participation_days'], 0)

    def test_teacher_plan_requires_auth_and_keeps_children_separate(self):
        app = build_app(reward_scenario=True, review_scenario=True, daily_review=True)
        path = '/api/__isolated/daily/children/{player_id}/plans/{local_date}'
        response = app.openapi()['paths'][path]['get']['responses']['200']['content']['application/json']['schema']
        self.assertEqual(response['$ref'], '#/components/schemas/PlanOutput')
        first = '20000000-0000-4000-8000-000000000001'
        second = '20000000-0000-4000-8000-000000000002'
        payload = {'local_date': '2026-12-14', 'max_child_added': 1,
                   'allowed_activities': ['finger-count'], 'activities': [
                       {'activity': 'rock-paper-scissors', 'level': 1, 'review_rounds': 2},
                       {'activity': 'finger-count', 'level': 1, 'review_rounds': 3}]}
        with TestClient(app) as client:
            url = f'/api/__isolated/daily/children/{first}/plans'
            self.assertEqual(client.post(url, json=payload).status_code, 401)
            login = client.post('/api/teacher/auth/login', json={
                'email': 'teacher.fixture@example.invalid', 'password': 'safe-test-password'})
            headers = {'Authorization': 'Bearer ' + login.json()['access_token']}
            created = client.post(url, headers=headers, json=payload)
            self.assertEqual(created.status_code, 201, created.text)
            self.assertEqual(client.post(url, headers=headers, json=payload).status_code, 409)
            data = client.get(url + '/2026-12-14', headers=headers)
            self.assertEqual(data.status_code, 200, data.text)
            self.assertEqual([item['slug'] for item in data.json()['items']], ['rock-paper-scissors', 'finger-count'])
            self.assertEqual([item['origin'] for item in data.json()['items']], ['teacher_planned', 'teacher_planned'])
            self.assertEqual(client.get(f'/api/__isolated/daily/children/{second}/plans/2026-12-14', headers=headers).status_code, 404)
            choices = f"/api/__isolated/daily/children/{first}/plans/{created.json()['id']}/choices"
            from uuid import uuid4
            choice = {'client_item_id': str(uuid4()), 'activity': 'finger-count', 'level': 1, 'review_rounds': 2}
            self.assertEqual(client.post(choices, json=choice).status_code, 401)
            self.assertEqual(client.post(choices, headers=headers, json=choice).status_code, 201)
            self.assertEqual(client.post(choices, headers=headers, json=choice).status_code, 201)
            another = {**choice, 'client_item_id': str(uuid4())}
            self.assertEqual(client.post(choices, headers=headers, json=another).status_code, 409)
            forbidden = {**another, 'activity': 'rock-paper-scissors'}
            self.assertEqual(client.post(choices, headers=headers, json=forbidden).status_code, 403)
            cancel = f"{choices}/{choice['client_item_id']}/cancel"
            self.assertEqual(client.post(cancel, headers=headers).json()['status'], 'cancelled')
            self.assertEqual(client.post(cancel, headers=headers).json()['status'], 'cancelled')
            self.assertEqual(client.post(choices, headers=headers, json=another).status_code, 201)
            revise_url = f"/api/__isolated/daily/children/{first}/plans/{created.json()['id']}"
            revision = {**payload, 'expected_version': 1}
            self.assertEqual(client.put(revise_url, headers=headers, json=revision).status_code, 409)
            self.assertEqual(client.post(f"{choices}/{another['client_item_id']}/cancel", headers=headers).status_code, 200)
            revised = client.put(revise_url, headers=headers, json=revision)
            self.assertEqual(revised.status_code, 200, revised.text)
            self.assertEqual(revised.json()['version'], 2)
            self.assertEqual(client.put(revise_url, headers=headers, json=revision).status_code, 409)
            updated = client.get(url + '/2026-12-14', headers=headers).json()
            self.assertEqual(updated['version'], 2)
            self.assertEqual(len(updated['items']), 2)
            with app.state.database.session_factory() as db:
                old_rows = db.execute(select(items).where(items.c.plan_id == created.json()['id'], items.c.plan_version == 1)).all()
                self.assertEqual(len(old_rows), 4)
                db.execute(items.update().where(items.c.id == updated['items'][0]['id']).values(status='in_progress'))
                db.commit()
            self.assertEqual(client.put(revise_url, headers=headers, json={**revision, 'expected_version': 2}).status_code, 409)

    def test_additive_schema_is_idempotent_and_preserves_existing_data(self):
        app = build_app(reward_scenario=True, review_scenario=True)
        database = app.state.database
        engine = database.require_engine()
        with database.session_factory() as db:
            before = len(db.scalars(select(Player)).all())
        old_tables = set(inspect(engine).get_table_names())
        apply_isolated_daily_schema(engine)
        apply_isolated_daily_schema(engine)
        self.assertEqual(len(set(inspect(engine).get_table_names()) - old_tables), 6)
        with database.session_factory() as db:
            self.assertEqual(len(db.scalars(select(Player)).all()), before)
        with engine.begin() as connection:
            connection.execute(plans.insert().values(
                id='p1', player_id='20000000-0000-4000-8000-000000000001',
                teacher_id=connection.exec_driver_sql('SELECT id FROM teacher_accounts').scalar_one(),
                local_date=date(2026, 12, 14), allowed_activity_version_ids=[],
                max_child_added=1, created_at=datetime(2026, 12, 14)))
        with self.assertRaises(IntegrityError):
            with engine.begin() as connection:
                connection.execute(plans.insert().values(
                    id='p2', player_id='20000000-0000-4000-8000-000000000001',
                    teacher_id=connection.exec_driver_sql('SELECT id FROM teacher_accounts').scalar_one(),
                    local_date=date(2026, 12, 14), allowed_activity_version_ids=[],
                    max_child_added=1, created_at=datetime(2026, 12, 14)))
        database.close()

    def test_rejects_file_and_production_marked_engines(self):
        file_engine = create_engine('sqlite:///must-not-open.db')
        with self.assertRaises(ValueError):
            apply_isolated_daily_schema(file_engine)
        memory_engine = create_engine('sqlite://')
        memory_engine._pikipick_profile = 'production'
        with self.assertRaises(ValueError):
            apply_isolated_daily_schema(memory_engine)
        file_engine.dispose()
        memory_engine.dispose()


if __name__ == '__main__':
    unittest.main()
