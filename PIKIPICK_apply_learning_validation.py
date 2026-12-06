
"""
PIKIPICK 학습 놀이 4종 백엔드 검증 자동 적용.

실행:
    python PIKIPICK_apply_learning_validation.py

기능:
- 학습 놀이 4종 정답 검증 코드 생성
- FastAPI main.py 연결
- 단위 테스트 생성 및 실행
- 기존 main.py 백업
- 테스트 실패 시 수정 내용 복구

주의:
- 데이터베이스는 수정하지 않음
- 신규 놀이의 실제 DB 전송은 활성화하지 않음
"""

from __future__ import annotations

import ast
from datetime import datetime
from pathlib import Path
import shutil
import subprocess
import sys


ROOT = Path(r"C:\Users\mbc\Desktop\PIKIPICK")

MAIN = ROOT / "backend" / "main.py"

VALIDATOR = ROOT / "backend" / "learning_validation.py"

TEST = ROOT / "backend" / "test_learning_validation.py"

BACKUP = (
    ROOT
    / "repair-backup"
    / (
        "learning-backend-"
        + datetime.now().strftime("%Y%m%d-%H%M%S")
    )
)


# ============================================================
# 1. 학습 놀이 정답 검증 코드
# ============================================================

VALIDATOR_CODE = '''"""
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
'''


# ============================================================
# 2. 자동 테스트 코드
# ============================================================

TEST_CODE = '''"""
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


if __name__ == "__main__":
    unittest.main()
'''


# ============================================================
# 3. backend/main.py에 연결할 코드
# ============================================================

IMPORT_LINE = (
    "from .learning_validation import "
    "LearningValidationError, GAME_RULES, "
    "validate_learning_round"
)

FUNCTION_ANCHOR = (
    "def version_config(version: ActivityVersion):"
)

RPS_ANCHOR = (
    '    if activity.slug == "rock-paper-scissors" '
    'and payload.event_type == "round_result":'
)

VALIDATION_HOOK = '''    if activity.slug in GAME_RULES:
        try:
            validate_learning_round(
                activity.slug,
                session.mode,
                payload.event_type,
                payload.round_index,
                payload.success,
                payload.details,
            )
        except LearningValidationError as error:
            raise HTTPException(
                422,
                str(error),
            ) from error
        return
'''


# ============================================================
# 4. 실제 파일 수정 및 테스트
# ============================================================

def main() -> int:

    print("=== PIKIPICK LEARNING VALIDATION PATCH ===")

    # main.py 존재 여부
    if not MAIN.is_file():
        print("STOP: backend/main.py 파일이 없습니다.")
        return 1

    source = MAIN.read_text(
        encoding="utf-8-sig"
    )

    # 예상한 기존 코드가 있는지 확인
    if (
        source.count(FUNCTION_ANCHOR) != 1
        or source.count(RPS_ANCHOR) != 1
    ):
        print(
            "STOP: main.py 구조가 예상과 다릅니다."
        )
        print("기존 파일을 수정하지 않았습니다.")
        return 1

    # 중복 설치 방지
    if (
        IMPORT_LINE in source
        or VALIDATOR.exists()
        or TEST.exists()
    ):
        print(
            "STOP: 학습 놀이 검증 코드가 "
            "이미 존재할 수 있습니다."
        )
        print("중복 수정을 방지했습니다.")
        return 1

    if (
        "from fastapi import" not in source
        or "HTTPException" not in source
    ):
        print(
            "STOP: FastAPI import 구조가 예상과 다릅니다."
        )
        return 1

    # 기존 검증 함수 앞에 import 추가
    edited = source.replace(
        FUNCTION_ANCHOR,
        IMPORT_LINE + "\n\n" + FUNCTION_ANCHOR,
        1,
    )

    # 기존 가위바위보 검증 앞에 학습 놀이 검증 추가
    edited = edited.replace(
        RPS_ANCHOR,
        VALIDATION_HOOK + RPS_ANCHOR,
        1,
    )

    # 실제 파일을 저장하기 전에 문법 검사
    try:
        ast.parse(
            edited,
            filename="backend/main.py",
        )

        ast.parse(
            VALIDATOR_CODE,
            filename="backend/learning_validation.py",
        )

        ast.parse(
            TEST_CODE,
            filename="backend/test_learning_validation.py",
        )

    except SyntaxError as error:
        print(
            "STOP: 코드 문법 검사 실패:",
            error,
        )
        print("기존 파일을 수정하지 않았습니다.")
        return 1

    # 백업 폴더 생성
    BACKUP.mkdir(
        parents=True,
        exist_ok=True,
    )

    shutil.copy2(
        MAIN,
        BACKUP / "main.py",
    )

    print("BACKUP:", BACKUP)

    try:
        # 검증 파일 생성
        VALIDATOR.write_text(
            VALIDATOR_CODE,
            encoding="utf-8",
        )

        # 테스트 파일 생성
        TEST.write_text(
            TEST_CODE,
            encoding="utf-8",
        )

        # main.py 연결
        MAIN.write_text(
            edited,
            encoding="utf-8",
        )

        # 단위 테스트 실행
        tests = subprocess.run(
            [
                sys.executable,
                "-m",
                "unittest",
                "backend.test_learning_validation",
                "-v",
            ],
            cwd=ROOT,
            check=False,
        )

        if tests.returncode != 0:
            raise RuntimeError(
                "단위 테스트 실패: "
                f"{tests.returncode}"
            )

    except Exception as error:
        # 실패 시 기존 파일 복원
        MAIN.write_text(
            source,
            encoding="utf-8",
        )

        VALIDATOR.unlink(
            missing_ok=True,
        )

        TEST.unlink(
            missing_ok=True,
        )

        print("=== ROLLED BACK ===")
        print("ERROR:", error)
        print("BACKUP:", BACKUP)

        return 1

    print()
    print("=== PATCH SUCCESS ===")
    print("BACKUP:", BACKUP)
    print("VALIDATOR:", VALIDATOR)
    print("TEST:", TEST)
    print("MAIN_HOOK_CONNECTED: True")
    print("UNIT_TESTS_PASSED: True")
    print("DATABASE_UNCHANGED: True")
    print("NEW_GAME_TRANSMISSION_STILL_DISABLED: True")

    print()
    print("다음 단계: FastAPI 재시작 및 API 검증")

    return 0


if __name__ == "__main__":
    sys.exit(main())

