import unittest

from backend.reward_policy import (
    THEMES,
    calculate_theme_states,
    compare_theme_thresholds,
)
from backend.reward_rules import badge_counts


class RewardPolicyTests(unittest.TestCase):

    def test_five_theme_mappings(self):
        self.assertEqual(
            [theme.phaser_id for theme in THEMES],
            ["sprout", "spring", "bridge", "castle", "gate"],
        )

    def test_first_theme_always_open(self):
        states = calculate_theme_states({}, 0, set())

        self.assertTrue(states[0]["unlocked"])
        self.assertTrue(
            all(not item["unlocked"] for item in states[1:])
        )

    def test_eligible_is_not_automatically_unlocked(self):
        states = calculate_theme_states(
            {"magic-spring": 4},
            5,
            set(),
        )

        self.assertTrue(states[1]["eligible"])
        self.assertFalse(states[1]["unlocked"])

    def test_persisted_unlock(self):
        states = calculate_theme_states(
            {"magic-spring": 4},
            5,
            {"magic-spring"},
        )

        self.assertTrue(states[1]["unlocked"])

    def test_no_skipping_locked_regions(self):
        states = calculate_theme_states(
            {"rainbow-bridge": 11},
            20,
            {"rainbow-bridge"},
        )

        self.assertFalse(states[2]["unlocked"])

    def test_reject_negative_badges(self):
        with self.assertRaises(ValueError):
            calculate_theme_states({}, -1, set())

    def test_catalog_and_threshold_simulation(self):
        self.assertEqual(badge_counts(), {
            "total": 71,
            "active_candidates": 67,
            "inactive_drafts": 4,
        })
        scenarios = compare_theme_thresholds()
        self.assertEqual(len(scenarios), 3)
        self.assertTrue(all(item["single_game_reachable"] for item in scenarios))
        self.assertEqual(
            min(scenarios[0]["capacities"].values()),
            11,
        )
        self.assertEqual(scenarios[0]["minimum_validated_sessions"], 3)
        self.assertEqual(scenarios[0]["minimum_validated_rounds"]["rock-paper-scissors"], 7)
        self.assertEqual(scenarios[0]["minimum_hint_free_rounds"]["number-play"], 15)


if __name__ == "__main__":
    unittest.main()
