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
