# 공식 배지·테마 최종 정합성 사전 점검

작성 범위: 기존 문서·소스·Git 이력·저장된 읽기 전용 preflight 결과를 대조했다. DB 쓰기, 시드 실행, Git 변경은 하지 않았다.

## 1. 공식 배지 매핑과 테마별 배정

| 항목 | 확인 결과 | 판정 |
|---|---|---|
| PNG와 후보 slug | 공식 PNG 70개, catalog slug 70개, backend 후보 규칙과 70개 매칭. 이미지 누락 0개 | 이미지-후보 규칙 매핑은 확인됨 |
| 배지 ID | 배지 패키지 CSV의 `db_badge_id`는 비어 있고 `FEATURE-099`는 `draft_visual_assignment_not_db_verified`로 기록 | 실제 운영 DB ID는 미확인. preflight의 `prepared_id`는 slug에서 생성한 UUID이며 기존 DB ID의 증거가 아님 |
| 테마별 디자인 배정 | badge catalog에는 번호·이름·slug·활성 후보·이미지 경로가 있고 테마 분류나 표시 순서 필드가 없음. 11월 26일 적용 기록과 Git 이력에서도 테마별 배지 배정표를 찾지 못함 | 미확인. 배지 번호 순서를 테마별 순서로 해석할 근거 없음 |
| 누적 해금과 배지 등장 | DB 해금 정책은 획득 배지 수를 기준으로 한다. 이는 특정 테마 콘셉트에 어떤 배지 그림을 배정하거나 상자에서 어떤 순서로 보여줄지와 별개다 | 별도 테마-배지 매핑 자료가 필요 |

확인한 근거는 `frontend/docs/features/FEATURE-099_배지70종_공식에셋통합.md`, `frontend/src/game/rewards/badgeImageCatalog.ts`, `backend/reward_catalog_preflight.json`이다. FEATURE-099는 70개 이미지/slug 검증은 확인하지만 운영 DB UUID와 이미지의 최종 의미 매핑은 미검증이라고 명시한다. 접근 가능한 Git 이력 검색에서도 별도 매핑 내역은 확인되지 않았다.

## 2. 68~70번 상상표현 배지 조건 변경안

공식 PNG와 현재 slug는 유지하는 검토안이다. 실제 `badge_id`가 기존 DB에서 확인되지 않았으므로 UUID 보존 여부는 DB 복구 후 slug별 대조가 필요하다. 아래 조건은 제안일 뿐 현재 규칙을 수정하지 않았다.

| 번호 | 기존 slug | 현재 초안 | 제안 조건 | 근거 이벤트 | 점수·정답률 요구 |
|---:|---|---|---|---|---|
| 68 | `draft-v1:EXPRESSION:experience` | 상상표현 활동 경험 | 6개 활동 중 하나를 시작한 기록 1회 | `creative_activity_started` | 없음 |
| 69 | `draft-v1:EXPRESSION:ROCK` | ROCK 창작 조건 초안 | 서로 다른 작품 1개 이상을 저장하거나 완료한 기록. 동일 work ID의 반복 저장은 한 작품으로 계산 | `creative_work_saved` 또는 `creative_work_completed`의 고유 `work_id` | 없음 |
| 70 | `draft-v1:EXPRESSION:SCISSORS` | SCISSORS 창작 조건 초안 | 6개 중 서로 다른 활동 유형 3개 이상을 시작한 기록 | `creative_activity_started`의 고유 `activity_id` 3종 | 없음 |

이 안은 참여(68)·창작(69)·탐색(70)을 분리한다. 작품 내용이나 아동 입력 텍스트는 전송하지 않고 기존 마일스톤 메타데이터만 사용한다. 69·70번의 작품 저장 및 활동 시작 이벤트는 수집 계약에 존재하지만 현재 서버 `reward_service`에는 `expression_work` 판정기가 없으며, 68번도 후보 플래그는 비활성이다. 그러므로 셋 모두 지금의 실제 지급 규칙은 아니다. `EXPRESSION:PAPER`는 공식 이미지가 없어 추가하지 않는다.

## 3. 테마 해금 수치 비교

순서는 `sprout-hill → magic-spring → rainbow-bridge → cloud-garden → starlight-palace`다.

| 테마 | 기존 TiDB 스냅샷 수치 | 스냅샷 활성 | 코드의 migrate 기본 제안 | 사용자 확인 | 현재 승인 판단 |
|---|---:|:---:|---:|---:|---|
| 새싹 언덕 | 0 | 아니오 | 0 | 4개 | 4개가 최신 확인값. 기존 0은 비활성 과거값 |
| 마법 샘 | 4 | 아니오 | 1 | 없음 | 미확정 |
| 무지개 다리 | 11 | 아니오 | 2 | 없음 | 미확정 |
| 구름 정원 | 21 | 아니오 | 3 | 없음 | 미확정 |
| 별빛 궁전 | 34 | 아니오 | 4 | 없음 | 미확정 |

preflight는 나머지 네 테마에 대한 승인 수치를 별도 확인하지 못했다고 명시한다. 코드 제안 `(0,1,2,3,4)`이나 DB 스냅샷 `(0,4,11,21,34)`를 최종 정책으로 승격하지 않는다. 따라서 새싹 언덕 4개 외 네 수치는 승인 전 미확정이다.

## 4. TiDB 한글 문자셋 점검

| 확인 지점 | 확인 결과 |
|---|---|
| 백엔드 연결 설정 | SQLAlchemy URL이 `charset=utf8mb4`를 지정 |
| 마이그레이션 DDL | 네 보상 테이블이 `DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin`으로 선언됨 |
| 테마명 소스 | `reward_policy.py`의 다섯 테마명은 정상 한글 코드포인트와 일치 |
| preflight JSON | `theme_name` 다섯 값은 실제로 ASCII 물음표 문자 `?`를 포함. preflight 생성기는 `ensure_ascii=False` JSON을 UTF-8로 직접 기록하므로 단순 터미널 글꼴 표시 문제로 보이지 않음 |
| 현재 DB 원본 대조 | 현재 연결 시도는 `database_unavailable`로 실패. 접속 설정 존재와 CA 파일은 확인했으나 서버 변수, 실제 테이블 collation, `HEX(theme_name)`를 이번 세션에서 조회하지 못함 |

따라서 **저장된 preflight 스냅샷에는 물음표 대체가 들어간 것이 확인되지만, 현재 TiDB의 실제 저장 바이트가 손상됐는지는 판정 보류**다. 스냅샷 생성 당시 원본 행에 이미 `?`가 있었을 가능성이 높지만, 실제 DB의 `SHOW CREATE TABLE`, 세션 문자셋 변수, `HEX(CAST(theme_name AS BINARY))`를 다시 읽어야 확정할 수 있다. 스키마 기본값과 클라이언트 설정은 utf8mb4로 올바르게 선언되어 있으나 기존 테이블의 실제 설정까지 증명하지는 않는다.

## 5. 반영 전 최종 상태

| 확인 대상 | 상태 |
|---|---|
| 이미지 70개 ↔ 후보 slug | 일대일 매칭 확인 |
| 실제 운영 UUID 및 과거 ID 보존 | 미확인. CSV ID 비어 있음, preflight UUID는 생성값 |
| 기존 테마별 배지 디자인/등장 순서 | 자료에서 발견되지 않음 |
| 새싹 언덕 최초 해금 | 4개 배지로 사용자 확인 |
| 나머지 테마 수치 | 미확정, 승인 필요 |
| 상상표현 69·70번 조건 | 위 제안안만 작성, 미적용 |
| DB 한글 저장 상태 | 스냅샷의 `?` 확인, 현재 DB 원본은 연결 불가로 미확정 |
| DB 시드·활성화·Git | 실행하지 않음 |

실제 반영 전에 필요한 확인은 (1) 과거 공식 배지-테마 배정표 또는 승인, (2) 69·70번 조건 승인, (3) 나머지 네 테마 배지 수 승인, (4) TiDB 연결 복구 후 읽기 전용 문자셋/HEX 확인, (5) 기존 ID가 있을 경우 slug별 UUID 대조다.
