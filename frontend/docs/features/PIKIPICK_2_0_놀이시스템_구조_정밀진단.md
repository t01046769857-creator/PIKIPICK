# PIKIPICK 2.0 놀이 시스템 구조 정밀 진단

기준: 2026-12-16 작업 트리. 이 문서는 코드와 기존 검수 기록의 읽기 전용 분석이다. 이번 조사에서 DB 변경, 서버 재시작, 테스트 재실행은 하지 않았다. 확인된 구현은 실제 화면 검증이나 TiDB 동시성 검증을 뜻하지 않는다. 기존 공통설계 DEC-01~17과 Phase 01 진행 문서는 정책·검수 근거이며, 시점이 오래된 진행 상태보다 현재 코드를 우선한다. 기존 16개 규칙 매핑의 정확한 독립 문서 위치는 이번 조사에서 확인하지 못했다.

## 1. 판단 요약

1. 가장 중요한 구조적 위험은 생명주기·결정·진행의 권위가 브라우저, 라우터, repository와 plan item JSON에 분산되어 있고, 확정 분량과 다음 문제 분량의 사용자가 다르다는 점이다.
2. 실제 아동의 auto 시작은 `phase01_api.py:start_item`에서 `data_origin != synthetic`이면 409다. 검수 정책을 운영 정책으로 간주할 수 없다.
3. 검수용 정책의 `decide_next`는 규칙 기반이다. LLM이나 모델 추론, 장기 학습자 모델, 실제 연령별 차등 정책으로 확인되지 않는다.
4. `review_recommendation.round_limit`은 다음 문제 생성에 쓰이지만 `plan_round_limit()`은 교사 `round_limit` 또는 최초 `review_decision.round_limit`을 쓴다. 같은 시점에서 서로 다른 완료 기준이 생긴다. 아래 예시는 코드 경로 분석이며 실제 재현 시험은 아니다.
5. 현재 구조만으로 모든 활동과 모든 장애 상황을 안전하게 지원한다고 결론낼 수 없다. 별도 테이블이 필수인지도 동시성·이력·조회 요구 검증 전에는 확정할 수 없다.

## 2. 실행 아키텍처와 놀이 매트릭스

```mermaid
flowchart LR
 T[교사 계획 UI] --> A[phase01_api 계획]
 A --> P[(계획·버전·항목)]
 U[아동 화면] --> S[POST 세션]
 S --> X[POST 항목 start]
 X --> P
 X --> R[(논리 라운드)]
 P --> F[LearningGames problemFor]
 F --> E[POST 이벤트]
 E --> V[서버 입력 검증]
 V --> W[보상 reconcile]
 W --> Z[plan sync와 검수 판단]
 Z --> P
 Z --> R
 P --> F
```

세션 생성과 계획 연결은 별도 HTTP 요청·commit이다(`frontend/src/game/learning/learningApiRecorder.ts:740`, `backend/main.py:721`, `backend/phase01_api.py:411`). 반면 이벤트·보상·계획 동기화는 `main.py:785`의 동일 세션과 최종 commit에 들어간다.

| 활동 및 식별 | 실제 실행 단위·판정 | 수준/분량 및 복원 | 코드상 참여·보상·미확인 |
|---|---|---|---|
| 가위바위보 `rock-paper-scissors` | 브라우저 reducer의 라운드, WIN/LOSE/DRAW와 상대 손으로 판정. 상대 선택은 `Math.random` | 별도 RPS 상태·기록 경로; 검수 분량 2/3/5, 최대 수준 1. 최초 문제 서버 확정 네 활동에 없음 | `round_result`, `session_ended`; 계획 전체 실행과 복원 미검증. `game/rules.ts`, `game/reducer.ts`, `backend/content_catalog.py` |
| 묵찌빠 `muk-jji-ppa` | 4단계의 RPS/공격권/같은 손/대결 문제. 상대·공격자 시나리오를 index로 재현 | 검수 2/3/4, 최대 4; 성공 시 다음 index, 오답 재도전. 서버 최초 설정 대상 | 입력·정답은 프론트와 `backend/learning_validation.py`가 각각 구현. 활동별 DB version 값과 종단 검증 미확인 |
| 수 세기 `finger-count` | 대상 수와 선택지 비교. 단계별 0–10/11–20/21–30/31–50, `(index*3+level)`로 결정 | 검수 2/4/6, 최대 4. 최초 및 다음 문제 서버 설정과 화면 연계 검수 기록 존재 | 실제 손동작·카메라 경로와 전체 생명주기 미검증. `learning/counting.ts`, `LearningGames.tsx` |
| 숫자 `number-play` | 빈 수·비교·더하기·빼기·혼합의 5단계 | 검수 2/4/6, 자동 최대 4로 5단계와 차이. 서버 최초 설정 대상 | 두 수준 범위의 차이는 사실이나 5단계 제외의 교육적 근거는 확인되지 않음. `learning/numbers.ts`, `review_orchestration.py` |
| 패턴 `pattern-order` | 같은 그림·AB·AAB/ABB/ABC·색/모양·복수 빈칸 5단계 | 검수 2/3/5, 자동 최대 4. 서버 최초 설정 대상 | 5단계는 배열 답안. 동일한 범위 차이와 근거 미확인. `learning/patterns.ts` |
| 상상표현 `imagination-expression` | 숫자 그림, 모양, 거울, 패턴 공방, 마법 정원, 블록 공방 6종. 선택·편집·작품 저장, 정답 필수 아님 | 작품은 브라우저 serializer, 시작/저장/완료의 거친 이벤트는 recorder. 네 문제형 최초 확정 대상 아님 | `participation_evidence_events`에 선언하면 저장 이벤트를 참여 증거로 받을 수 있음. 실제 전 활동 설정·화면 연결 미확인. `ImaginationExpressionPlay.tsx`, `creative/serializer.ts` |
| 리듬 | `game/rhythm.ts`와 오디오 경로 존재 | 독립 등록 활동·버전·완료 계약 확인 못 함 | 독립 활동으로 등록됐다고 추정하지 않음 |
| 그림책 `picture-book` | 카탈로그 및 검색/인기/추천 API | 라운드형 놀이 여부·계획/완료 계약 미확인 | `content_catalog.py`, `main.py:589` |

위 검수 분량은 최소/기본/최대 순서다. 공통 활동 slug와 `activity_versions.id/version/config`는 별개다. 실제 환경의 버전 ID, capability, 활성 상태 전체는 이번에 DB를 조회하지 않아 미확인이다. `content_catalog.py`의 기본 COMING_SOON은 활성 DB 버전으로 PLAYABLE로 표시될 수 있다.

## 3. 규칙·판단 및 충돌

| ID·근거 | 입력과 코드 조건 → 결과 | 집행·저장·한계 |
|---|---|---|
| 시작 DEC-03/05 | 활성 활동 버전, 담당 기관, 선행 항목 완료/취소, 진행 항목과 활성 세션 유무를 확인 | `phase01_api.py:411`; 별도 세션 생성 뒤 연결. 원자적 시작은 미구현 |
| 수동/자동 | `ActivitySpec`: auto와 `round_limit` 동시 제공 거부, 정수 분량 1~1000 | 계획 JSON. 활동별 교육적 적정 범위를 1~1000으로 승인했다는 근거는 없음 |
| cold start | 검수 `initial_review_decision`: 5/6/7 또는 null을 기록하지만 모두 초기 1단계, 활동별 baseline | `review_orchestration.py`; `review-2026-12-15`, `purpose=synthetic_review`, 발달 규준 아님 |
| 후속 판단 | 최근 success가 null이 아닌 관찰 3개; 첫 시도·무힌트 성공 3개면 level+1/count-1; 실패 또는 도움 또는 재시도 2개 이상이면 level-1/count+1/guided; 그 외 유지 | `play_orchestration.py:37`; 허용 범위 clamp. 근거는 개발·검수용 구현 주석 외 교육 근거 미확인. 한 관찰을 최대 한 번 어려움으로 센다 |
| 입력 누락/인식 | `success=None`은 3개 점수 관찰에서 제외, hint/attempt 없으면 각각 None | `observe_event`; 학습 `round_result` 자체는 bool 성공과 bool hint를 요구하므로 인식 불확실의 독립 이벤트·종단 처리는 미확인 |
| 권고 집행 | 합성 `review_decision`에서 성공 이벤트 후만 권고. 다음 번호는 UUID5, 수준 변경 시 문제 index 0, 같으면 +1 | `phase01_repository.py:241`; 관찰 최대 30개, 최근 추천 하나, `current_problem` 한 개, 입력 시 이력 append. 도움·속도는 화면 집행 확인 안 됨 |
| 수동 계획의 다음 문제 | 최초 문제 생성은 manual과 auto 둘 다 허용하지만 다음 문제 생성 블록은 `purpose=synthetic_review` 조건 안 | 수동 계획의 정상적인 다음 문제 확정 경로는 이 코드에서 확인되지 않음. `LearningGames.tsx:239`는 서버 `currentProblem` 없으면 대기 오류. 다른 경로 존재 여부 및 실제 재현 미검증 |
| 기존 로컬 수준 | 3회 이상 시도하고 독립 정답 2회 이상이면 다음 수준 제안 | `learning/storage.ts:126`. 서버의 3회 독립 정답과 별개이므로 같은 기준이 아니다. 실제 어떤 UI에서 표시·선택 가능한지 활동별 확인 필요 |
| 참여 DEC-01/10 | 버전 선언 이벤트, 기관·아동·계획 연결 확인 후 수신 시각의 서울 날짜 기록. 진입과 종료만으로 미인정 | `phase01_api.py:556`; PK는 아동+기관+날짜. 공통설계의 아동+날짜 기준과 다기관일 때 의미 차이 가능. 실제 프론트 호출 확인 못 함 |
| 안내 DEC-10 | 미완료 기능 또는 0~2일 full, 3~4 partial, 5~6 independent, 7일 이상 on_demand | `daily_guidance.py`; feature/version별 완료와 기관별 참여일 API 존재, 실사용 연결은 미확인 |
| 완료 DEC-02 | `session_ended` 시 완료 라운드 수 ≥ `plan_round_limit`이고 열린 라운드가 없으면 completed, 아니면 paused | `phase01_repository.py:306`; 활동 config의 completion 이벤트는 별도 완료 경로. 전체 활동 동등성 미검증 |
| 보상 DEC-11 | 검증된 이벤트로 배지 조건 계산, 배지 개수와 순서에 따라 해금 | `reward_service.py:184`; `player_badges`와 `player_theme_unlocks` unique. 코드는 누적 개수를 사용하나 승인 원본의 산정 의미는 별도 확인 필요. 기존 70·4/8/11/21/34 정책을 변경하는 결론이 아님 |
| 900초 | 프론트 상수 900, 계획 API는 설정된 2개 예산 및 10~15분 합 검증 | 서버 누적 실행시간 집행 확인 못 함. 문제 `duration_ms`와 실제 활동 구간은 다름 |

### 확정 분량과 권고 분량의 구체적 충돌

수 세기 검수 기본 4회에서 연속 독립 정답 3개가 기록되면 `decide_next`는 3회를 제안하고, 3번째 결과 이후 `event.round_index < proposed.round_limit`가 거짓이어서 4번째 문제를 만들지 않는다. 그러나 `plan_round_limit`은 최초 4회를 반환하므로 3개 완료 상태의 종료는 완료가 아닌 paused로 판정될 수 있다. 반대 방향의 권고 연장도 초기 완료 기준과 달라진다. 이는 소스 조건으로 도출한 **재현 필요 위험**이며 실제 사용자 데이터에서 발생했다고 확인한 것은 아니다. 또한 관찰의 단위가 논리 라운드가 아닌 결과 이벤트이므로 오답과 재시도가 최근 3개에 각각 들어간다.

난이도와 분량을 함께 변화시키는 ±1은 현재 `decide_next`의 결합된 개발 규칙이다. 분량을 줄이면서 난이도를 높이는 것이 아동에게 적절하다는 교육적 승인 근거, 연령별 검증 또는 충분한 실측 근거는 확인되지 않았다. 개발·검수용 정책 설계 허가는 운영 교육 규칙 승인과 구분한다.

### 우선순위 및 충돌 상태

| 상황 | 현재 확인한 경로 | 미해결 |
|---|---|---|
| 수동 분량 vs auto | 요청 검증이 둘의 동시 입력 거부 | 수동의 다른 교사 허용 범위와 후속 판단 전체 우선순위 미확인 |
| 범위 밖 권고 | 코드의 ReviewPolicy에서 clamp | 교사별 수준 범위와 활동 버전 규칙 전체 검증은 확인 안 됨 |
| 진행 중 난이도 | 성공 이벤트 뒤 다음 문제만 생성 | 오답·인식 오류·동시 요청에서 실제 상황 시험 필요 |
| 시간 제한 vs 완료 | 900초 누적 서버 집행 확인 안 됨 | 동시에 발생한 경우의 실질 우선순위 미구현/미확인 |
| 교사 진행 중 변경 | 시작·유아 선택된 계획 revision 교체 거부 | DEC-04의 감사 가능한 교사 개입·대체와 차이 |
| 네트워크 유실 | 원 client event ID 재전송과 기존 payload 비교 | 모든 중복 응답에서 보상 delta 일관성·화면 복원 검증 필요 |
| 완료 vs 보상 | 보상은 이벤트 근거로 reconcile, 계획 완료와 별도 | 보상 지급이 반드시 계획 완료를 의미하지 않음 |

## 4. 데이터 관계 및 이력

```mermaid
erDiagram
 INSTITUTIONS ||--o{ CLASSROOMS : owns
 INSTITUTIONS ||--o{ ENROLLED_CHILDREN : enrolls
 PLAYERS ||--o{ PHASE01_PLANS : assigned
 TEACHER_ACCOUNTS ||--o{ PHASE01_PLANS : creates
 PHASE01_PLANS ||--o{ PHASE01_PLAN_VERSIONS : revisions
 PHASE01_PLAN_VERSIONS ||--o{ PHASE01_PLAN_ITEMS : contains
 ACTIVITY_VERSIONS ||--o{ PHASE01_PLAN_ITEMS : identifies
 ACTIVITIES ||--o{ ACTIVITY_VERSIONS : versions
 PHASE01_PLAN_ITEMS ||--o{ PHASE01_ITEM_SESSIONS : links
 PLAY_SESSIONS ||--o| PHASE01_ITEM_SESSIONS : linked
 PLAY_SESSIONS ||--o{ PLAY_EVENTS : generates
 PHASE01_PLAN_ITEMS ||--o{ PHASE01_LOGICAL_ROUNDS : contains
 PHASE01_LOGICAL_ROUNDS ||--o{ PHASE01_ROUND_ATTEMPTS : contains
 PLAY_EVENTS ||--o| PHASE01_ROUND_ATTEMPTS : evidence
 PLAYERS ||--o{ PHASE01_PARTICIPATION_DAYS : participates
 PLAYERS ||--o{ PLAYER_BADGES : earns
 BADGE_DEFINITIONS ||--o{ PLAYER_BADGES : definition
 PLAYERS ||--o{ PLAYER_THEME_UNLOCKS : unlocks
 THEME_UNLOCK_RULES ||--o{ PLAYER_THEME_UNLOCKS : rule
```

| 데이터 | 현 위치·생성자 | 소비·제약 및 적합성 |
|---|---|---|
| 정책 정의 | 코드 `POLICIES`와 `decide_next`; 활동별 선언은 `activity_versions.config`; 교사 설정은 `phase01_plan_items.configuration` | 정책 코드 버전 문자열은 초기 판단에 있으나 원본 정책 전체 snapshot은 확인 안 됨 |
| 원본 관찰 | `play_events`의 success, details, duration, occurred/received; 아동 입력에서 서버 검증 후 생성 | 세션+client event와 sequence unique. 인식 오류·미평가를 전 활동에서 분리하는 계약 미확인 |
| 관찰 투영 | `configuration.review_observations`, 최근 30개 | JSON 전체 갱신. 과거 원본 이벤트는 별도 유지되지만 모든 관찰 판단 입력의 불변 snapshot 보장은 확인 안 됨 |
| 학습자 상태 | 별도 영속 학습자 모델은 확인 못 함; 현재 문제 수준, 최근 관찰이 항목 JSON; 로컬 LearningProgress | 계획 간·활동 간 근거 있는 상태 전이 확인 못 함. 누락을 0이나 발달 수준으로 추정하면 안 됨 |
| 권고 | `review_recommendation` 단일 JSON | 다음 판단에서 덮어씀. level/round_limit/assistance/reason/source_event_id/policy_version |
| 확정/적용 | `first_problem`, `current_problem`; 후자는 decision_id, source_event_id, round_id, activity version, level/index 및 applied | `applied`는 이벤트 접수 시 설정. 표시·실제 수행을 독립 증명하는 상태 머신은 아님 |
| 판단 이력 | `decision_history`는 current problem에 대한 이벤트 발생 시 append | 표시 전 중단된 결정·모든 권고의 불변 이력이 보장된 것은 아님. JSON 내부 ID의 DB FK·unique는 없음 |
| 참여·안내 | `phase01_participation_days`, `phase01_tutorial_progress`, `phase01_guidance_events` | 기관/아동/기능/버전과 origin 저장. 실제·합성·unknown과 legacy 계보 분리는 DEC-06 대비 부족 |
| 보상 | `badge_definitions`, `player_badges`, `theme_unlock_rules`, `player_theme_unlocks` | 아동별 badge/theme unique, source session 및 방문 시각. 별도 연출 상태의 전 과정은 이번에 미확인 |

`phase01_models.py`, `models.py`, `reward_models.py`의 선언 기준이다. FK의 실제 TiDB 집행·모든 삭제 정책·기존 레코드 출처는 이번에 다시 조회하지 않았다. `phase01_plan_items.configuration`의 서로 다른 성격을 한 JSON에 두면 초기 설계 변경은 작지만 이력 불변성·세부 참조 무결성·검색·버전 검증이 앱 로직과 행 잠금에 의존한다. 읽기/쓰기 분리와 보존 요구를 먼저 확정하고 JSON 구조화, 기존 테이블 확장, 별도 결정 저장소를 비교해야 한다.

## 5. 상태 전이와 호출 책임

| 객체 | 현 상태 → 사건/조건 → 결과·주체 | 누락 또는 위험 |
|---|---|---|
| 계획 | 생성 시 current_version=1; 미시작·미선택 조건 + expected_version 일치 → 새 revision | 진행 중 교사 개입 이력·사유는 현재 일반 revision 경로에서 차단 |
| 항목 | pending/paused → start → in_progress; pending 선택 → cancelled; in_progress → pause/완료 조건 → paused/completed | 원인별 중단이나 시스템 장애의 별도 상태·행위자 기록 미확인 |
| 세션 | 생성 active → `session_ended` → completed | `completed`는 세션 종료이며 계획 완료·성공과 동일하지 않음 |
| 라운드 | open → 근거 시도 존재 및 complete → completed; schema에는 cancelled | 자동 완료는 활동 config의 `round_completes_on_success`에 의존. 실패해도 유한 완료하는 활동의 계약 검토 필요 |
| 시도 | event 연결 후 immutable 행처럼 사용, `(round_id,attempt_no)`와 event unique | 별도 상태 전이는 확인 못 함 |
| 판단 | 권고 JSON → current_problem 확정 → 해당 결과 수신 시 applied/history | 권고·확정·표시·수행은 독립된 정식 상태 머신이 아님 |
| 튜토리얼 | guidance event `tutorial_completed` → feature/version 완료 행 | 재설정과 재안내 이벤트의 정식 모델·화면 연결은 미확인 |
| 보상·테마 | 서버 지급 → unique badge; 개수 충족 → unlock; discover 호출 → discovered_at | 연출 큐·연출 완료와 실제 지급의 전체 복구는 별도 조사 필요 |

호출 책임: `phase01_api.py:create_router` 내부는 인증, 계획 생성·revision·상태 전이 및 commit을 직접 수행한다. `main.py:save_event`는 검증·reward reconcile·`sync_play_event_to_plan` 및 commit을 직접 조정한다. `phase01_repository.py`는 잠금·조회·저장뿐 아니라 완료 판정과 검수 AI 권고·다음 라운드 확정도 수행한다. 서비스 책임이 실제 호출 경로에서 라우터와 repository에 걸쳐 있다.

| API | 호출/권한 | 주요 데이터·트랜잭션 |
|---|---|---|
| `POST /api/v1/daily/children/{player_id}/plans`, `PUT .../plans/{plan_id}`, `GET .../plans/{local_date}` | 교사 담당 관계; GET은 기관 토큰 가능 | 계획/revision/항목/허용 활동; version 충돌 409, 생성·수정 각 commit |
| `POST .../choices`, `POST .../choices/{item_id}/cancel` | 교사 또는 유효 기관 토큰 | 허용 활동·최대 개수, item ID 재사용 비교, 별도 commit |
| `POST /api/sessions` → `POST .../items/{item_id}/start` | 세션 토큰·기관 lease → 아동/기관 범위 | 각기 별도 commit; 연결 실패 시 생성 세션은 롤백되지 않음 |
| `POST /api/sessions/{id}/events` | 세션 토큰, 기관 lease; 이벤트 버전/내용 검증 | event + 보상 + plan sync 한 트랜잭션; 중복 ID/payload 비교 |
| `POST .../rounds`, `.../attempts`, `.../complete`, `.../transition/{transition}` | 아동 범위·현재 계획 확인 | 별도 요청별 commit; 자동 이벤트 투영과 세부 API가 공존 |
| `POST .../participation/{event_id}`, `POST .../guidance/events`, `GET .../guidance/{feature}/{version}` | 담당 교사 또는 기관 토큰 | 참여일과 안내 이력은 별도 호출·commit; 실제 프론트 호출 미확인 |
| `GET /api/sessions/{id}/rewards`, `POST .../themes/{slug}/discover`, 교사 dashboard GET | 각 세션 또는 교사 권한 | 지급/해금 조회 및 방문, 대시보드 projection. 모든 항목 소비 여부 미검증 |

일일 API 전체 접두사는 `/api/v1/daily/children/{player_id}/plans/{plan_id}`이며 위의 `...`은 해당 경로를 뜻한다. OpenAPI 생성 파일은 존재하나 모든 호출의 runtime validator 사용 여부는 전수 검증하지 않았다.

## 6. 트랜잭션·장애·재시도

| 사건 | 확인된 경계 | 위험·검증 필요 |
|---|---|---|
| 세션 생성 후 연결 실패 | 세션은 이미 commit, start 별도 transaction | orphan 세션 가능; 기존 세션 삭제 금지 |
| 이벤트 후 판단 실패 | event flush, reward, plan sync가 같은 요청 commit; 예외는 rollback | 실제 예외 및 지급까지 포함한 통합 실패 주입·TiDB 재확인 필요 |
| 응답 유실·재전송 | `client_event_id`와 payload 비교, unique 및 outbox | 결과가 이미 확정됐으면 동일 식별자로 재조회. retry/동시 충돌의 응답 형태 차이 검증 필요 |
| 다음 문제 확정 후 종료 | 항목 JSON과 round 저장, 재조회로 소비하는 코드 | 현재 문제·오답 시도·단말별 outbox 전 구간 복원은 미검증 |
| 두 요청 동시 라운드 | item `with_for_update`, `(item_id, ordinal)` unique, UUID5 | SQLite 잠금 의미와 TiDB 행 잠금은 다름; 실제 TiDB 동시 요청 검증 미실시 |
| 중복 보상 | `(player_id,badge_id)`, `(player_id,theme_rule_id)` unique | 경합 시 IntegrityError와 호출 측 재시도의 사용자 영향 검증 필요 |
| 교사 변경 | 계획 행 잠금, expected_version 비교, 진행 시 revision 거부 | 교육적 개입 기록은 별도 계약 필요 |
| 보상 연출 중 종료 | 서버 지급과 theme 발견 행은 존재 | animation queue의 재접속 일관성은 이 조사에서 확인 못 함 |

기존 `backend/tests/test_phase01_api.py`, `test_play_orchestration.py`, `test_rewards_integration.py`에 중복 요청·재개·70개 지급 테스트가 존재한다. 이번 조사에서 재실행하지 않았고, 테스트 이름만으로 실제 브라우저·TiDB 검증 통과라고 판정하지 않는다.

## 7. 공통설계 및 후보 비교

DEC-01~03·05는 참여/평가/완료와 선택적 capability를 분리한다. 현재 문제형 경로는 일부 구현됐지만 표현형 등 전체 공통 계약은 미완성이다. DEC-04는 교사 개입과 사유 이력을 요구하나 현재 진행 계획 revision은 거부한다. DEC-06·12는 실제/합성/unknown과 계보·원본/관찰/해석 분리를 요구하나 plan JSON과 `data_origin`의 현재 표현만으로 전 범위 충족을 입증하지 못한다. DEC-10의 일수 계산 함수는 존재하지만 실제 프론트 소비는 미확인이다. DEC-11의 승인 수치 및 70개는 보존하며 누적 의미는 근거 확인 전 확정하지 않는다. DEC-14·17의 정식 오류 envelope, 다기기 복원은 확인·구현이 남아 있다. DEC-07~09·13·15·16의 권한, 개인정보, 이관 승인과 외부 연동 경계는 기존 설계 및 별도 법적·운영 검토를 따른다.

| 후보 | 장점 | 한계·영향 |
|---|---|---|
| A 현재 JSON과 호출 구조 유지 | 변경 최소, 기존 데이터 그대로 | 이력·완료 기준·책임 충돌이 남으므로 안정화의 최종 해법으로 부족 |
| B 기존 모델 유지 + 서비스 책임 이관 + 버전된 JSON 계약 | 기존 DB와 API 호환성을 우선하고 실험 범위를 작게 시작 | DB가 JSON 내부 참조·고유성 강제 불가. JSON 이력 증가, 조회·경합 성능을 시험해야 함 |
| C 기존 테이블 확장 또는 별도 결정/관찰 이력 | 참조·불변 이력·검색·동시성 제약을 더 명시적으로 설계 가능 | DDL·백업·기존 데이터 호환·이중 쓰기 차단·TiDB 복구 및 승인 필요. 현재 필요성이 입증된 것은 아님 |

권고는 **B부터 계약과 실제 장애 시험을 설계하고, 요구를 보장하지 못하는 항목에 한해 C의 최소 DDL을 비교**하는 것이다. 공통 실행 계약은 활동 registry/version, 인증·생명주기·원본 이벤트·멱등성·복원 상태를 공유하고 평가·라운드·작품은 선택 capability로 둔다. 정책 정의, 원본 관찰, 권고, 확정, 표시/수행 증거를 논리적으로 분리한다. 개별 놀이 문제 생성과 UI는 유지하되 서버 확정 설정을 소비할 수 있어야 한다.

운영 자동 모드 전환에는 최소한 승인된 활동별 시작·분량·수준·도움 및 안전 종료 정책, 실제 출처·권한 분리, 일관된 확정/완료 계약, 장애 복원, 900초 서버 집행, 활동별 종단·동시성 검증이 필요하다. 교육적 수치와 미정 시간 포함 범위는 검수 값을 운영 값으로 승격하지 않고 정책 결정과 검증을 거쳐야 한다.

## 8. 변경 영향 후보와 순서

1. 결정·완료·중단 계약과 활동별 capability를 공통설계에 대조한다. 기존 설계 수정 승인은 별도다.
2. 세션 생성 및 계획 연결의 원자적 경계와 idempotency를 정의한다: `main.py`, `phase01_api.py`, `learningApiRecorder.ts`, 요청/응답 스키마.
3. 현재 `phase01_repository.py` 판단·상태 전이를 기존 서비스 계층의 명확한 책임으로 이관하고 최초/후속 분량의 단일 확정값을 설계한다. 신규 모듈 생성은 필수가 아니다.
4. `phase01_plan_items.configuration`, `phase01_logical_rounds`, `phase01_round_attempts`, `play_events`의 이력·잠금·복원 가능성을 검증한 뒤 필요한 경우에만 DDL 후보를 제안한다.
5. 기존 API/OpenAPI·생성 타입·runtime validator·`participantPlan.ts`·`LearningGames.tsx`·활동별 생성기와 정답 검증을 함께 이관한다. RPS와 표현형은 수 세기를 억지로 따르지 않는다.
6. 시간·튜토리얼·참여·보상·교사 집계는 원본과 projection 및 기존 DEC를 기준으로 결합한다.
7. 실제 사용자 동선의 브라우저·API·DB 식별자를 연결해 검증하고, SQLite 장애/동시성 이후 별도 허가된 TiDB 동시성·복구 검증을 수행한다.

필수 회귀: 수동/자동, 초기·후속 분량 불일치, 활동별 수준 경계, 오답 재시도, 인식 오류, 중복 시작/이벤트, 이벤트 응답 유실, 서버 재시작, 계획 버전 충돌, 활동별 완료와 중단, 참여일/기능별 안내, 실제·합성 분리, 보상 중복, 두 놀이 전환 및 900초 경계. 각 항목을 코드 분석·자동 테스트·브라우저·TiDB 별도로 구분한다.

## 9. 남은 확인

이번 문서는 코드 조사로 확인한 범위를 통합한 진단이며, 전체 활동의 실제 버전별 capability와 세부 규칙, 각 API의 런타임 호출 및 권한, 모든 상태 전이, 모든 판단 정책의 승인 원본, 표현 놀이별 저장·복원 및 보상 연출 복구를 전수 완료한 증거는 아니다. 기존 16개 규칙 매핑 원본 위치도 추가 확인이 필요하다. 별도 DB 접속이나 신규 테스트를 수행하지 않았다.
