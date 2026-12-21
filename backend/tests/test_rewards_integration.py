import json
import unittest
from uuid import uuid4
from datetime import timedelta

from sqlalchemy import create_engine, event, inspect, select
from sqlalchemy.pool import StaticPool

from backend.database import Database
from backend.migrate import apply_migrations, seed_activities, seed_expression_activity, seed_learning_activities, seed_reward_catalog
from backend.models import (Activity, ActivityVersion, Player, TeacherAccount, Institution, EnrolledChild,
                            InstitutionPlayLease, TeacherChildAssignment, TeacherInstitutionMembership, utcnow)
from backend.main import hash_token, hash_password
from backend.reward_catalog_preflight import read_frontend_catalog
from backend.reward_rules import active_badge_rules
from backend.learning_validation import GAME_RULES, expected_answer
from backend.tests.test_api import LiveApi
from backend.settings import Settings


class RewardIntegrationTests(unittest.TestCase):
    def test_expression_evidence_and_theme_thresholds(self):
        from types import SimpleNamespace
        from backend.reward_service import _is_eligible
        from backend.reward_policy import calculate_theme_states
        from backend.reward_rules import active_badge_rules
        rules = {r.slug: r for r in active_badge_rules()}
        session = SimpleNamespace(id='s')
        sessions = [(session, 'imagination-expression')]
        def ev(kind, details): return SimpleNamespace(session_id='s', event_type=kind, details=details)
        starts = [ev('creative_activity_started', {'activity_id': name}) for name in ('number-paint', 'magic-garden', 'block-workshop')]
        save = {'activity_id':'number-paint', 'work_id':'x', 'revision':1, 'status':'draft', 'content_count':0}
        self.assertTrue(_is_eligible(rules['draft-v1:EXPRESSION:experience'], sessions, starts[:1]))
        self.assertFalse(_is_eligible(rules['draft-v1:EXPRESSION:ROCK'], sessions, [ev('creative_work_saved', save)]))
        save['content_count'] = 1
        self.assertTrue(_is_eligible(rules['draft-v1:EXPRESSION:ROCK'], sessions, [ev('creative_work_saved', save)]))
        self.assertFalse(_is_eligible(rules['draft-v1:EXPRESSION:SCISSORS'], sessions, starts[:2]))
        self.assertTrue(_is_eligible(rules['draft-v1:EXPRESSION:SCISSORS'], sessions, starts))
        self.assertNotIn('draft-v1:EXPRESSION:PAPER', rules)
        thresholds = dict(zip(('sprout-hill','magic-spring','rainbow-bridge','cloud-garden','starlight-palace'), (4,8,11,21,34)))
        for index, threshold in enumerate(thresholds.values()):
            earlier = set(list(thresholds)[:index])
            self.assertFalse(calculate_theme_states(thresholds, threshold-1, earlier)[index]['eligible'])
            self.assertTrue(calculate_theme_states(thresholds, threshold, earlier)[index]['eligible'])

    def test_expression_rewards_are_idempotent_and_ignore_empty_work(self):
        token = 'synthetic_' + uuid4().hex
        status, session = self.api.request('POST', '/api/sessions', {
            'activity_slug':'imagination-expression', 'activity_version':'1.0.0', 'mode':'CREATE',
            'client_session_id':str(uuid4()), 'player_id':str(uuid4()), 'session_token':token})
        self.assertEqual(status, 201)
        endpoint = f"/api/sessions/{session['id']}/events"
        def send(sequence, kind, details):
            payload = {'client_event_id':str(uuid4()), 'sequence':sequence, 'event_type':kind,
                       'occurred_at':'2026-12-02T00:00:00Z', 'details':details}
            code, data = self.api.request('POST', endpoint, payload, token)
            self.assertEqual(code, 201, data)
            return payload, data
        _, first = send(1, 'creative_activity_started', {'activity_id':'number-paint'})
        self.assertIn('draft-v1:EXPRESSION:experience', first['reward_delta']['awarded_badges'])
        empty = {'activity_id':'number-paint','work_id':'work-1','revision':1,'status':'draft','content_count':0}
        _, result = send(2, 'creative_work_saved', empty)
        self.assertNotIn('draft-v1:EXPRESSION:ROCK', result['reward_delta']['awarded_badges'])
        saved = {**empty, 'revision':2, 'content_count':1}
        payload, result = send(3, 'creative_work_saved', saved)
        self.assertIn('draft-v1:EXPRESSION:ROCK', result['reward_delta']['awarded_badges'])
        status, replay = self.api.request('POST', endpoint, payload, token)
        self.assertEqual(status, 200)
        self.assertEqual(replay['id'], result['id'])
        self.assertEqual(replay['reward_delta']['awarded_badges'], [])
        self.assertCountEqual(replay['session_awarded_badges'],
                              first['reward_delta']['awarded_badges'] + result['reward_delta']['awarded_badges'])
        self.assertNotIn('session_awarded_badges', result)
        send(4, 'creative_activity_started', {'activity_id':'magic-garden'})
        _, result = send(5, 'creative_activity_started', {'activity_id':'block-workshop'})
        self.assertIn('draft-v1:EXPRESSION:SCISSORS', result['reward_delta']['awarded_badges'])
        _, rewards = self.api.request('GET', f"/api/sessions/{session['id']}/rewards", token=token)
        slugs = [badge['slug'] for badge in rewards['badges']]
        for suffix in ('experience', 'ROCK', 'SCISSORS'):
            self.assertEqual(slugs.count('draft-v1:EXPRESSION:' + suffix), 1)

    def setUp(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)

        @event.listens_for(engine, "connect")
        def foreign_keys(connection, _record):
            connection.execute("PRAGMA foreign_keys=ON")

        apply_migrations(engine, include_rewards=True)
        seed_activities(engine)
        seed_learning_activities(engine, activate=True)
        # The isolated fixture mirrors the approved production policy without
        # touching production tables.
        test_approved_slugs = {entry.slug for entry in read_frontend_catalog()
                               if entry.slug in {rule.slug for rule in active_badge_rules()}}
        seed_reward_catalog(
            engine, activate=True, approve_badge_catalog=True,
            approved_badge_slugs=test_approved_slugs,
            theme_requirements={"sprout-hill": 4, "magic-spring": 8,
                                "rainbow-bridge": 11, "cloud-garden": 21,
                                "starlight-palace": 34},
            approve_theme_policy=True, activate_themes=True,
        )
        seed_expression_activity(engine, activate=True)
        self.database = Database(engine=engine)
        self.api = LiveApi(self.database)

    def tearDown(self):
        self.api.close()

    def test_production_learning_requires_institution_authorization(self):
        apply_migrations(self.database.engine, include_lms=True, include_legacy_institution=True)
        self.database.settings = Settings(profile='production')
        for slug, mode in [('finger-count', 'COUNT'), ('imagination-expression', 'CREATE')]:
            payload = {'activity_slug': slug, 'activity_version': '1.0.0',
                       'client_session_id': str(uuid4()), 'player_id': str(uuid4()),
                       'session_token': 'a' * 64, 'mode': mode}
            status, _ = self.api.request('POST', '/api/sessions', payload)
            self.assertEqual(status, 401)
            payload['institution_play_token'] = 'invalid-' + 'a' * 64
            status, _ = self.api.request('POST', '/api/sessions', payload)
            self.assertIn(status, (401, 403))
        child_id, player_id, teacher_id, institution_id = (str(uuid4()) for _ in range(4))
        token = 'synthetic-institution-' + uuid4().hex
        with self.database.session_factory() as db:
            db.add_all([Player(id=player_id), TeacherAccount(id=teacher_id, email='synthetic@example.invalid', password_hash='unused'),
                        Institution(id=institution_id, name='synthetic')])
            db.flush()
            db.add(EnrolledChild(id=child_id, player_id=player_id, institution_id=institution_id))
            db.flush()
            db.add(InstitutionPlayLease(player_id=player_id, teacher_id=teacher_id, child_id=child_id,
                    institution_id=institution_id, token_hash=hash_token(token), expires_at=utcnow()+timedelta(minutes=5)))
            db.commit()
        status, result = self.api.request('POST', '/api/sessions', {
            'activity_slug': 'finger-count', 'activity_version': '1.0.0', 'mode': 'COUNT',
            'client_session_id': str(uuid4()), 'player_id': player_id, 'session_token': 'b' * 64,
            'institution_play_token': token})
        self.assertEqual(status, 201, result)
        status, _ = self.api.request('POST', '/api/sessions', {
            'activity_slug': 'finger-count', 'activity_version': '1.0.0', 'mode': 'COUNT',
            'client_session_id': str(uuid4()), 'player_id': player_id, 'session_token': 'c' * 64,
            'institution_play_token': token})
        self.assertEqual(status, 401)

    def test_production_institution_issue_play_end_reissue_and_dashboard(self):
        apply_migrations(self.database.engine, include_lms=True, include_legacy_institution=True)
        self.database.settings = Settings(profile='production')
        player_id, teacher_id, institution_id = (str(uuid4()) for _ in range(3))
        with self.database.session_factory() as db:
            db.add_all([Player(id=player_id), TeacherAccount(id=teacher_id, email='e2e-teacher@example.invalid',
                password_hash=hash_password('isolated-test-password')), Institution(id=institution_id, name='E2E synthetic institution')])
            db.flush()
            db.add_all([EnrolledChild(player_id=player_id, institution_id=institution_id),
                TeacherChildAssignment(teacher_id=teacher_id, player_id=player_id),
                TeacherInstitutionMembership(teacher_id=teacher_id, institution_id=institution_id)])
            db.commit()
        status, login = self.api.request('POST','/api/teacher/auth/login',
            {'email':'e2e-teacher@example.invalid','password':'isolated-test-password'})
        self.assertEqual(status,200)
        teacher_token=login['access_token']
        status, children=self.api.request('GET','/api/teacher/children',token=teacher_token)
        self.assertEqual(status,200)
        self.assertEqual([x['id'] for x in children['children']],[player_id])
        def lease():
            code, value=self.api.request('POST',f'/api/teacher/children/{player_id}/institution-play',{},token=teacher_token)
            self.assertEqual(code,200)
            return value['institution_play_token']
        first_lease=lease()
        wrong_player_payload={'activity_slug':'rock-paper-scissors','activity_version':'1.0.0',
            'client_session_id':str(uuid4()),'player_id':str(uuid4()),'session_token':'1'*64,
            'mode':'WIN','institution_play_token':first_lease}
        self.assertEqual(self.api.request('POST','/api/sessions',wrong_player_payload)[0],403)
        status, session=self.api.request('POST','/api/sessions',{'activity_slug':'rock-paper-scissors',
            'activity_version':'1.0.0','client_session_id':str(uuid4()),'player_id':player_id,
            'session_token':'d'*64,'mode':'WIN','institution_play_token':first_lease})
        self.assertEqual(status,201)
        round_event={"client_event_id":str(uuid4()),"sequence":1,"event_type":"round_result",
            "round_index":1,"success":True,"occurred_at":"2026-12-04T00:00:00Z",
            "details":{"mode":"WIN","opponent":"ROCK","player":"PAPER"}}
        self.assertEqual(self.api.request('POST',f"/api/sessions/{session['id']}/events",round_event,session['session_token'])[0],201)
        end={"client_event_id":str(uuid4()),"sequence":2,"event_type":"session_ended",
             "occurred_at":"2026-12-04T00:00:00Z","details":{}}
        self.assertEqual(self.api.request('POST',f"/api/sessions/{session['id']}/events",end,session['session_token'])[0],201)
        self.assertEqual(self.api.request('POST','/api/sessions',{'activity_slug':'rock-paper-scissors',
            'activity_version':'1.0.0','client_session_id':str(uuid4()),'player_id':player_id,
            'session_token':'e'*64,'mode':'WIN','institution_play_token':first_lease})[0],401)
        second_lease=lease()
        status, next_session=self.api.request('POST','/api/sessions',{'activity_slug':'rock-paper-scissors',
            'activity_version':'1.0.0','client_session_id':str(uuid4()),'player_id':player_id,
            'session_token':'f'*64,'mode':'WIN','institution_play_token':second_lease})
        self.assertEqual(status,201)
        dashboard_status,dashboard=self.api.request('GET',f'/api/teacher/children/{player_id}/dashboard',token=teacher_token)
        self.assertEqual(dashboard_status,200)
        self.assertGreaterEqual(dashboard['summary']['attempts'],1)
        self.assertEqual(self.api.request('GET',f'/api/teacher/children/{uuid4()}/dashboard',token=teacher_token)[0],404)
        self.assertEqual(self.api.request('GET',f"/api/sessions/{session['id']}",token='wrong-token')[0],401)
        self.assertNotEqual(session['id'],next_session['id'])

    def test_production_guest_cookie_owns_player_identity(self):
        self.database.settings = Settings(profile='production', guest_auth_secret='synthetic-test-secret-' * 3)
        self.assertEqual(self.api.request('GET', '/api/guest/session')[0], 403)
        self.assertEqual(self.api.request('GET', '/api/guest/session', headers={'Origin':'https://untrusted.invalid'})[0], 403)
        status, guest = self.api.request('GET', '/api/guest/session', headers={'Origin':'http://localhost:5173'})
        self.assertEqual(status, 200)
        self.assertEqual(guest['environment'], 'HOME_GUEST')
        player_id = guest['player_id']
        with self.database.session_factory() as db:
            self.assertIsNotNone(db.get(Player, player_id))
        # A bare UUID is not accepted as identity.
        body={'activity_slug':'rock-paper-scissors','activity_version':'1.0.0','client_session_id':str(uuid4()),
              'player_id':str(uuid4()),'session_token':'g'*64,'mode':'WIN'}
        self.assertEqual(self.api.request('POST','/api/sessions',body)[0],401)
        # This endpoint-level test demonstrates cookie continuity via explicit cookie header.
        from backend.main import issue_guest_token, GUEST_TTL_SECONDS
        expiry=int(utcnow().timestamp())+GUEST_TTL_SECONDS
        cookie=issue_guest_token(player_id,self.database.settings.guest_auth_secret,expiry)
        body['player_id']=player_id
        self.assertEqual(self.api.request('POST','/api/sessions',body,headers={'Cookie':f'pikipick_guest={cookie}'})[0],403)
        status,session=self.api.request('POST','/api/sessions',body,headers={'Cookie':f'pikipick_guest={cookie}','Origin':'http://localhost:5173'})
        self.assertEqual(status,201,session)
        self.assertEqual(session['player_id'],player_id)
        body['client_session_id']=str(uuid4());body['player_id']=str(uuid4())
        self.assertEqual(self.api.request('POST','/api/sessions',body,headers={'Cookie':f'pikipick_guest={cookie}','Origin':'http://localhost:5173'})[0],403)
        invalid=issue_guest_token(player_id,'different-secret-'*3,expiry)
        body['client_session_id']=str(uuid4());body['player_id']=player_id
        self.assertEqual(self.api.request('POST','/api/sessions',body,headers={'Cookie':f'pikipick_guest={invalid}','Origin':'http://localhost:5173'})[0],401)
        expired=issue_guest_token(player_id,self.database.settings.guest_auth_secret,int(utcnow().timestamp())-1)
        self.assertEqual(self.api.request('POST','/api/sessions',body,headers={'Cookie':f'pikipick_guest={expired}','Origin':'http://localhost:5173'})[0],401)

        # A second guest cannot create a session using the first guest's player UUID.
        other_player=str(uuid4())
        other_cookie=issue_guest_token(other_player,self.database.settings.guest_auth_secret,expiry)
        body['client_session_id']=str(uuid4());body['player_id']=player_id
        self.assertEqual(self.api.request('POST','/api/sessions',body,
            headers={'Cookie':f'pikipick_guest={other_cookie}','Origin':'http://localhost:5173'})[0],403)
        # Session records remain capability-protected; another guest without the
        # session token cannot read the first guest's session.
        self.assertEqual(self.api.request('GET',f"/api/sessions/{session['id']}",
            headers={'Cookie':f'pikipick_guest={other_cookie}'})[0],401)

    def test_server_validates_learning_and_awards_idempotently(self):
        player_id = str(uuid4())
        token = "reward_test_" + uuid4().hex
        status, session = self.api.request("POST", "/api/sessions", {
            "activity_slug": "finger-count", "activity_version": "1.0.0",
            "client_session_id": str(uuid4()), "player_id": player_id,
            "session_token": token, "mode": "COUNT",
        })
        self.assertEqual(status, 201, session)
        endpoint = f"/api/sessions/{session['id']}/events"
        for sequence in range(1, 4):
            payload = {
                "client_event_id": str(uuid4()), "sequence": sequence,
                "event_type": "round_result", "round_index": sequence,
                "success": True, "occurred_at": "2026-11-24T00:00:00Z",
                "details": {"problem_id": "count-1-0", "level": 1,
                            "rule_id": "count-0-10", "used_hint": False,
                            "touch_events": 0, "selected_answer": 1},
            }
            status, stored = self.api.request("POST", endpoint, payload, token)
            self.assertEqual(status, 201, stored)

        status, rewards = self.api.request("GET", f"/api/sessions/{session['id']}/rewards", token=token)
        self.assertEqual(status, 200, rewards)
        slugs = {item["slug"] for item in rewards["badges"]}
        self.assertIn("draft-v1:finger-count:experience", slugs)
        self.assertIn("draft-v1:finger-count:level-1", slugs)
        self.assertEqual(len(slugs), len(rewards["badges"]))
        self.assertFalse(any(item["unlocked"] for item in rewards["themes"]))

        # Replaying an identical event is harmless and cannot create another badge.
        status, _ = self.api.request("POST", endpoint, payload, token)
        self.assertEqual(status, 200)
        _, repeated_rewards = self.api.request("GET", f"/api/sessions/{session['id']}/rewards", token=token)
        self.assertEqual(len(slugs), len(repeated_rewards["badges"]))

    def test_four_distinct_badges_unlocks_sprout_hill(self):
        token = "reward_test_" + uuid4().hex
        status, session = self.api.request("POST", "/api/sessions", {
            "activity_slug": "finger-count", "activity_version": "1.0.0",
            "client_session_id": str(uuid4()), "player_id": str(uuid4()),
            "session_token": token, "mode": "COUNT",
        })
        self.assertEqual(status, 201, session)
        endpoint = f"/api/sessions/{session['id']}/events"
        for sequence, index in enumerate(range(6), start=1):
            answer, _ = expected_answer("finger-count", 1, index)
            status, body = self.api.request("POST", endpoint, {
                "client_event_id": str(uuid4()), "sequence": sequence,
                "event_type": "round_result", "round_index": sequence,
                "success": True, "occurred_at": "2026-12-02T00:00:00Z",
                "details": {"problem_id": f"count-1-{index}", "level": 1,
                            "rule_id": "count-0-10", "used_hint": False,
                            "touch_events": 0, "selected_answer": answer,
                            "attempt_index": 1},
            }, token)
            self.assertEqual(status, 201, body)
        status, rewards = self.api.request(
            "GET", f"/api/sessions/{session['id']}/rewards", token=token)
        self.assertEqual(status, 200, rewards)
        self.assertTrue(next(theme for theme in rewards["themes"]
                             if theme["theme_slug"] == "sprout-hill")["unlocked"])

    def test_expression_milestones_award_once_without_scoring(self):
        token = "reward_test_" + uuid4().hex
        status, session = self.api.request("POST", "/api/sessions", {
            "activity_slug": "imagination-expression", "activity_version": "1.0.0",
            "client_session_id": str(uuid4()), "player_id": str(uuid4()),
            "session_token": token, "mode": "CREATE",
        })
        self.assertEqual(status, 201, session)
        endpoint = f"/api/sessions/{session['id']}/events"
        payload = {
            "client_event_id": str(uuid4()), "sequence": 1,
            "event_type": "creative_activity_started", "occurred_at": "2026-12-02T00:00:00Z",
            "details": {"activity_id": "magic-garden"},
        }
        status, acknowledgement = self.api.request("POST", endpoint, payload, token)
        self.assertEqual(status, 201, acknowledgement)
        self.assertIn("draft-v1:EXPRESSION:experience", acknowledgement["reward_delta"]["awarded_badges"])
        status, repeated = self.api.request("POST", endpoint, payload, token)
        self.assertEqual(status, 200, repeated)
        self.assertEqual(repeated["reward_delta"]["awarded_badges"], [])
        saved = {
            "client_event_id": str(uuid4()), "sequence": 2,
            "event_type": "creative_work_saved", "occurred_at": "2026-12-02T00:01:00Z",
            "details": {"activity_id": "magic-garden", "work_id": "garden-test-1",
                        "revision": 1, "status": "draft"},
        }
        status, save_ack = self.api.request("POST", endpoint, saved, token)
        self.assertEqual(status, 201, save_ack)
        self.assertEqual(save_ack["reward_delta"]["awarded_badges"], [])
        completed = {
            "client_event_id": str(uuid4()), "sequence": 3,
            "event_type": "creative_work_completed", "occurred_at": "2026-12-02T00:02:00Z",
            "details": {"activity_id": "magic-garden", "work_id": "garden-test-1",
                        "revision": 2, "status": "completed"},
        }
        status, complete_ack = self.api.request("POST", endpoint, completed, token)
        self.assertEqual(status, 201, complete_ack)
        self.assertEqual(complete_ack["reward_delta"]["awarded_badges"], [])
        status, rewards = self.api.request("GET", f"/api/sessions/{session['id']}/rewards", token=token)
        self.assertEqual(status, 200, rewards)
        self.assertEqual(rewards["earned_badge_count"], 1)

    def test_creative_events_cannot_claim_learning_scores_or_cross_activity(self):
        token = "reward_test_" + uuid4().hex
        status, session = self.api.request("POST", "/api/sessions", {
            "activity_slug": "finger-count", "activity_version": "1.0.0",
            "client_session_id": str(uuid4()), "player_id": str(uuid4()),
            "session_token": token, "mode": "COUNT",
        })
        self.assertEqual(status, 201, session)
        status, body = self.api.request("POST", f"/api/sessions/{session['id']}/events", {
            "client_event_id": str(uuid4()), "sequence": 1,
            "event_type": "creative_activity_started", "occurred_at": "2026-12-02T00:00:00Z",
            "success": True, "details": {"activity_id": "number-paint"},
        }, token)
        self.assertEqual(status, 422, body)

    def test_forged_learning_result_is_rejected(self):
        token = "reward_test_" + uuid4().hex
        status, session = self.api.request("POST", "/api/sessions", {
            "activity_slug": "number-play", "activity_version": "1.0.0",
            "client_session_id": str(uuid4()), "session_token": token,
            "mode": "ADD",
        })
        self.assertEqual(status, 201)
        status, body = self.api.request("POST", f"/api/sessions/{session['id']}/events", {
            "client_event_id": str(uuid4()), "sequence": 1,
            "event_type": "round_result", "round_index": 1,
            "success": True, "occurred_at": "2026-11-24T00:00:00Z",
            "details": {"problem_id": "number-1-0", "level": 1,
                        "rule_id": "number-order", "used_hint": False,
                        "touch_events": 0, "selected_answer": 9},
        }, token)
        self.assertEqual(status, 422, body)

    def test_discovery_is_server_owned_and_idempotent(self):
        token = "reward_test_" + uuid4().hex
        status, session = self.api.request("POST", "/api/sessions", {
            "activity_slug": "finger-count", "activity_version": "1.0.0",
            "client_session_id": str(uuid4()), "session_token": token,
            "mode": "COUNT",
        })
        self.assertEqual(status, 201)
        # No earned badge means the theme cannot be claimed by the client.
        status, _ = self.api.request("POST", f"/api/sessions/{session['id']}/themes/magic-spring/discover", token=token)
        self.assertEqual(status, 409)

    def test_learning_session_rejects_unimplemented_mode_even_if_catalog_allows_it(self):
        with self.database.session_factory() as db:
            activity = db.scalar(select(Activity).where(Activity.slug == "muk-jji-ppa"))
            version = db.scalar(select(ActivityVersion).where(ActivityVersion.activity_id == activity.id))
            version.config = {**version.config, "modes": ["ATTACK", "DEFEND"]}
            db.commit()
        token = "mode_contract_" + uuid4().hex
        status, body = self.api.request("POST", "/api/sessions", {
            "activity_slug": "muk-jji-ppa", "activity_version": "1.0.0",
            "client_session_id": str(uuid4()), "session_token": token,
            "mode": "DEFEND",
        })
        self.assertEqual(status, 422, body)

    def test_rps_only_sequence_reaches_all_review_badges(self):
        """A server-validated RPS-only path reaches the B review capacity.

        This is a review simulation on an isolated SQLite database. It does
        not activate or write the production TiDB catalogue.
        """
        player_id = str(uuid4())
        rounds_by_session = (
            ("WIN", (("ROCK", "ROCK", False), ("ROCK", "SCISSORS", True),
                     ("SCISSORS", "PAPER", True), ("PAPER", "ROCK", True))),
            ("LOSE", (("ROCK", "PAPER", True), ("SCISSORS", "ROCK", True))),
            ("DRAW", (("PAPER", "PAPER", True),)),
        )
        snapshots = []
        for mode, rounds in rounds_by_session:
            token = "rps_sequence_" + uuid4().hex
            status, session = self.api.request("POST", "/api/sessions", {
                "activity_slug": "rock-paper-scissors", "activity_version": "1.0.0",
                "client_session_id": str(uuid4()), "player_id": player_id,
                "session_token": token, "mode": mode,
            })
            self.assertEqual(status, 201, session)
            endpoint = f"/api/sessions/{session['id']}/events"
            for sequence, (player, opponent, success) in enumerate(rounds, start=1):
                status, body = self.api.request("POST", endpoint, {
                    "client_event_id": str(uuid4()), "sequence": sequence,
                    "event_type": "round_result", "round_index": sequence,
                    "success": success, "occurred_at": "2026-11-24T00:00:00Z",
                    "details": {"mode": mode, "player": player, "opponent": opponent},
                }, token)
                self.assertEqual(status, 201, body)
            status, body = self.api.request("POST", endpoint, {
                "client_event_id": str(uuid4()), "sequence": len(rounds) + 1,
                "event_type": "session_ended", "occurred_at": "2026-11-24T00:01:00Z",
            }, token)
            self.assertEqual(status, 201, body)
            status, rewards = self.api.request("GET", f"/api/sessions/{session['id']}/rewards", token=token)
            self.assertEqual(status, 200, rewards)
            snapshots.append({item["slug"] for item in rewards["badges"]})

        expected = {
            "draft-v1:RPS:experience",
            "draft-v2:rock-paper-scissors:growth",
            "draft-v2:rock-paper-scissors:variety",
            "draft-v2:rock-paper-scissors:retry-recovery",
            "draft-v2:rock-paper-scissors:return-3",
            "draft-v1:RPS:WIN", "draft-v1:RPS:LOSE", "draft-v1:RPS:DRAW",
            "draft-v2:RPS:gesture-variety",
            "draft-v2:RPS:balanced-choices",
            "draft-v2:RPS:mode-variety",
        }
        self.assertEqual(snapshots[-1], expected)
        self.assertEqual(len(snapshots[-1]), 11)
        self.assertLessEqual(len(snapshots[0]), len(snapshots[1]))
        self.assertLessEqual(len(snapshots[1]), len(snapshots[2]))

    def test_all_seventy_active_badges_are_reached_by_validated_events(self):
        """Use API events only; no badge or theme rows are inserted by the test."""
        player_id = str(uuid4())

        def start(slug, mode, token):
            status, session = self.api.request("POST", "/api/sessions", {
                "activity_slug": slug, "activity_version": "1.0.0",
                "client_session_id": str(uuid4()), "player_id": player_id,
                "session_token": token, "mode": mode,
            })
            self.assertEqual(status, 201, session)
            return session

        def event(session, sequence, event_type, *, success=None, details=None, occurred_at="2026-12-10T00:00:00Z"):
            payload = {
                "client_event_id": str(uuid4()), "sequence": sequence,
                "event_type": event_type, "occurred_at": occurred_at,
                "details": details or {},
            }
            if success is not None:
                payload["round_index"] = sequence
                payload["success"] = success
            status, body = self.api.request(
                "POST", f"/api/sessions/{session['id']}/events", payload,
                session["session_token"],
            )
            self.assertEqual(status, 201, body)
            return body

        learning_modes = {
            "muk-jji-ppa": "ATTACK",
            "finger-count": "COUNT",
            "number-play": "ADD",
            "pattern-order": "PATTERN",
        }
        problem_prefix = {
            "muk-jji-ppa": "muk", "finger-count": "count",
            "number-play": "number", "pattern-order": "pattern",
        }
        for slug, mode in learning_modes.items():
            first = start(slug, mode, "all-badges-" + uuid4().hex)
            sequence = 1
            retry_answer, retry_options = expected_answer(slug, 1, 99)
            wrong = next(value for value in retry_options if value != retry_answer)
            event(first, sequence, "round_result", success=False, details={
                "problem_id": f"{problem_prefix[slug]}-1-99", "level": 1,
                "rule_id": {
                    "muk-jji-ppa": "muk-rps", "finger-count": "count-0-10",
                    "number-play": "number-order", "pattern-order": "pattern-match",
                }[slug], "used_hint": False, "touch_events": 0,
                "selected_answer": wrong, "attempt_index": 1,
            })
            sequence += 1
            event(first, sequence, "round_result", success=True, details={
                "problem_id": f"{problem_prefix[slug]}-1-99", "level": 1,
                "rule_id": {
                    "muk-jji-ppa": "muk-rps", "finger-count": "count-0-10",
                    "number-play": "number-order", "pattern-order": "pattern-match",
                }[slug], "used_hint": False, "touch_events": 0,
                "selected_answer": retry_answer, "attempt_index": 2,
            })
            sequence += 1
            for level in range(1, len(GAME_RULES[slug][1]) + 1):
                rule_id = GAME_RULES[slug][1][level - 1]
                for index in range(3):
                    answer, _ = expected_answer(slug, level, index)
                    event(first, sequence, "round_result", success=True, details={
                        "problem_id": f"{problem_prefix[slug]}-{level}-{index}",
                        "level": level, "rule_id": rule_id, "used_hint": False,
                        "touch_events": 0, "selected_answer": answer,
                        "attempt_index": sequence,
                    })
                    sequence += 1
            event(first, sequence, "session_ended")

            second = start(slug, mode, "all-badges-" + uuid4().hex)
            event(second, 1, "round_result", success=True, details={
                "problem_id": f"{problem_prefix[slug]}-1-99", "level": 1,
                "rule_id": {
                    "muk-jji-ppa": "muk-rps", "finger-count": "count-0-10",
                    "number-play": "number-order", "pattern-order": "pattern-match",
                }[slug], "used_hint": False, "touch_events": 0,
                "selected_answer": retry_answer, "attempt_index": 1,
            })
            event(second, 2, "session_ended")

            third = start(slug, mode, "all-badges-" + uuid4().hex)
            event(third, 1, "session_ended")

        rps_sessions = []
        rps_rounds = {
            "WIN": [("ROCK", "ROCK", False), ("ROCK", "SCISSORS", True),
                    ("SCISSORS", "PAPER", True), ("PAPER", "ROCK", True)],
            "LOSE": [("ROCK", "PAPER", True), ("SCISSORS", "ROCK", True),
                     ("PAPER", "SCISSORS", True)],
            "DRAW": [("PAPER", "PAPER", True), ("ROCK", "ROCK", True)],
        }
        for mode, rounds in rps_rounds.items():
            session = start("rock-paper-scissors", mode, "all-badges-" + uuid4().hex)
            rps_sessions.append(session)
            for sequence, (player, opponent, success) in enumerate(rounds, start=1):
                event(session, sequence, "round_result", success=success, details={
                    "mode": mode, "player": player, "opponent": opponent,
                })
            event(session, len(rounds) + 1, "session_ended")

        expression = start("imagination-expression", "CREATE", "all-badges-" + uuid4().hex)
        for sequence, activity_id in enumerate(("number-paint", "magic-garden", "block-workshop"), start=1):
            event(expression, sequence, "creative_activity_started", details={"activity_id": activity_id})
        event(expression, 4, "creative_work_saved", details={
            "activity_id": "number-paint", "work_id": "all-badges-work",
            "revision": 1, "status": "draft", "content_count": 1,
        })
        event(expression, 5, "session_ended")

        status, rewards = self.api.request(
            "GET", f"/api/sessions/{expression['id']}/rewards",
            token=expression["session_token"],
        )
        self.assertEqual(status, 200, rewards)
        active_slugs = {rule.slug for rule in active_badge_rules()}
        earned_slugs = [item["slug"] for item in rewards["badges"]]
        self.assertEqual(len(active_slugs), 70)
        self.assertEqual(len(earned_slugs), len(set(earned_slugs)))
        self.assertEqual(set(earned_slugs), active_slugs)
        self.assertEqual(rewards["earned_badge_count"], 70)
        self.assertEqual(
            {theme["theme_slug"] for theme in rewards["themes"] if theme["unlocked"]},
            {"sprout-hill", "magic-spring", "rainbow-bridge", "cloud-garden", "starlight-palace"},
        )
        self.assertEqual(
            [theme["required_badges"] for theme in rewards["themes"]],
            [4, 8, 11, 21, 34],
        )


if __name__ == "__main__":
    unittest.main()
