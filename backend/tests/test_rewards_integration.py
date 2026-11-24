import json
import unittest
from uuid import uuid4

from sqlalchemy import create_engine, event, inspect, select
from sqlalchemy.pool import StaticPool

from backend.database import Database
from backend.migrate import apply_migrations, seed_activities, seed_learning_activities, seed_reward_catalog
from backend.models import Activity, ActivityVersion
from backend.tests.test_api import LiveApi


class RewardIntegrationTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)

        @event.listens_for(engine, "connect")
        def foreign_keys(connection, _record):
            connection.execute("PRAGMA foreign_keys=ON")

        apply_migrations(engine, include_rewards=True)
        seed_activities(engine)
        seed_learning_activities(engine, activate=True)
        seed_reward_catalog(engine, activate=True)
        self.database = Database(engine=engine)
        self.api = LiveApi(self.database)

    def tearDown(self):
        self.api.close()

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
        self.assertTrue(any(item["unlocked"] for item in rewards["themes"]))

        # Replaying an identical event is harmless and cannot create another badge.
        status, _ = self.api.request("POST", endpoint, payload, token)
        self.assertEqual(status, 200)
        _, repeated_rewards = self.api.request("GET", f"/api/sessions/{session['id']}/rewards", token=token)
        self.assertEqual(len(slugs), len(repeated_rewards["badges"]))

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


if __name__ == "__main__":
    unittest.main()
