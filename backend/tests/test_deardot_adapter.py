import unittest
from datetime import datetime, timezone
from uuid import uuid4
from backend.deardot_adapter import ObservedAttempt, project_observations


class AdapterTests(unittest.TestCase):
    def test_simultaneous_legacy_events_do_not_imply_outcome_order(self):
        when = datetime(2026, 1, 1, tzinfo=timezone.utc)
        attempts = [ObservedAttempt(event_id=uuid4(), occurred_at=when, success=False),
                    ObservedAttempt(event_id=uuid4(), occurred_at=when, success=True)]
        result = project_observations(activity_slug='finger-count', activity_version='1.0.0',
            origin=None, lifecycle='completed', data_origin='synthetic', attempts=attempts)
        self.assertEqual(result.attempt_count, 2)
        self.assertIsNone(result.first_result)
        self.assertIsNone(result.last_result)

    def test_explicit_round_attempt_order_and_incomplete_identifiers(self):
        fields = dict(activity_slug='finger-count', activity_version='1.0.0',
                      origin='teacher_planned', lifecycle='completed', data_origin='synthetic')
        round_id = uuid4()
        first = ObservedAttempt(event_id=uuid4(), attempt_id=uuid4(), attempt_no=1,
                                occurred_at=datetime(2026, 1, 2, tzinfo=timezone.utc), success=False)
        second = ObservedAttempt(event_id=uuid4(), attempt_id=uuid4(), attempt_no=2,
                                 occurred_at=datetime(2026, 1, 1, tzinfo=timezone.utc), success=True)
        result = project_observations(**fields, attempts=[second, first], logical_round_id=round_id)
        self.assertEqual((result.first_result, result.last_result), (False, True))
        self.assertEqual(result.source_attempt_ids, [first.attempt_id, second.attempt_id])
        self.assertEqual(result.logical_round_id, round_id)
        self.assertEqual(result.contract_version, '1.1')
        with self.assertRaises(ValueError):
            project_observations(**fields, attempts=[first])
        incomplete = ObservedAttempt(event_id=uuid4(), attempt_id=uuid4(),
                                     occurred_at=datetime(2026, 1, 1, tzinfo=timezone.utc))
        with self.assertRaises(ValueError):
            project_observations(**fields, attempts=[incomplete], logical_round_id=round_id)

    def test_missing_zero_and_recorded_results_remain_distinct(self):
        fields = dict(activity_slug='finger-count', activity_version='1.0.0',
                      origin=None, lifecycle='completed', data_origin='synthetic')
        self.assertIsNone(project_observations(**fields, attempts=None).attempt_count)
        empty = project_observations(**fields, attempts=[])
        self.assertEqual(empty.attempt_count, 0)
        self.assertIsNone(empty.help_used)
        later = ObservedAttempt(event_id=uuid4(), occurred_at=datetime(2026, 1, 2, tzinfo=timezone.utc), success=True, help_used=False)
        earlier = ObservedAttempt(event_id=uuid4(), occurred_at=datetime(2026, 1, 1, tzinfo=timezone.utc), success=False, help_used=None)
        result = project_observations(**fields, attempts=[later, earlier])
        self.assertEqual((result.attempt_count, result.first_result, result.last_result), (2, False, True))
        self.assertIsNone(result.help_used)
        self.assertEqual(result.source_event_ids, [earlier.event_id, later.event_id])
        self.assertIsNone(result.interpretation)
        with self.assertRaises(ValueError):
            project_observations(**fields, attempts=[later, later])
