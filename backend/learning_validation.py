"""
PIKIPICK 학습 놀이 정답 검증.

프론트엔드의 문제 생성 규칙을 서버에서 재현한다.

지원 놀이:
- 묵찌빠
- 손가락 수 세기
- 숫자 놀이
- 패턴·순서 놀이

주의:
이 검증은 제출된 문제 ID와 선택 답안의 일관성을 검사한다.
아동의 실제 플레이 여부나 신원 인증까지 증명하지는 않는다.
"""

from __future__ import annotations

import re
from typing import Any


class LearningValidationError(ValueError):
    """학습 놀이 결과 검증 실패."""


GAME_RULES = {
    "muk-jji-ppa": (
        "muk",
        (
            "muk-rps",
            "muk-attack",
            "muk-match",
            "muk-duel",
        ),
        "ATTACK",
    ),
    "finger-count": (
        "count",
        (
            "count-0-10",
            "count-11-20",
            "count-21-30",
            "count-31-50",
        ),
        "COUNT",
    ),
    "number-play": (
        "number",
        (
            "number-order",
            "number-compare",
            "number-add",
            "number-subtract",
            "number-mixed",
        ),
        "ADD",
    ),
    "pattern-order": (
        "pattern",
        (
            "pattern-match",
            "pattern-ab",
            "pattern-abc",
            "pattern-complex",
            "pattern-memory",
        ),
        "PATTERN",
    ),
}


GESTURES = ("ROCK", "SCISSORS", "PAPER")

BEATS = {
    "ROCK": "SCISSORS",
    "SCISSORS": "PAPER",
    "PAPER": "ROCK",
}

SYMBOLS = ("●", "■", "▲", "★")

PROBLEM_ID = re.compile(
    r"^(muk|count|number|pattern)-([1-5])-(0|[1-9][0-9]{0,5})$"
)


def number_options(answer: int) -> set[int]:
    return {
        answer,
        max(0, answer - 1),
        answer + 1,
        answer + 2,
    }


def expected_answer(
    slug: str,
    level: int,
    index: int,
) -> tuple[Any, set[Any]]:
    """
    기존 TypeScript의 문제 생성 규칙으로
    정답과 선택지를 계산한다.
    """

    # --------------------------------------------------------
    # 묵찌빠
    # --------------------------------------------------------
    if slug == "muk-jji-ppa":
        opponent = GESTURES[index % 3]

        if level in (3, 4):
            answer = opponent
        else:
            answer = next(
                gesture
                for gesture, defeated in BEATS.items()
                if defeated == opponent
            )

        return answer, set(GESTURES)

    # --------------------------------------------------------
    # 손가락 수 세기
    # --------------------------------------------------------
    if slug == "finger-count":
        if level == 1:
            low, high = 0, 10
        elif level == 2:
            low, high = 11, 20
        elif level == 3:
            low, high = 21, 30
        else:
            low, high = 31, 50

        answer = low + (
            (index * 3 + level) % (high - low + 1)
        )

        options = {
            answer,
            max(low, answer - 1),
            min(high, answer + 1),
            min(high, answer + 2),
        }

        return answer, options

    # --------------------------------------------------------
    # 숫자 놀이
    # --------------------------------------------------------
    if slug == "number-play":

        # 1단계: 빠진 숫자 찾기
        if level == 1:
            answer = 2 + ((index * 2) % 7)

        # 2단계: 큰 수 찾기
        elif level == 2:
            left = 3 + ((index * 3) % 8)
            right = 2 + ((index * 5) % 9)

            answer = max(left, right)

        # 3단계: 덧셈
        elif level == 3:
            left = 1 + (index % 5)
            right = 1 + ((index + 2) % 5)

            answer = left + right

        # 4단계: 뺄셈
        elif level == 4:
            left = 4 + (index % 6)

            right = (
                1
                + ((index + 1) % min(4, left))
            )

            answer = left - right

        # 5단계: 덧셈과 뺄셈
        else:
            left = 2 + (index % 7)
            right = 1 + ((index * 2) % 5)

            if index % 2 == 0:
                answer = left - right
            else:
                answer = left + right

        return answer, number_options(answer)

    # --------------------------------------------------------
    # 패턴·순서 놀이
    # --------------------------------------------------------
    if slug == "pattern-order":
        first = SYMBOLS[index % 3]
        second = SYMBOLS[(index + 1) % 3]
        third = SYMBOLS[(index + 2) % 3]

        answers = {
            1: first,
            2: second,
            3: second,
            4: third,
            5: second,
        }

        answer = answers[level]

        options = {
            answer,
            first,
            second,
            third,
        }

        return answer, options

    raise LearningValidationError(
        "Unknown learning activity"
    )


def validate_learning_round(
    slug: str,
    session_mode: str | None,
    event_type: str,
    round_index: int | None,
    success: bool | None,
    details: dict[str, Any],
) -> None:
    """
    학습 놀이 결과가 실제 문제 규칙과 일치하는지 확인한다.

    올바른 결과: 정상 반환
    잘못된 결과: LearningValidationError 발생

    여기서는 DB 저장이나 배지 지급을 수행하지 않는다.
    """

    if slug not in GAME_RULES:
        raise LearningValidationError(
            "Unsupported learning activity"
        )

    if event_type != "round_result":
        raise LearningValidationError(
            "Unsupported learning event type"
        )

    prefix, rules, required_mode = GAME_RULES[slug]

    if session_mode != required_mode:
        raise LearningValidationError(
            "Learning session mode is invalid"
        )

    if type(round_index) is not int or round_index < 1:
        raise LearningValidationError(
            "Round index is required"
        )

    if type(success) is not bool:
        raise LearningValidationError(
            "Round success must be boolean"
        )

    if not isinstance(details, dict):
        raise LearningValidationError(
            "Round details must be an object"
        )

    problem_id = details.get("problem_id")

    match = (
        PROBLEM_ID.fullmatch(problem_id)
        if isinstance(problem_id, str)
        else None
    )

    if not match or match.group(1) != prefix:
        raise LearningValidationError(
            "Problem id is invalid"
        )

    level = int(match.group(2))
    index = int(match.group(3))

    if (
        level > len(rules)
        or type(details.get("level")) is not int
        or details["level"] != level
    ):
        raise LearningValidationError(
            "Problem level is invalid"
        )

    if details.get("rule_id") != rules[level - 1]:
        raise LearningValidationError(
            "Problem rule id is inconsistent"
        )

    if type(details.get("used_hint")) is not bool:
        raise LearningValidationError(
            "Hint flag must be boolean"
        )

    touches = details.get("touch_events")

    if (
        type(touches) is not int
        or not 0 <= touches <= 100000
    ):
        raise LearningValidationError(
            "Touch count is invalid"
        )

    selected = details.get("selected_answer")

    if slug in ("finger-count", "number-play"):
        if type(selected) is not int:
            raise LearningValidationError(
                "Selected answer must be a number"
            )
    else:
        if not isinstance(selected, str):
            raise LearningValidationError(
                "Selected answer must be a string"
            )

    expected, options = expected_answer(
        slug,
        level,
        index,
    )

    if selected not in options:
        raise LearningValidationError(
            "Selected answer was not offered for this problem"
        )

    if success is not (selected == expected):
        raise LearningValidationError(
            "Learning round result does not match its answer"
        )
