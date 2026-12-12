"""
PIKIPICK 학습 놀이 검증 단위 테스트.

DB 접속 없이 실행 가능.

실행:
python -m unittest backend.test_learning_validation -v
"""

import unittest

from backend.learning_validation import (
    GAME_RULES,
    LearningValidationError,
    expected_answer,
    validate_learning_round,
)


class LearningRoundValidationTests(unittest.TestCase):

    def make_details(
        self,
        slug,
        level,
        index,
        selected,
    ):
        prefix, rules, _ = GAME_RULES[slug]

        return {
            "problem_id": f"{prefix}-{level}-{index}",
            "level": level,
            "rule_id": rules[level - 1],
            "selected_answer": selected,
            "used_hint": False,
            "touch_events": 0,
        }

    def test_all_levels_multiple_indices(self):
        for slug, (_, rules, mode) in GAME_RULES.items():
            for level in range(1, len(rules) + 1):
                for index in (0, 1, 2, 5, 11, 25, 99):

                    with self.subTest(
                        slug=slug,
                        level=level,
                        index=index,
                    ):
                        answer, options = expected_answer(
                            slug,
                            level,
                            index,
                        )

                        details = self.make_details(
                            slug,
                            level,
                            index,
                            answer,
                        )

                        validate_learning_round(
                            slug,
                            mode,
                            "round_result",
                            1,
                            True,
                            details,
                        )

                        if isinstance(answer, list):
                            wrong_value = next(value for value in options if value not in answer)
                            wrong = [wrong_value, answer[1]]
                        else:
                            wrong = next(
                                (
                                    value
                                    for value in options
                                    if value != answer
                                ),
                                None,
                            )

                        if wrong is not None:
                            details["selected_answer"] = wrong

                            # 정상 오답은 허용
                            validate_learning_round(
                                slug,
                                mode,
                                "round_result",
                                1,
                                False,
                                details,
                            )

                            # 오답을 정답으로 보내면 거절
                            with self.assertRaises(
                                LearningValidationError
                            ):
                                validate_learning_round(
                                    slug,
                                    mode,
                                    "round_result",
                                    1,
                                    True,
                                    details,
                                )

    def test_reject_malformed_data(self):
        slug = "number-play"

        answer, _ = expected_answer(
            slug,
            3,
            2,
        )

        details = self.make_details(
            slug,
            3,
            2,
            answer,
        )

        invalid_values = [
            ("rule_id", "wrong"),
            ("level", 2),
            ("selected_answer", True),
            ("used_hint", "false"),
            ("touch_events", -1),
            ("problem_id", "number-3-9999999"),
        ]

        for key, invalid_value in invalid_values:
            changed = dict(
                details,
                **{key: invalid_value},
            )

            with self.subTest(key=key):
                with self.assertRaises(
                    LearningValidationError
                ):
                    validate_learning_round(
                        slug,
                        "ADD",
                        "round_result",
                        1,
                        True,
                        changed,
                    )

        invalid_requests = [
            ("WIN", "round_result", 1, True),
            ("ADD", "wrong_type", 1, True),
            ("ADD", "round_result", None, True),
            ("ADD", "round_result", 1, None),
        ]

        for (
            mode,
            event_type,
            round_index,
            success,
        ) in invalid_requests:
            with self.assertRaises(
                LearningValidationError
            ):
                validate_learning_round(
                    slug,
                    mode,
                    event_type,
                    round_index,
                    success,
                    details,
                )

    def test_boundary_ranges_and_pattern_memory_contract(self):
        for level, low, high in ((1, 0, 10), (2, 11, 20), (3, 21, 30), (4, 31, 50)):
            for index in (0, 1, 7, 99):
                answer, options = expected_answer("finger-count", level, index)
                self.assertGreaterEqual(answer, low)
                self.assertLessEqual(answer, high)
                self.assertEqual(len(options), 4)
                self.assertIn(answer, options)

        for index in range(30):
            answer, _ = expected_answer("number-play", 5, index)
            self.assertGreaterEqual(answer, 0)

        answer, options = expected_answer("pattern-order", 5, 0)
        self.assertEqual(answer, ["●", "■"])
        self.assertEqual(len(options), 3)
        details = self.make_details("pattern-order", 5, 0, answer)
        validate_learning_round("pattern-order", "PATTERN", "round_result", 1, True, details)

if __name__ == "__main__":
    unittest.main()
