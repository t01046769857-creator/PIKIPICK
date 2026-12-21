import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

from sqlalchemy import create_engine, select
from fastapi.testclient import TestClient
from backend.isolated_test_server import build_app
from backend.models import Activity
from backend.reward_models import BadgeDefinition
from uuid import uuid4


class IsolatedServerTests(unittest.TestCase):
    def test_unconfigured_reward_profile_is_not_presented_as_unlocked(self):
        app = build_app(review_scenario=True, phase01_review=True)
        with TestClient(app) as client:
            login = client.post('/api/teacher/auth/login', json={
                'email': 'teacher.fixture@example.invalid', 'password': 'safe-test-password'})
            self.assertEqual(login.status_code, 200, login.text)
            profiles = client.get('/api/__isolated/review/profiles', headers={
                'Authorization': f"Bearer {login.json()['access_token']}"}).json()['profiles']
            unlocked = next(profile for profile in profiles if profile['key'] == 'unlocked')
            self.assertEqual((unlocked['badge_count'], unlocked['unlocked_theme_count']), (0, 0))
            self.assertEqual(unlocked['label'], '보상 검수 준비 필요')
            self.assertIn('전체 해금 검수 환경이 아닙니다', unlocked['description'])

    def test_production_profile_auth_runs_only_on_isolated_sqlite(self):
        app = build_app(production_profile=True)
        self.assertEqual(app.state.database.require_engine().url.database, None)
        with TestClient(app) as client:
            identity = client.get('/__isolated_identity').json()
            self.assertEqual(identity['profile'], 'production')
            guest = client.get('/api/guest/session', headers={'Origin': 'http://localhost:5181'})
            self.assertEqual(guest.status_code, 200)
            self.assertEqual(guest.json()['environment'], 'HOME_GUEST')
            set_cookie = guest.headers['set-cookie']
            self.assertIn('httponly', set_cookie.lower())
            self.assertIn('secure', set_cookie.lower())
            self.assertIn('samesite=none', set_cookie.lower())
            cookie = set_cookie.split(';', 1)[0]
            payload = {'activity_slug': 'rock-paper-scissors', 'activity_version': '1.0.0',
                'client_session_id': str(uuid4()), 'player_id': '00000000-0000-4000-8000-000000000101',
                'session_token': 'synthetic_' + uuid4().hex, 'mode': 'WIN'}
            self.assertEqual(client.post('/api/sessions', json=payload).status_code, 401)
            self.assertEqual(client.post('/api/sessions', json=payload,
                headers={'Cookie': cookie, 'Origin': 'http://localhost:5173'}).status_code, 403)
            payload['player_id'] = guest.json()['player_id']
            accepted = client.post('/api/sessions', json=payload, headers={'Cookie': cookie, 'Origin': 'http://localhost:5173'})
            self.assertEqual(accepted.status_code, 201, accepted.text)
            self.assertEqual(accepted.json()['player_id'], guest.json()['player_id'])
            self.assertEqual(client.get('/api/guest/dashboard').status_code, 401)
            own = client.get('/api/guest/dashboard', headers={'Cookie': cookie})
            self.assertEqual(own.status_code, 200, own.text)
            self.assertEqual(own.json()['summary']['participations'], 1)
            other = client.get('/api/guest/session', headers={'Origin': 'http://localhost:5173'})
            other_cookie = other.headers['set-cookie'].split(';', 1)[0]
            self.assertEqual(client.get('/api/guest/dashboard', headers={'Cookie': other_cookie}).json()['summary']['participations'], 0)
            for _ in range(28):
                self.assertEqual(client.get('/api/guest/session', headers={'Origin': 'http://localhost:5173'}).status_code, 200)
            self.assertEqual(client.get('/api/guest/session', headers={'Origin': 'http://localhost:5173'}).status_code, 429)

    def test_concurrent_diagnostic_reads_do_not_erase_events(self):
        app = build_app()
        player = '00000000-0000-4000-8000-000000000101'
        token = 'synthetic_' + uuid4().hex
        with TestClient(app) as client:
            result = client.post('/api/sessions', json={'activity_slug': 'rock-paper-scissors',
                'activity_version': '1.0.0', 'client_session_id': str(uuid4()),
                'player_id': player, 'session_token': token, 'mode': 'WIN'})
            self.assertEqual(result.status_code, 201)
            endpoint = '/api/sessions/' + result.json()['id'] + '/events'
            payload = {'client_event_id': str(uuid4()), 'sequence': 1, 'event_type': 'round_result',
                'round_index': 1, 'success': True, 'occurred_at': '2026-12-02T00:00:00Z',
                'details': {'mode': 'WIN', 'player': 'ROCK', 'opponent': 'SCISSORS'}}
            with ThreadPoolExecutor(max_workers=5) as pool:
                futures = [pool.submit(client.get, '/api/__isolated/records') for _ in range(8)]
                futures.append(pool.submit(client.post, endpoint, json=payload, headers={'Authorization': 'Bearer ' + token}))
                statuses = [future.result().status_code for future in futures]
            self.assertIn(201, statuses)
            events = client.get('/api/__isolated/records').json()['sessions'][0]['events']
            self.assertEqual([e['type'] for e in events], ['round_result'])

    def test_rag_and_event_limits_return_429(self):
        from backend.main import create_app
        fixture = build_app()
        app = create_app(fixture.state.database)
        with TestClient(app) as client:
            for _ in range(20):
                self.assertNotEqual(client.post('/api/rag/search', json={'query': '놀이', 'limit': 1}).status_code, 429)
            response = client.post('/api/rag/search', json={'query': '놀이', 'limit': 1})
            self.assertEqual(response.status_code, 429)
            self.assertEqual(response.headers['retry-after'], '60')
            for _ in range(240):
                self.assertNotEqual(client.post('/api/sessions/00000000-0000-4000-8000-000000000000/events', json={}).status_code, 429)
            self.assertEqual(client.post('/api/sessions/00000000-0000-4000-8000-000000000000/events', json={}).status_code, 429)

    def test_rejects_mismatched_target_before_app_creation(self):
        with patch.dict(os.environ, {"PIKIPICK_TEST_DATABASE_URL": "sqlite:///not-allowed.db"}):
            with self.assertRaisesRegex(RuntimeError, "Unexpected test database"):
                build_app()

    def test_rejects_file_and_mysql_before_dbapi_connect(self):
        app = build_app()
        self.assertEqual(app.state.database.require_engine().url.database, None)
        for target in ("sqlite:///not-allowed.db", "mysql+pymysql://invalid:invalid@127.0.0.1:1/invalid"):
            with self.subTest(target=target):
                with self.assertRaisesRegex(RuntimeError, "in-memory SQLite"):
                    create_engine(target).connect()
        app.state.database.close()

    def test_external_book_key_is_passed_only_when_explicitly_enabled(self):
        with patch.dict(os.environ, {"DATA4LIBRARY_API_KEY": "isolated-test-key"}):
            default_app = build_app()
            self.assertEqual(default_app.state.books.gateway.settings.data4library_api_key, "")
            enabled_app = build_app(external_books=True)
            self.assertEqual(enabled_app.state.books.gateway.settings.data4library_api_key, "isolated-test-key")
            default_app.state.database.close()
            with TestClient(enabled_app) as client:
                self.assertTrue(client.get('/__isolated_identity').json()['external_books'])

    def test_local_rag_search_is_explicitly_enabled_and_indexing_stays_disabled(self):
        app = build_app(local_rag=True)
        with TestClient(app) as client:
            self.assertTrue(client.get('/__isolated_identity').json()['local_rag'])
            health = client.get('/api/rag/health')
            self.assertEqual(health.status_code, 200)
            result = client.post('/api/rag/search', json={'query': '누리과정 놀이', 'limit': 1})
            self.assertIn(result.status_code, {200, 404})
            self.assertNotEqual(result.status_code, 403)
            self.assertEqual(client.post('/api/rag/index').status_code, 403)

    def test_review_profiles_require_teacher_auth_and_play_uses_assigned_child_lease(self):
        app = build_app(reward_scenario=True, production_profile=True, review_scenario=True)
        with TestClient(app) as client:
            identity = client.get('/__isolated_identity').json()
            self.assertTrue(identity['review_scenario'])
            self.assertEqual(client.get('/api/__isolated/review/profiles').status_code, 401)
            self.assertEqual(client.post('/api/__isolated/teacher-fixture',
                json={'player_id': '20000000-0000-4000-8000-000000000001'}).status_code, 404)

            login = client.post('/api/teacher/auth/login', json={
                'email': 'teacher.fixture@example.invalid', 'password': 'safe-test-password'})
            self.assertEqual(login.status_code, 200, login.text)
            teacher_token = login.json()['access_token']
            teacher_headers = {'Authorization': f'Bearer {teacher_token}'}
            profiles_response = client.get('/api/__isolated/review/profiles', headers=teacher_headers)
            self.assertEqual(profiles_response.status_code, 200, profiles_response.text)
            profiles = {profile['key']: profile for profile in profiles_response.json()['profiles']}
            self.assertEqual(set(profiles), {'fresh', 'unlocked'})
            self.assertEqual(profiles['fresh']['badge_count'], 0)
            self.assertEqual(profiles['fresh']['unlocked_theme_count'], 0)
            self.assertEqual(profiles['unlocked']['badge_count'], 70)
            self.assertEqual(profiles['unlocked']['unlocked_theme_count'], 5)
            self.assertEqual(set(profiles['unlocked']['unlocked_themes']),
                             {'sprout-hill', 'magic-spring', 'rainbow-bridge',
                              'cloud-garden', 'starlight-palace'})

            children = client.get('/api/teacher/children', headers=teacher_headers)
            self.assertEqual(children.status_code, 200, children.text)
            self.assertEqual({child['id'] for child in children.json()['children']},
                             {profile['player_id'] for profile in profiles.values()})

            player_id = profiles['fresh']['player_id']
            lease = client.post(f'/api/teacher/children/{player_id}/institution-play',
                                json={}, headers=teacher_headers)
            self.assertEqual(lease.status_code, 200, lease.text)
            lease_token = lease.json()['institution_play_token']
            session_token = uuid4().hex + uuid4().hex
            session_response = client.post('/api/sessions', json={
                'activity_slug': 'rock-paper-scissors', 'activity_version': '1.0.0',
                'client_session_id': str(uuid4()), 'player_id': player_id,
                'session_token': session_token, 'mode': 'WIN',
                'institution_play_token': lease_token,
            })
            self.assertEqual(session_response.status_code, 201, session_response.text)
            session_id = session_response.json()['id']
            event = client.post(f'/api/sessions/{session_id}/events', json={
                'client_event_id': str(uuid4()), 'sequence': 1, 'event_type': 'round_result',
                'round_index': 1, 'success': True, 'occurred_at': '2026-12-12T00:00:00Z',
                'details': {'mode': 'WIN', 'player': 'ROCK', 'opponent': 'SCISSORS'},
            }, headers={'Authorization': f'Bearer {session_token}'})
            self.assertEqual(event.status_code, 201, event.text)

            institutional = client.get(
                f'/api/teacher/children/{player_id}/dashboard', headers=teacher_headers)
            self.assertEqual(institutional.status_code, 200, institutional.text)
            self.assertEqual(institutional.json()['summary']['participations'], 1)
            self.assertEqual(institutional.json()['summary']['attempts'], 1)
            home = client.get(
                f'/api/manager/children/{player_id}/home-dashboard', headers=teacher_headers)
            self.assertEqual(home.status_code, 403, home.text)
            refreshed = client.get('/api/__isolated/review/profiles', headers=teacher_headers).json()
            fresh = next(profile for profile in refreshed['profiles'] if profile['key'] == 'fresh')
            self.assertGreaterEqual(fresh['badge_count'], 1)

    def test_expression_slug_and_policy_are_separate(self):
        app = build_app()
        with app.state.database.session_factory() as db:
            activities = {a.slug: a.is_active for a in db.scalars(select(Activity)).all()}
            self.assertFalse(any(b.is_active for b in db.scalars(select(BadgeDefinition)).all()))
        self.assertTrue(activities["imagination-expression"])
        self.assertNotIn("expression-play", activities)
        with TestClient(app) as client:
            for slug, expected in (("expression-play", 404), ("imagination-expression", 201)):
                response = client.post('/api/sessions', json={"activity_slug": slug,
                    "activity_version": "1.0.0", "client_session_id": str(uuid4()),
                    "session_token": "test_" + uuid4().hex, "mode": "CREATE"})
                self.assertEqual(response.status_code, expected)
            self.assertEqual(client.get('/api/books/recommendations').status_code, 403)
            self.assertEqual(client.get('/api/rag/health').status_code, 403)
            self.assertEqual(client.get('/health/db').status_code, 200)
            records = client.get('/api/__isolated/records')
            self.assertEqual(records.status_code, 200)
            self.assertEqual(records.json()['environment'], 'synthetic-sqlite-memory')
            self.assertEqual(len(records.json()['sessions']), 1)
            self.assertEqual(records.json()['sessions'][0]['activity'], 'imagination-expression')


if __name__ == "__main__":
    unittest.main()
