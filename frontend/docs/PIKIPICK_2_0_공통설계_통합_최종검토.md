# PIKIPICK 2.0 공통 설계 통합 최종 검토본

> 상태: 17개 DEC 통합 결정안 반영본. 공통 방향과 아래의 명시된 원칙은 설계 기준으로 반영한다. 법률·운영 판단, 근거 확인, 개별 놀이 정책은 미확정이며 실제 구현·DB 적용 승인을 뜻하지 않는다.
> 조사 기준: 현재 작업 트리의 문서·코드·DB 모델·마이그레이션 후보·시드·테스트 정적 검토. 이번 통합 단계에서 테스트, 서버 재시작, DB 접속·변경은 하지 않는다.

## 1. 목적과 기준 문서 관계

이 문서는 PIKIPICK 2.0 공통 규칙의 단일 기준 문서 후보이다. 기존 기능 문서는 세부 구현·결정 근거로 유지하고, 공통 의미와 승인된 방향은 이 문서에 두며 기능 문서는 해당 DEC/규칙 ID를 참조한다. 이번 반영은 기존 문서를 이동·삭제하거나 코드를 바꾸지 않았다.

| 문서 | 현재 역할 | 초안과의 관계 |
|---|---|---|
| `AGENTS.md` | 작업 범위, 보호 대상, 유아 UX·데이터 변경 안전 규칙 | 프로젝트 운영 지침으로 계속 유지. 승인된 설계 규칙을 위반하지 않도록 연결 |
| `frontend/docs/features/PIKIPICK_2_0_Phase01_진행.md` | Phase 01 작업·검증 이력 및 현재 미완료 항목 | 이력 문서로 유지. 오래된 미구현 기록과 최신 구현 기록의 날짜·상태를 구별 |
| `frontend/docs/ARCHITECTURE.md`, `USER_FLOW.md`, `GAME_RULES.md` | 초기 앱 구조, 현재 가위바위보 흐름과 규칙 | 현재 동작 설명으로 유지하되 공통 정책의 최종 기준으로 삼지 않음 |
| `frontend/docs/features/FEATURE-026_교사_권한과_개인화_LMS.md`, `FEATURE-027_...`, `FEATURE-031_...` 등 | 기능 단위 권한·마이그레이션 결정 | 구현 근거 및 기능별 제약 참조 |
| `backend/README.md`, `backend/models.py`, `backend/reward_models.py` | 기존 API, 원본 기록, 역할·기관·보상 모델 | 현재 기존 서비스 계약의 기준 근거 |
| `backend/phase01_models.py`, `phase01_api.py`, `phase01_repository.py` | 신규 공통 데이터 후보 | 설계 후보. TiDB 적용 및 게임·교사 UI 통합 전에는 정식 운영 계약이 아님 |
| `frontend/docs/decisions/README.md` | 기술·디자인 결정 기록의 목록과 작성 규칙 | 정책 결정은 별도 승인 기록으로 남기고 이 문서에서 결정 ID 참조 |

문서에서 모순되는 경우 사실 판정 우선순위는 **현재 코드·실제 DB 상태 → 최신 날짜가 명시된 진행 기록 → 기능 문서 → 초기 개요 문서**로 제안한다. 교육적 정책은 코드가 구현되어 있어도 자동 확정으로 보지 않는다.

## 2. 근거별 현황 분류

### 2.1 기존에 확정되어 구현 근거가 있는 규칙

- 기존 `PlayEvent`는 세션 소속 원본 이벤트이고, 세션별 `client_event_id` 및 `sequence` 고유성이 중복 저장을 막는다. 기록 API는 요청 검증과 권한 토큰 검증을 수행한다.
- 활동과 활동 버전은 별도 엔티티이며 버전별 config를 보유한다. 기존 기록은 실제 사용한 `activity_version_id`를 참조한다.
- 교사 접근은 로그인과 서버 측 담당 관계를 검사한다. 기관 소속 및 놀이 권한은 별도 membership/enrollment/lease 관계로 확인한다. 익명 `Player` ID만으로 교사 데이터를 조회할 수 없다.
- 로컬 플레이·실제 서버 이벤트·보상 원본은 분리된 책임이다. 별/배지 기록을 프론트의 표시 상태만으로 서버 기록이라고 간주하지 않는다.
- 세션 토큰은 저장소와 세션 권한용 capability이며 교사 인증이나 강한 아동 본인 확인을 대신하지 않는다.
- 개인정보 최소화, 합성/실제 데이터 구분, 과거 식별자 추측 금지, 운영 DB 보호, 검증 전 성공 판정 금지는 `AGENTS.md`와 DB 안전 문서에 명시되어 있다.
- 튜토리얼 경험은 학습 성취와 분리한다. 참여일은 로그인 일자가 아니라 실제 참여 증거를 근거로 집계하며, 새 기능 또는 새 튜토리얼 버전은 기존 날짜와 무관하게 안내를 유지한다는 Phase 01 설계 근거가 있다.
- 사용자가 앞선 승인 요청에서 확정한 기존 보상 기준은 공식 배지 70종과 테마 기준 4·8·11·21·34이다. 현재 코드의 승인 필요 주석·대체 후보는 이 승인보다 우선하지 않는다. 미확인 사항은 배지별 원본 매핑, 기준의 의미, seed 및 실제 DB 상태이며 이는 추적·검증 대상으로 남긴다.

### 2.2 확정된 설계지만 서비스 전체에 구현되지 않음

- 계획 출처(`teacher_planned`, `child_added`, `free_play`), 항목 순서, 진행 상태, 예상 분량, 계획 revision과 시작 후 변경 이력은 설계되었으나 정식 서비스 경로에 완전히 연결되지 않았다.
- Activity / Activity Version / Plan / Plan Item / Play Session / 선택적 Logical Round / Attempt / Event 분리는 설계되었으나 정식 저장 계약으로 통합되지 않았다.
- 놀이 유형이 라운드/시도를 지원하는 경우 논리 라운드를 여러 세션에 연결하고 원본 `PlayEvent`를 근거로 삼는 방식.
- 튜토리얼 완료와 안내 이벤트를 기능·버전별로 저장하고 참여일 중복을 막는 방식.
- 실제/합성/출처 불명과 계보를 분리하고 서버에서 출처를 결정하는 원칙 및 DearDot의 제한된 projection 경계.
- Phase 01 OpenAPI에서 TypeScript 타입 생성과 응답 검증기를 제공하는 방식.

위 후보들은 SQLite 및 API 단위 테스트 근거가 있으나, 공용 개발 TiDB에 적용되거나 유아용 실제 화면·기존 게임·교사 대시보드에 완전히 연결된 상태가 아니다.

### 2.3 구현은 있으나 기획 근거 또는 공통 기준이 부족함

- 기존 가위바위보 성공 피드백, 자동 다음 문제, 보상 수치, 활동별 `round_index` 의미는 기능 코드와 문서에 있으나 다른 놀이에 적용할 공통 정의는 아니다.
- 배지 rule catalog 및 테마 해금 후보가 코드·시드에 존재한다. 승인된 70종/4·8·11·21·34 값은 보존하며, 승인 원본과 행별 매핑 및 테마 기준의 의미는 확인이 필요하다.
- 7일 안내의 승인된 일수 구간은 유지한다. 구현에서 실제 참여일·기능/튜토리얼 버전, 도움·재안내·교사 reset 예외를 영속 연결했는지는 미검증이다.
- 부모 역할, 보호자 동의·가정 연계, 아동의 강한 본인 확인 및 데이터 열람·삭제 권한은 기존 역할 모델만으로 완성되지 않는다.

### 2.4 충돌 또는 의미가 불명확한 규칙

| 항목 | 관찰된 충돌/모호성 | 정리 방향(초안) |
|---|---|---|
| “라운드” | 기존 이벤트의 `round_index`는 각 결과 입력 번호처럼 사용되고, Phase 01의 Logical Round는 여러 Attempt를 묶는 단위다. | 이름과 식별자를 분리하고 기존 과거 값의 의미를 추정하지 않는다. |
| 완료와 성공 | 기존 게임의 성공 수·배지 조건과 놀이 단위 완료는 동일 개념이 아니다. | 놀이 완료와 평가 결과를 별도 저장한다. 활동별 최소 놀이 단위는 Activity Version에서 정한다. |
| 재시도와 새 세션 | 세션이 바뀌면 기존 이벤트 `round_index`가 다시 시작할 수 있다. | 논리 라운드 ID를 세션 밖에서 보존하고 각 재시도는 고유 Attempt로 링크한다. 이미 식별자가 없는 과거 자료는 null/legacy로 남긴다. |
| 참여일과 참여 | 후보 API는 연결된 `round_result`를 요구하므로 표현/탐색 놀이에는 부족하다. | Activity Version이 활동별 유효 증거를 선언하고 서버가 검증한다. 참여일은 Asia/Seoul 날짜별로 아동당 한 번 집계한다. |
| 계획 수정 | 시작된 계획도 전면 잠금만으로는 교사의 교육적 개입을 표현하지 못한다. | 시작 전 항목의 수정/취소를 허용하고, 진행 중 변경은 revision 및 교사 행위·사유·시각을 남긴다. 완료 기록은 수정하지 않는다. |
| 데이터 출처 | 레거시 데이터에는 origin 식별자가 없는 구간이 있다. | 누락은 `unknown/legacy` 의미로 취급. actual 또는 synthetic으로 추정 분류하지 않는다. |
| Phase 01 스키마 후보 | `daily_play_schema.py` 격리 실험 스키마와 `phase01_models.py`/0006 후보가 같은 책임을 다른 테이블·필드 형태로 표현한다. | 정식 write contract는 단일화하고 격리 경로는 fixture/호환성 검증용으로 둔다. 의존성 확인 전 실험 파일·기록은 제거하지 않는다. |
| 콘텐츠 공개 상태 | 정적 `content_catalog.py` 기본값은 대부분 `COMING_SOON`, 활성 DB Activity/Version이 있으면 API에서 `PLAYABLE`로 바뀐다. 초기 문서에는 코드 상 메뉴 노출과 DB 공개 여부가 혼재한다. | 실행 가능 여부의 원본은 환경별 DB의 활성 Activity와 Version이라는 원칙을 유지하되, 모든 화면/API의 동일 적용은 별도 계약 테스트로 보장한다. |
| 실패·중단·취소 | 기존 `PlaySession.status`는 active/completed 중심이며 계획 항목 생명주기와 분리돼 있다. | 세션과 계획 항목을 따로 관리하고 자발적 중단·교사 개입·시스템 장애를 기록한다. |
| 오류 응답 | 기존 API와 후보 FastAPI 응답이 공통 envelope로 통일되지 않았다. | OpenAPI 원본과 안전한 code/message/request_id, optional field errors 및 retryability 계약을 사용하고 하위 호환 단계화를 둔다. |
| 권한 관계 | 교사-child 직접 배정과 기관 membership/enrollment가 병존한다. 소속 이동 뒤 과거 기록 접근 정책과 학부모 관계는 완전 통합되지 않았다. | 기록 당시 기관·담당 맥락을 보존하고 현재 접근권한과 과거 맥락을 별도 평가한다. 구체 보존기간과 접근 승계는 결정 필요. |
| 보상 카탈로그 | 사용자 승인 이력의 공식 70종과 코드의 71 definitions(70 active candidates, 1 inactive), 그리고 코드 주석의 대체 테마 옵션이 함께 존재한다. | 수량·수치의 기존 승인은 유지한다. 코드 주석과 후보 seed를 승인보다 우선하지 않고, 승인 원본·개별 매핑·기준 의미·DB 상태를 추적한다. |

## 3. 공통 용어 기준안

| 용어 | 초안 정의 | 구분 기준 |
|---|---|---|
| Activity | 실행 가능한 놀이의 논리적 종류 | 예: 가위바위보, 수 세기. 규칙 자체는 Activity별 명세에 둔다. |
| Activity Version | 놀이 규칙·콘텐츠·이벤트 스키마가 호환되는 불변 버전 | 과거 세션은 당시 버전을 유지하며, 실행 가능한 최신 버전과 별개다. |
| Plan | 특정 아동·기관·현지 날짜에 대한 버전 관리되는 놀이 계획 | 작성 주체·시간대·출처·상태가 필요하다. |
| Plan Revision | 계획 구성의 불변 스냅샷 | 새 수정은 기존 revision을 덮지 않고 새 버전으로 만든다. |
| Plan Item | 계획 안의 하나의 놀이 실행 단위 | 출처, 순서, Activity Version, 설정, 생명주기 상태를 소유한다. |
| Play Session | 한 번의 서버 기록 연결 및 실행 세션 | 화면 재진입이 항상 새 교육적 라운드라는 뜻은 아니다. |
| Logical Round | 한 놀이 단위의 교육적·상호작용 묶음 | 재시도 Attempt를 포함할 수 있고 여러 세션에 걸쳐 이어질 수 있다. |
| Attempt | 논리 라운드 안의 순서가 있는 단일 실제 시도 | 기존 원본 `PlayEvent`를 가리키며 1..N 순서를 가진다. |
| Event | 관찰 가능한 원본 사건 | 시간·주체·세션·중복방지 ID·버전·payload를 보존한다. |
| Participation Day | Activity Version에서 선언하고 서버가 검증한 유효 참여 증거가 해당 Asia/Seoul 날짜에 있었음을 나타내는 파생/집계 레코드 | 로그인·단순 진입·튜토리얼만으로 증가시키지 않는다. 같은 아동/날짜는 중복 집계하지 않는다. |
| Tutorial Progress | 기능과 안내 버전별 안내 상태 | 본 놀이 학습 성공과 분리한다. |
| Guidance Event | 안내 표시, 도움 요청, 독립 조작, 안내 완료 등의 기록 | 개인 능력·발달 수준 진단으로 사용하지 않는다. |
| Reward | 승인된 정책 버전의 조건에 따라 지급된 배지·테마 상태 | 원본 이벤트 및 지급 정책 버전과 근거를 추적한다. |
| Data Origin / Lineage | actual·synthetic·unknown 출처와 legacy·계약 버전 계보 | 서로 독립된 속성이다. 출처 누락을 actual로 간주하지 않는다. |

## 4. 공통 규칙 카탈로그 및 구현 근거 상태

상태: **확인됨** = 기존 근거가 명시되고 해당 책임의 구현이 있음. **후보** = 코드 또는 문서에 제안되었으나 통합·정책 승인 미완료. **결정 필요** = 사용자/교육·서비스 정책 판단이 필요함.

| ID | 규칙·목적 | 입력 → 결과 / 상태 전이 | 데이터·의존성 | 예외 및 검증 기준 | 근거·상태 |
|---|---|---|---|---|---|
| CORE-001 | 놀이는 버전 식별 가능해야 한다. | 등록 → 활성 버전 선택 → 해당 버전으로 세션 고정 | `activities`, `activity_versions`, 세션 FK | 비활성 버전 신규 시작 차단, 과거 조회 허용. 같은 slug·version 중복 차단 | 기존 구현 확인: `backend/models.py`; 확정 |
| CORE-002 | 게임 규칙과 UI/저장은 분리한다. | 입력·현재 놀이 상태 → 순수 규칙 판정 → 결과 이벤트 | Activity Version 규칙 어댑터 | 같은 입력의 판정 결정성, 조합별 테스트. 공통 엔진에 특정 놀이 수치 하드코딩 금지 | `frontend/src/game/rules.ts`, reducer; 기존 설계 확인 |
| DATA-001 | 원본 이벤트는 불변 근거이며 집계는 재산출 가능해야 한다. | 검증된 이벤트 → 원본 저장 → projection/dashboard/reward 계산 | `PlayEvent` 및 참조 기록 | 서버 검증·권한·버전; 누락값을 0으로 바꾸지 않음 | 기존 세션/이벤트 모델 확인 |
| DATA-002 | 이벤트 요청은 멱등이어야 한다. | 같은 이벤트 ID·동일 payload 재요청 → 기존 성공 응답; 다른 payload 충돌 → 거부 | session + client event ID, sequence unique | 반복·네트워크 재전송 테스트 및 동시 요청 테스트 | 기존 API 확인; Phase01 후보도 포함 |
| AUTH-001 | 권한은 서버의 역할·관계·기관 범위로 평가한다. | 교사/아동 자격 → 허용된 범위만 조회·변경 | teacher, assignment, membership, enrollment, lease | 타 아동·타 기관 접근 거부, lease 만료/상태 확인 | 기존 API 구현 확인; 부모 관계는 미구현 |
| PLAN-001 | 계획은 아동·기관·현지 날짜·버전으로 식별한다. | 교사 계획 생성 → item 순서와 허용 활동 보유 | Phase01 `plans`, `revisions`, `items` 후보 | 같은 날짜 중복·동시 수정 충돌을 검사하고, 진행 중 교육적 변경은 새 revision 및 행위자/사유 이력으로 남김 | 설계 통합; 구현 후보 |
| PLAN-002 | 계획 항목 출처를 보존한다. | 교사 계획 / 유아 추가 / 자유 놀이 | item.origin | 계획 항목과 자유 놀이를 집계에서 혼합하지 않음 | Phase01 후보; UI 연결 미완료 |
| LIFE-001 | 세션·논리 라운드·시도는 서로 다른 식별 단위다. | item 시작 → session 연결 → logical round 생성/재개 → attempt 기록 → round 종료 | 기존 sessions/events + Phase01 relation 후보 | 새 세션은 라운드 정체성을 초기화하지 않음; 과거 누락 ID 추측 금지 | Phase01 repository/API 후보; TiDB 미검증 |
| LIFE-002 | 상태 전이는 합법적인 이전 상태에서만 허용한다. | pending→in_progress→paused/completed/interrupted 등 | Plan Item 및 Session 상태 | 중복 완료 방지, 자발적 중단/교사 개입/시스템 장애의 행위자·사유 기록, 재개 세션 연결 | 설계 통합; 구현 및 전이 검사 미완료 |
| LIFE-003 | 놀이 완료는 정답/성공과 분리한다. | 활동별 명시 조건 충족 → completed; 중단은 paused/cancelled 별도 | config/version, rounds, attempts, events | 실패 후 단위 마감 및 각 놀이 종료 조건은 활동별 승인 필요 | Phase01 후보 및 AGENTS 기준 |
| GUIDE-001 | 안내 수준은 실제 참여 경험과 기능 버전에 근거한다. | participation day + feature/tutorial version → 안내 단계 | participation, tutorial, guidance | 첫 사용/새 버전은 전체 안내 유지, 튜토리얼 연습을 본 성취로 합산하지 않음 | 계산 로직 확인; 지속 저장·제품 통합 후보 |
| REWARD-001 | 보상은 근거 이벤트와 정책 버전으로 추적한다. | 승인된 조건 충족 → 한 번만 지급 | 기존 badge definitions/player badges/theme rules/unlocks | 공식 70종 및 4·8·11·21·34를 그대로 보존. 원본 매핑, theme counting basis, 코드/시드/실제 DB 추적은 별도 확인 | 기존 승인값 보존; 개별 DB/매핑 미확인 |
| DASH-001 | 교사 관찰은 권한 있는 원본의 설명 가능한 집계다. | 세션·이벤트·명시적 attempts → dashboard projection | 기존 dashboards + Phase01 projection 후보 | 출처·기간·누락 표시, 추정 발달 수준 금지, 기관 이동 이력 정책 필요 | 기존 대시보드 구현, 신규 연결 미완료 |
| PRIV-001 | 수집은 목적에 필요한 최소 정보로 제한한다. | 서비스 목적과 권한에 필요한 필드만 저장·전달 | 원본, 합성 여부, 가명 관계 | 이름·생년월일·카메라 원본 등 최소화; 보존/삭제/동의 정책 미결 | AGENTS 및 기능 문서; 일부 운영 결정 필요 |
| EXT-001 | 새 놀이는 등록된 계약과 자체 규칙 어댑터로 확장한다. | manifest + immutable version + config schema + event validator + lifecycle adapter | catalog/API/contract test/reward mapping | 새 공통 DB 구조 없이 새 Activity 추가 가능한지 호환성 테스트 | 현 아키텍처에서 도출한 제안; 승인 필요 |
| API-001 | API 계약·오류·버전은 기계 검증 가능해야 한다. | OpenAPI schema → generated TS → runtime validate | FastAPI/Pydantic/OpenAPI/AJV 후보 | 안정된 오류 envelope 및 payload/API version, 실제 클라이언트와 단계적 deprecation 호환 검사 | 설계 통합; 실제 client 연결과 호환기간 검증 미완료 |
| DB-001 | DB 무결성은 선언 제약·서버 검증·트랜잭션을 함께 사용한다. | validate → transaction/unique/FK/state check | SQLAlchemy, MySQL/TiDB, SQLite | CHECK 미지원이면 마이그레이션 차단. SQLite만으로 TiDB 성공 판정 금지 | 기존 안전장치 확인; TiDB 0006 대기 |
| COMPAT-001 | 기존 원본과 과거 버전은 보존하며 additive evolution을 우선한다. | 신규 revision → 사전 검사 → 신규 schema | migration journal, versioned API | 부분 적용 조사 후 안전 재개; destructive rollback 금지 | migrate guard 및 DB 안전 문서 확인 |
| DD-001 | DearDot은 별도 서비스로 두고 권한 있는 관찰 투영만 제공한다. | 원본 이벤트 → 명시 집계/관찰 계약; 해석은 분리 | `deardot_adapter.py` 후보 | 가명화·목적·필드·보존·권한이 합의되기 전 외부 전송 금지 | adapter 후보; 계약·운영 미결 |

## 5. 사용자·관계·권한 초안

| 주체/관계 | 현재 모델 근거 | 공통 정책 제안 | 미결점 |
|---|---|---|---|
| 유아/Player | 익명 UUID `players`; 기관 등록 시 `enrolled_children`와 연결 | 서비스 내 기록 대상 식별자이지 로그인 자격으로 사용하지 않음 | 가정 사용자와 강한 신원 연결 방식 |
| 교사 | `teacher_accounts`; 로그인 세션; 담당 아동 관계 | 각 요청에서 본인 인증과 현재 권한 관계를 모두 확인 | 복수 학급/대체 교사/담당 종료 뒤 이력 조회 범위 |
| 기관/학급 | `institutions`, `classrooms`, `teacher_institution_memberships`, `enrolled_children` | 기관 경계가 모든 계획·기록 조회의 권한 범위 | 이전·퇴소 이후 누가 과거 데이터를 볼 수 있는지 |
| 기관 놀이 lease | 짧은 수명의 아동 놀이 권한 토큰 및 연결 세션 | play token은 아동의 계정 인증이 아니라 제한된 놀이 권한 | 토큰 수명·새 세션 재개·교사 재인증 UX |
| 관리자/OA 관리자 | 역할 및 별도 ManagerHome 승인 레코드 후보 | 운영 권한과 교사 권한을 분리하고 범위·감사 기록을 요구 | OA 범위, break-glass, 승인자·감사 정책 |
| 학부모 | 기존 공통 관계 모델에서 확인되지 않음 | 별도 설계 전 계정/권한을 추정해 만들지 않음 | 동의, 열람, 가정 계획·기록 관계 전반 |

원칙적으로 서비스는 `현재 인증 주체`와 `이벤트 당시 기관/아동 맥락`을 따로 저장·평가한다. 기관 소속 변경이 과거 이벤트의 출처를 바꾸지 않도록 하는 후보는 있으나 보존 기간, 전 기관 접근 및 이관 주체 정책은 승인 대상이다.

## 6. 데이터 관계와 단일 원본 제안

```mermaid
erDiagram
  INSTITUTION ||--o{ ENROLLED_CHILD : enrolls
  INSTITUTION ||--o{ TEACHER_MEMBERSHIP : grants
  PLAYER ||--o| ENROLLED_CHILD : identifies
  PLAYER ||--o{ PLAY_SESSION : plays
  ACTIVITY ||--o{ ACTIVITY_VERSION : versions
  ACTIVITY_VERSION ||--o{ PLAY_SESSION : executes
  PLAY_SESSION ||--o{ PLAY_EVENT : records
  PLAYER ||--o{ DAILY_PLAN : receives
  DAILY_PLAN ||--o{ PLAN_REVISION : versions
  PLAN_REVISION ||--o{ PLAN_ITEM : contains
  ACTIVITY_VERSION ||--o{ PLAN_ITEM : specifies
  PLAN_ITEM ||--o{ ITEM_SESSION_LINK : resumes_across
  PLAY_SESSION ||--o| ITEM_SESSION_LINK : links
  PLAN_ITEM ||--o{ LOGICAL_ROUND : groups
  LOGICAL_ROUND ||--o{ ATTEMPT : orders
  PLAY_EVENT ||--o| ATTEMPT : evidence
  PLAYER ||--o{ PARTICIPATION_DAY : records
  PLAYER ||--o{ TUTORIAL_PROGRESS : learns
  PLAYER ||--o{ GUIDANCE_EVENT : receives
  PLAYER ||--o{ PLAYER_BADGE : earns
```

**기준 원본 제안:** 놀이의 구체 사실은 `PlayEvent`, 세션은 `PlaySession`, 버전은 `ActivityVersion`, 계획은 revision/item, 보상은 지급 테이블에서 각각 소유한다. 대시보드·참여일·DearDot payload는 원본을 복제해 별도의 사실처럼 만들지 않고 재산출 가능한 projection 또는 제한된 참조로 취급한다. 현재 후보 API의 실제 FK/무결성 범위는 코드와 TiDB 지원을 각각 검증해야 한다.

## 7. 공통 생명주기·API·놀이 확장 표준 제안

### 7.1 생명주기

```text
Plan draft -> published/current revision -> Item pending -> in_progress
                                             |                 |
                                             |                 +-> paused -> in_progress (if supported)
                                             |                 +-> completed (activity completion policy)
                                             |                 +-> interrupted (actor/cause recorded)
                                             +-> child_added / cancelled choice

Item in_progress -> Session active -> Event(s) -> Session completed/ended/interrupted
                                      [optional LogicalRound -> optional Attempt 1..N]
```

- 항목 생명주기와 세션 생명주기는 분리한다. 하나의 항목은 재접속/중단 후 여러 세션을 가질 수 있다.
- `Attempt`는 해당 capability를 선언한 활동의 실제 시도이며 같은 Logical Round 안에서 고유 순번을 가진다. 첫 시도·마지막 시도·평가 상태·놀이 완료는 독립적으로 계산한다.
- 완료 조건은 Activity Version이 선언하고 서버가 검증한다. 성공 횟수나 임의 공통 라운드 수를 새 기본값으로 두지 않는다.
- 상태 전이는 revision/row version 또는 compare-and-swap으로 경합을 감지하고, 같은 요청 ID 재시도는 동일 응답 또는 충돌을 반환한다.
- 화면 이탈은 자동으로 실패/완료를 뜻하지 않는다. 앱 재진입 때 서버가 현재 유효 상태를 제공하고 복원 가능한 상태만 재개한다.
- `LogicalRound`와 `Attempt`는 모든 놀이의 필수 엔티티가 아니다. 표현/탐색형은 평가 없이도 유효한 조작 증거와 놀이 완료를 선언할 수 있다.

### 7.2 신규 놀이 추가 계약

새 Activity는 다음 명세를 자신의 version에 등록하도록 제안한다.

1. 고유 slug, 표시 이름, version, 지원 역할/환경 및 공개 상태.
2. 필요한 경우에만 규칙/평가 어댑터와 입력·난이도 schema를 선언한다.
3. 이벤트 계약: 시작/참여 증거/도움/완료/중단 등 지원 이벤트와 필수 payload를 선언한다. 평가가 없으면 `not_assessed`로 명시한다.
4. Lifecycle adapter: 세션 및 지원되는 논리 라운드/시도, 중단·재개와 활동별 완료 조건을 설명한다.
5. 튜토리얼 feature/version 및 안내 완료 신호(해당 시).
6. 보상 매핑은 별도 승인된 정책 ID/version으로 선언. 놀이 컴포넌트가 직접 배지를 임의 지급하지 않음.
7. OpenAPI/TypeScript runtime 계약 검증, DB 저장/권한/멱등성 테스트, 키보드·터치·반응형 및 실제 브라우저 완료 기준.

공통 DB 변경은 신규 놀이의 이벤트 config로 표현할 수 없는 공통 책임이 확인될 때만 제안한다. JSON config는 schema/version에 의해 검증되며 임의 payload 저장소로 사용하지 않는다.

### 7.3 API·오류·버전

- 기존 `/api`와 후보 `/api/v1/daily`의 단계적 호환/deprecation 원칙은 적용한다. 정확한 지원기간은 실제 client·배포·운영 의존성을 확인해 구현 전 정하며, client 확인 없이 임의 기간을 정하지 않는다.
- OpenAPI를 서버 계약 원본으로 하고 생성된 TypeScript와 AJV 검증을 연동하는 흐름을 제안한다. 현재 생성 타입이 있다고 실제 사용자 API client가 연결된 것으로 보지 않는다.
- 응답 오류 계약: `{code, message, request_id, field_errors?, retryable}`. 토큰·개인정보·SQL 문구를 외부 오류에 포함하지 않는다. 401/403/404/409/422/429/503을 안정된 의미로 정의한다.
- 상태 충돌(동일 버전 수정, 잘못된 순서, 닫힌 세션에 쓰기)은 409, 형식·범위 오류는 422, 인증과 권한 오류는 각각 401/403으로 구분한다.

## 8. 데이터 보호·DB·호환성 초안

- 외부 입력·프론트 상태와 무관하게 서버에서 권한, activity version, status transition, origin을 검증한다.
- PK/FK/unique를 기본으로 하고, CHECK 지원이 검증되지 않으면 적용 차단을 유지한다. 서버 검사만으로 다른 쓰기 경로까지 안전하다고 간주하지 않는다.
- 계획 수정은 `expected_version`을 요구하고 revision을 보존한다. 논리 시도는 고유 ID/순번, 원본 event 연계 및 단일 트랜잭션으로 기록한다.
- 배지 지급은 플레이어·배지·정책 버전의 중복 키와 근거 이벤트를 가져야 한다. 실제 기존 모델과 해당 constraint의 의미를 규칙 승인 시 다시 확인한다.
- migration은 명시적 순차 revision, 사전 대상 지문, 호환성/권한/제약 사전 점검, 격리 검증, 백업·복구 확인을 요구한다. DDL 부분 실패는 실행 현황을 기록하고 객체를 임의로 삭제하거나 journal을 임의 완료하지 않는다.
- SQLite 단위 테스트와 SQLite 동시 실행은 TiDB 잠금·DDL·트랜잭션 검증을 대체하지 않는다.
- 수집 최소화: 아동 이름/생년월일/카메라 원본은 기본 공통 이벤트에 넣지 않는다. 보존기간·삭제·동의·내보내기 세부값은 법적·운영 검토 후 정한다.
- synthetic/actual 구분은 서버가 결정한다. 레거시 미분류 데이터는 추정하지 않고 별도 unknown/legacy 집계로 남기는 정책을 제안한다.
- DearDot 투영은 서비스 DB와 결합하지 않는 최소 읽기 계약으로 제한하고, 식별자 매핑을 외부 전송하지 않는다. 목적·권한·가명 키·보존 및 이용자 고지가 결정되기 전 실제 전송은 금지한다.

## 9. 검증 표준 초안

각 공통 규칙은 다음 네 단계의 증거를 별도로 기록한다.

1. **계약 검사:** schema/type/runtime validator와 잘못된 값·누락·버전 충돌 테스트.
2. **저장소/API 검사:** 권한 범위, transaction, FK/unique, idempotency, 동시 요청 및 장애/재시도.
3. **브라우저 흐름:** 실제 교사/아동 역할로 계획→게임→중단/재진입→완료→보상→교사 조회, 화면 상태와 DB 원본 대조.
4. **실환경 호환 검사:** 격리 TiDB에서 migration·DDL 반영·재시작 지속성·실제 동시성·복구 리허설. 운영 데이터에는 적용 전 승인 필요.

통과 표시는 `코드 존재`, `자동 검사`, `브라우저 확인`, `실제 TiDB 확인`을 분리한다. 한 단계의 통과를 다른 단계의 완료로 확대하지 않는다. 미검증·권한 부족·외부 설정 누락은 해당 항목을 미검증/차단으로 남긴다.

## 10. DEC 등록부의 기준 위치

현재 통합 상태, 각 DEC의 승인 범위, 근거 확인·법률/운영 검토·놀이별 위임 사항 및 구현·검증 공백은 **§24 통합 DEC 등록부**에서 단일하게 관리한다. 이전 검토본의 개별 결정표는 최신 결정안을 반영하지 않으므로 기준으로 사용하지 않는다.

## 11. 조사 범위와 미확인 사항

이번 정적 대조에서 주요 확인 대상으로 삼은 자료는 `AGENTS.md`, `frontend/docs/{ARCHITECTURE,USER_FLOW,GAME_RULES,PROJECT_OVERVIEW}.md`, Phase 01 진행 문서, 권한·DB migration 관련 기능 문서, `backend/models.py`, `reward_models.py`, `phase01_*.py`, `daily_play_*.py`, `deardot_adapter.py`, `migrate.py`, `backend/README.md`, 관련 backend/frontend 테스트 및 API recorder이다.

코드와 문서 파일이 다수이고 오래된 feature/asset 검수 문서가 별도로 존재한다. 이번 초안은 공통 서비스 규칙과 데이터 계약에 직접 관련된 자료를 선별 대조한 설계 조사이며, 모든 개별 화면 문서·모든 시드 행·전체 테스트 케이스를 한 줄씩 재검증한 결과는 아니다. 실제 DB 상태나 현재 서비스 동작을 이번 조사에서 새로 읽지 않았다. 교육 정책·운영 설정·외부 권한은 문서만으로 확정할 수 없다.

기존 저장소에는 사용자 미커밋 변경과 미추적 산출물이 다수 있었다. 이번 작업에서는 기존 파일을 되돌리거나 정리하지 않았고, 이 초안 문서 하나만 추가 대상으로 삼았다.

## 12. 승인 후 문서 정리 제안

사용자 승인 전까지 코드는 변경하지 않는다. 이 통합 검토본의 결정 항목이 승인되면 별도 단계에서 기존 `ARCHITECTURE.md`, `GAME_RULES.md`, Phase 01 진행 기록을 이 기준 문서에 연결한다. 코드·DB·마이그레이션·UI 변경은 승인된 규칙과 별도 작업 범위에 따라 후속 단계에서 제안한다.

## 13. 통합 설계 원칙: 공통 생명주기와 선택적 놀이 증거

모든 놀이가 논리 라운드·시도·정답 판정·작품을 갖는다고 가정하지 않는다. 공통 계약은 식별·권한·생명주기·이벤트 envelope·데이터 계보를 제공하고, 놀이별로 가능한 증거 구조를 선택하게 한다.

### 공통 계약에서 유지할 책임

- Activity와 고정된 Activity Version
- 놀이 참가자, 기관형/가정형 등 이용 맥락과 권한 범위
- Play Session 및 시작·일시 중단·재개·완료·중지의 생명주기
- 식별 가능한 이벤트, 발생/수신 시각, 순서, 멱등 요청 ID
- Activity Version이 선언한 활동별 참여 증거 및 최소 조건. 유효 증거만 서버에서 참여로 판정하고, 한 아동·Asia/Seoul 날짜당 참여일은 최대 1회 집계
- 평가 기능이 있으면 평가 상태, 없으면 평가하지 않음의 명시
- 교사·유아·시스템 행위자와 필요한 개입·중단 사유

로그인, 단순 화면 진입, 튜토리얼 진행은 참여 증거가 아니다. 참여 기록은 학습 정답, 도움 요청, 평가 결과 또는 놀이 완료를 뜻하지 않는다. 표현·탐색처럼 답 제출이 없는 활동은 Activity Version에 선언된 유효 조작 증거로 참여를 인정할 수 있다.

논리 라운드, 시도, 정답/미성공, 작품, 도움 요청, 독립 수행은 **선택적 확장 계약**이다. null, 미기록, 해당 기능 미지원, 실제 0/false를 서로 바꾸지 않는다.

| 놀이 유형 | 가능한 세부 구조 | 공통 계약 적용 예 |
|---|---|---|
| 가위바위보 | 차례/라운드, 손 입력, 규칙 판정, 선택적 재시도 | 기존 규칙 evaluator를 고정된 Activity Version에 연결하고 인식 상태와 게임 결과를 분리 |
| 묵찌빠 | 여러 상호작용 단계, 활동별 종료 조건 | turn/round 사용 여부와 승패 정의를 자체 명세. RPS의 종료 규칙을 강제하지 않음 |
| 수학·수 세기 | 문제, 답 입력, 평가 결과, 활동별 분량 | 문제/시도/판정이 교육적으로 유효한 경우에만 명시적 구조로 연결 |
| 상상표현놀이 | 직접 조작 이벤트, 작품 버전, 자발적 완료 | 정답·오답 없이 조작 증거와 저장/완료를 기록 가능 |
| 신규 탐색형 놀이 | 선택·발견·상태 변화 | 평가 없이 탐색 이벤트와 참여 증거만 선언 가능 |

새 놀이가 기존 Activity Version 설정과 검증된 이벤트 payload로 표현되지 않는 **새 공통 관계**를 요구할 때만 DB 확장을 검토한다. 놀이 이름·난이도·도구·전용 payload가 추가되는 경우 공통 테이블 변경을 기본 요구로 삼지 않는다. JSON은 임의 payload 저장소가 아니며 schema/version 검증을 요구한다.

## 14. 데이터 소유권·판정 책임·원본 기준

“한 개념은 한 권위 있는 판정자만 갖는다”를 공통 원칙으로 한다. 화면은 결과를 표시할 수 있지만 보상·학습·권한의 최종 판정자가 되지 않는다.

| 데이터/개념 | 생성 주체 | 저장 주체·원본 | 수정 권한 | 조회 주체 | 판정 책임 | 주의 |
|---|---|---|---|---|---|---|
| Activity/Version | 콘텐츠 관리자/배포 절차 | Activity Catalog/DB | 새 버전만 추가. 사용된 버전은 불변 | 공개 상태에 맞는 이용자, 권한 교사 | 서버 catalog 정책 | 세션은 실제 사용한 version ID 보유 |
| 계획/Revision | 담당 교사 | 정식 계획 저장소 후보 | 담당·기관 권한자, expected version 확인 | 해당 교사와 유효한 아동 놀이 권한 | 서버 계획 상태기계 | revision snapshot, 이전 버전 보존 |
| 유아 선택 | 유효한 계획 권한을 가진 유아 | 선택 이벤트/계획 항목 | 승인된 상한·취소 조건에 따름 | 해당 아동·담당 교사 | 서버 허용 활동/상태 | `child_added` 출처 보존 |
| Play Session | 유효한 놀이 클라이언트와 서버 | 기존 `play_sessions` | 서버가 허용 상태 전이만 수행 | 아동·담당 교사·제한된 지원자 | 인증/세션 상태기계 | 완료 세션을 재활성화하지 않음 |
| 원본 Event | 유아·교사·시스템의 실제 사건 | 기존 `play_events` 또는 승인된 event store | append-only; 정정은 권한 있는 별도 이벤트 | 권한 범위의 사용자 | event별 서버 validator | event ID, payload version, 시각 |
| Activity Assessment | 평가 capability가 있는 활동 평가기 | 검증된 평가 이벤트 | 과거 결과 덮어쓰기 금지 | 승인된 화면의 아동·교사 | 활동별 평가기, 서버 계약 검증 | 해당 없음은 `not_assessed` |
| AI/Input 인식 상태 | 입력 adapter | 입력 event payload 또는 별도 인식 이벤트 | append-only | 활동 evaluator와 필요한 지원 화면 | 해당 adapter | uncertain/invalid/error는 학습 오답 아님 |
| 교사 관찰/개입 | 권한 있는 교사 | 관찰/개입 기록 | 작성자·승인된 정정 절차 | 담당 권한 교사 | 교사는 관찰 사실 작성, 서버는 권한 검증 | 게임 결과와 분리 |
| Participation/집계 | 정식 규칙을 적용한 projection | 원본에서 계산, 필요 시 재산출 | 승인된 projection만 재계산 | 권한 있는 교사 등 | 공통 참여 의미+활동 evidence evaluator | 정책 ID/version과 근거 기록 |
| Reward/Unlock | 보상 서비스 | 기존 badge/unlock 저장소 | 변경은 별도 승인·감사 | 아동·권한 교사 | 서버의 승인 정책 버전 | 근거 이벤트와 정책 참조 |
| Tutorial/Guidance | 유아·교사의 상호작용, 안내 UI | 기능/버전별 progress 및 events | 과거 이력 삭제 없이 재안내 event 추가 | 해당 유아·권한 교사 | Guidance Engine | 학습 능력 진단이 아님 |
| Dashboard Projection | 시스템 집계 | 원본에서 파생 | 정식 projection 정의로 재산출 | 현재 권한이 있는 교사 | 서버 projection | UI별 중복 계산 금지 |
| DearDot Projection | 허용목록 adapter | 외부 계약에 따른 별도 저장 | 외부 계약/요청 정책 | 목적·동의·권한 충족자 | PIKIPICK adapter는 필드 허용, 외부 해석은 분리 | PIKIPICK 원본 대체 불가 |

원본 이벤트, 현재 상태(projection), 집계, 교사 관찰, AI 해석은 서로 다른 범주다. AI 해석은 원본을 바꾸지 않으며 누락은 0/정상/부정으로 치환하지 않는다.

## 15. 공통 모듈 책임 및 의존 관계

```mermaid
flowchart LR
  UI[Activity UI] --> INPUT[Input Adapter]
  INPUT --> EVAL[Optional Activity Evaluator]
  INPUT --> REC[Data Recorder]
  EVAL --> LIFE[Lifecycle Coordinator]
  EVAL --> REC
  LIFE --> REC
  REC --> API[Versioned API]
  API --> AUTH[Identity and Policy]
  API --> STORE[Repository and Transaction]
  STORE --> EVENT[Immutable Events and State]
  EVENT --> REWARD[Reward Evaluator]
  EVENT --> DASH[Teacher Projection]
  EVENT --> GUIDE[Guidance Engine]
  EVENT --> OBS[Teacher Observation]
  OBS --> DD[Allowlisted DearDot Adapter]
```

| 모듈 | 책임 | 중복 판정 금지 | 의존성 |
|---|---|---|---|
| Activity UI/Character/Attraction | 직접 조작·안내 표현·시각/음성 반응 | 화면 state로 참여·성공·보상 확정 금지 | Activity contract, input/lifecycle ports |
| Input Adapter | 터치·버튼·키보드·AI 입력 상태 정규화 | 인식 실패를 학습 오답으로 변환 금지 | 기기 API, activity input schema |
| Activity Evaluator | 선택적 놀이 규칙·평가 판정 | 다른 놀이 규칙 하드코딩 금지 | 고정 Activity Version, typed input |
| Lifecycle Coordinator/Sequencer | 항목·세션·선택적 라운드 진행 및 재개 | 교육 평가·보상 조건 소유 금지 | lifecycle contract, 서버 상태 |
| Data Recorder | event ID, 순서, outbox, 안전한 재시도 | 재시도 시 내용/ID 변경 금지 | event schema, API, 저장 adapter |
| Authorization/Policy | 역할·관계·기관/가정 범위·동의 검사 | 프론트 child ID를 권한 증거로 취급 금지 | identity, relationship, consent |
| Repository/Transaction | 저장·참조·동시성·멱등성 | 교육 규칙 중복 구현 금지 | DB dialect, constraints, transaction |
| Guidance Engine | 참여 근거·기능/튜토리얼 버전별 안내 수준 | 능력·성공·성장 진단 금지 | Participation policy, tutorial records |
| Reward Evaluator | 승인된 badge/theme 조건과 근거 확인 | 클라이언트 획득 표시 수용 금지 | 원본 event, policy manifest/version |
| Dashboard Projection | 권한 범위 내 재현 가능한 집계 | 화면별 별도 산식 금지 | canonical projection/query |
| Teacher Observation | 관찰/개입을 별도로 작성·조회 | 관찰 메모를 자동 점수로 변환 금지 | teacher auth, relationship scope |
| DearDot Adapter | 동의·목적별 allowlist projection | 원본 DB 직접 공유/누락을 0으로 대체 금지 | approved projection contract |

## 16. 역할·권한 및 향후 연동 경계

| 행위 | 유아/Player | 담당 교사 | 타 기관 교사 | OA 관리자 | 학부모(미구현) | DearDot(미연동) |
|---|---|---|---|---|---|---|
| 놀이 실행 | 유효한 가정/기관 권한 범위 | 유효한 lease/관리 흐름에 한정 | 거부 | 기본 거부 | 관계·동의 및 별도 제품 승인 후 검토 | 해당 없음 |
| 계획 수정 | 허용된 선택/취소만 | 담당·기관 범위 | 거부 | 명시 승인 범위만 | 계획 수정 권한은 기본 제공하지 않음 | 해당 없음 |
| 원본 기록 조회 | 본인 실행 범위 | 담당 아동·기관 범위 | 거부 | 기간/사유/감사 grant 필요 | 관계·동의 검증 후 제한적 읽기 전용 범위 | 직접 조회 금지 |
| 관찰/개입 기록 | 해당 없음 | 담당 범위에 기록 | 거부 | 명시 권한 필요 | 미정 | 관찰 projection만 수신 |
| 동의/철회 | 유아 발달 수준에 맞는 동의 참여 설계 필요 | 기관 역할이 보호자 동의를 대체하지 않음 | 거부 | 관리자 권한이 동의를 대체하지 않음 | 향후 검증된 보호자 관계에 목적/범위/버전이 있는 동의·철회 | 동의 목적·버전 범위 밖 이용 금지 |

학부모 기능은 구현하지 않지만 향후 관계 ID, 검증, 목적·데이터 범위·동의 버전·만료·철회·감사 기록을 표현할 계약을 둔다. 기본 열람은 권한·동의가 확인된 아동 기록의 제한적 읽기 전용으로 설계한다. 법적 근거와 보호자 확인 방법은 별도 법률·운영 검토 대상이다. 이전 담당자의 일반 접근은 관계 종료 시 닫고 과거 맥락을 새 기관에 자동 승계하지 않는다. 교차 기관 예외는 대상·목적·승인자·기간·감사 기록을 요구한다.

## 17. 공통 이벤트 및 API 계약

### Event Envelope 통합 계약안

```json
{
  "event_id": "UUID",
  "event_type": "common lifecycle or activity-specific type",
  "event_schema_version": 1,
  "activity_version_id": "UUID",
  "session_id": "UUID",
  "plan_item_id": "UUID or null",
  "actor": {"kind": "child|teacher|system|guardian", "subject_id": "opaque id or null"},
  "context": {"environment": "home|institution|review", "institution_id": "opaque id or null"},
  "data_origin": "actual|synthetic|unknown",
  "lineage": {"legacy": false, "contract_version": "v1"},
  "selection_origin": "teacher_planned|child_added|free_play|not_applicable",
  "validation_status": "accepted|rejected|pending",
  "client_event_id": "UUID",
  "sequence": 1,
  "occurred_at": "RFC3339 timestamp",
  "received_at": "server timestamp",
  "payload": {}
}
```

- 모든 놀이가 `round_result`를 내지 않아도 된다. 공통 lifecycle/intervention/error와 Activity Version 전용 이벤트를 조합한다.
- `input_status`(accepted/uncertain/invalid/system_error)와 선택적 `assessment`(correct/incorrect/not_assessed)는 별개로 표현한다.
- 같은 ID·같은 payload 재전송은 멱등, 같은 ID·다른 payload는 충돌이다. payload는 event type/schema version별 runtime validation을 거친다.
- 발생 시각과 서버 수신 시각을 구분한다. 권한과 상태 전이는 서버가 판단한다.

### API 공통 약속 후보

- FastAPI OpenAPI를 계약 원본으로 하고 TypeScript와 runtime validator를 생성한다. 생성물은 실제 API client에서 사용해야 하며 파일 존재만으로 연동 완료가 아니다.
- 서버가 권한, institution/home context, version, payload, 상태전이와 멱등성을 검증한다.
- 오류 응답 계약은 `{code, message, request_id, field_errors?, retryable}`이며 내부 SQL·토큰·개인정보를 노출하지 않는다.
- 충돌은 409, 형식 오류는 422, 인증 401, 권한 403, 미준비/장애 503 등 안정된 의미를 유지한다. 호환/폐기기간은 실제 client와 운영 의존성을 확인해 구현 전에 정한다.

## 18. Activity Version 명세 표준

| 속성 | 설명 | 필수 범위 |
|---|---|---|
| activity ID/slug/version | 놀이 식별과 불변 버전 | 공통 필수 |
| publication state | 공개/실행 가능 상태 | 공통 필수, 서버 catalog 기준 |
| interaction model | problem-solving/rule-play/open-expression/exploration 등 | 선택적 분류 |
| capabilities | rounds, attempts, assessment, artifact, resume, intervention 등 | 지원할 때 schema까지 선언 |
| input schema | 버튼/터치/키보드/인식 typed input | 활동별 |
| assessment schema | 평가가 있는 경우의 outcome과 근거 | 선택 |
| participation policy | 화면 진입을 넘어선 활동 증거 조건 | 공통 ID + 활동별 조건 |
| completion policy | 놀이 단위의 종료 조건 | 활동별, 성공과 분리 |
| difficulty/config schema | 범위와 허용값 | 활동별·승인된 값만 |
| event schemas | event type별 versioned payload | 공통 envelope + 활동별 payload |
| tutorial reference | feature ID/tutorial version | 선택, 첫 사용/새 버전 정책 적용 |
| curriculum mappings | 누리과정 버전·영역·근거 | 연계를 주장할 때만 명시 |
| reward policy references | 승인된 정책 ID/version | 선택, activity UI에서 직접 지급 금지 |
| accessibility profile | 대체 입력, 시청각 지원, 모션/시간 조정 | 공통 최소 기준 + 활동별 세부사항 |

공통 접근성 최소선은 충분한 조작 영역, 아이콘만이 아닌 이해 가능한 지시, 색상 외 상태 구분, 음성 재생/음소거, 도움 요청 및 활동이 지원하는 대체 조작이다. 활동별 대체 입력과 시간·감각 조정은 해당 Activity Version에서 선언한다.

정확한 schema와 공개 상태 값은 사용자 승인 전 확정하지 않는다.

## 19. 상태 전이 통합 명세

```text
Plan: draft -> published(revision N) -> superseded by N+1 (history retained)
Item: pending -> in_progress -> paused -> in_progress -> completed
                         |                         -> cancelled (policy-defined)
                         +-> interrupted (cause/actor recorded; resume may use new session)
Session: active -> completed | paused/ended | interrupted
Event: append-only; correction is a new authorized event
Input: accepted | uncertain | invalid | system_error
Assessment: correct | incorrect | not_assessed (optional activity capability)
```

- 아이의 자발적 중단, 교사 개입, 시스템 오류를 별도의 event actor/reason/time으로 구분한다. 이 사건은 과거 결과를 덮어쓰지 않는다.
- 종료된 세션을 재활성화하지 않는다. 재진입은 새 session을 만들고 해당 활동이 지원할 때 기존 item/round/artifact를 연결한다.
- 시스템 오류는 아이의 실패나 오답이 아니다. 자발적 중단, 교사 개입, 시스템 장애는 actor/reason/time을 가진 별도 사건으로 기록하며 상태 전이와 권한 검사는 서버 계약으로 구현한다.

## 20. 데이터 출처·계보·생명주기·개인정보

| 독립 축 | 후보 값 | 의미 |
|---|---|---|
| data origin | actual / synthetic / unknown | 실제 체험, 합성 검수, 원 출처 불명 |
| lineage | legacy 여부 + contract/schema version | 기록 당시 데이터 계약 계보. origin과 독립 |
| environment | home / institution / review 등 | 권한·집계 맥락. 정확한 값 집합은 미정 |
| actor | child / teacher / system / future guardian | 사건 발생 주체와 권한 평가 입력 |
| selection origin | teacher planned / child added / free play / not applicable | 계획 출처. 실제/합성 여부와 독립 |
| validation status | accepted / rejected / pending 등 계약 상태 | 서버 검증 결과. 검증 실패를 학습 실패로 해석하지 않음 |

기존 출처 미확인 이벤트를 actual/synthetic으로 소급 추정하지 않는다. 신규 기록의 origin/context는 서버가 결정한다.

- 목적에 필요한 최소 식별자와 놀이 기록만 저장한다. 이름·생년월일·카메라 원본은 별도 승인 없이 공통 이벤트에 포함하지 않는다.
- 보존 기간, 삭제/비식별화 요청자, 백업 만료, 내보내기, 보호자 동의는 법적·운영 검토 후 확정한다.
- 교사 관찰은 작성자·시각·정정 이력이 있는 별도 자료이며 원본 게임 이벤트와 합치지 않는다.
- DearDot 전송은 목적·동의·allowlist·가명 ID·감사 정책이 승인되기 전 비활성으로 둔다.

## 21. 정책 버전 및 하위 호환성

| 정책 종류 | 버전 축 | 변경 원칙 |
|---|---|---|
| 활동 규칙/config | Activity Version | 세션에 사용 버전을 고정, 사용된 버전 불변 |
| 이벤트 payload | event schema version | 과거 version 해석 또는 명시적 unknown 처리 |
| 참여/완료 | policy version | projection에 기준 ID/version 기록, 소급 재분류 금지 |
| 튜토리얼/안내 | feature + tutorial version | 새 버전 경험을 구분 저장 |
| 배지/테마 | reward policy version | 기존 근거 보존, 회수·재지급은 승인 절차 |
| 누리과정 매핑 | framework version + mapping revision | 교육과정 근거/버전 기록 |
| 동의/외부 제공 | purpose + terms version | 목적 변경 시 기존 동의 자동 승계 금지 |

API 버전과 DB migration revision은 별도 축이다. 호환성은 기존 클라이언트가 미지원 capability를 오해하지 않고 과거 기록이 삭제·무단 재해석되지 않는지로 검증한다.

## 22. 정식 스키마 단일화 및 전환 계획

### 현재 후보

- 기존 정식 데이터: `players`, teacher/institution 관계, `activities`/`activity_versions`, `play_sessions`/`play_events`, reward tables.
- 정식 Phase 01 후보: `phase01_models.py`의 `phase01_*` 묶음과 `/api/v1/daily`; migration 0006 후보이며 TiDB에 미적용.
- 격리 실험: `daily_play_schema.py`, `daily_play_isolated_api.py`; 인메모리 SQLite/격리 review 용도.

### 단일 기준 전환 제안

1. 공통 의미 기준은 본 문서 승인본, 정식 서비스 schema/API 구현은 한 세트만 둔다.
2. 정식 저장 후보는 `phase01_models.py`와 API를 우선 검토하고, `daily_play_schema.py`는 운영 DDL 대상이 아닌 격리 fixture/reference로 제한한다.
3. 격리 API는 즉시 삭제하지 않는다. 검수 서버·기록 의존성을 확인한 뒤 정식 계약 호환 adapter/test로 옮기고, 기존 자료는 승인 없이 삭제하지 않는다.
4. 0006은 선택적 rounds/attempts, 출처/계보, 중단 원인 등 이번 설계 결정 반영 후 재검토한다. CHECK/FK 강제 확인 실패 시 적용 차단을 유지한다.
5. SQLite 테스트를 TiDB DDL·동시성·복구 확인으로 대체하지 않는다. 대상 검증·백업 복구·권한·DDL/DML 영향이 승인되기 전 공용 DB에 적용하지 않는다.

부분 DDL 실패 시 생성 객체·제약·journal·기존 데이터 상태를 읽기 전용으로 조사한다. 자동 DROP, journal 임의 완료, 기존 데이터 덮어쓰기는 금지한다. 롤백은 우선 구버전 애플리케이션 복귀와 신규 테이블 보존 방식으로 계획한다.

## 23. 공식 보상 승인 추적 현황

기존 사용자 승인 기준은 **공식 배지 70종**, 테마 수치 **4·8·11·21·34**이며 이 수치·개수는 변경하지 않는다. 누적 배지 수 기준인지 테마별 지정 배지 기준인지는 원 승인 근거와 기존 DB 규칙 확인 전 확정하지 않는다.

| 추적 단계 | 현재 확인 | 상태/다음 증거 |
|---|---|---|
| 승인 원본 | 이전 사용자 승인 대화에 70종과 4·8·11·21·34가 명시됨. preflight에는 원본 MySQL dump가 저장소에 없다고 기록 | 승인 숫자 보존. 항목별 원본 명칭/조건 자료 위치는 미확인 |
| 규칙 ID/이름/조건 | `reward_rules.py`: 총 정의 71, 코드 계산상 active candidates 70, inactive 1 (`draft-v1:EXPRESSION:PAPER`) | 후보는 승인 원본을 대신하지 않음. 소스 주석에는 현재 계산과 다른 inactive 설명이 있음 |
| 에셋 | `reward_catalog_preflight.json`: 공식 이미지 70개와 70 후보 rule match, 이미지 누락 0으로 보고 | 후보 매칭 자료. 승인된 이름/조건과 에셋의 원본 일치 재확인 필요 |
| 시드 | `reward_catalog_prepared.sql`은 정의를 inactive로 준비하고 기존 획득 행 변경은 없다는 주석 | 준비 SQL은 실행 증거가 아님. 70행 승인 매핑 검증 필요 |
| 테마 | `reward_policy.py`는 승인 수치와 같은 map 및 다른 threshold options 보유. 주석에는 별도 승인 필요 문구 | 사용자 승인이 코드 주석보다 우선. counting basis와 DB 현재값 미확인 |
| 실제 DB | 이번에 조회하지 않음 | ID·활성 여부·정책·획득 상태 미확인으로 남김 |

행 단위 추적표는 [`backend/reward_catalog_preflight.json`](../../backend/reward_catalog_preflight.json)의 후보 자료를 출발점으로 삼을 수 있다. 최종 표에는 `approval_ref`, `rule_id`, `name`, `criteria`, `asset_path`, `seed_id/status`, `database_id/status`, `theme_basis`, 검증 근거를 연결해야 한다. 이번 검토에서 DB 상태를 채우거나 추정하지 않는다.

## 24. 통합 DEC 등록부 및 이행 상태

상태 꼬리표는 요청에서 정한 의미로 쓴다. 한 DEC에 설계 방향이 반영되어도 구현·검증 완료를 뜻하지 않는다.

| DEC | 제목 | 통합 결정 및 현재 적용 상태 | 미완료 분류 |
|---|---|---|---|
| DEC-01 | 실제 참여 증거와 참여일 | **이번 통합 결정안 반영.** Activity Version은 활동별 유효 참여 증거와 조건을 선언한다. 로그인, 단순 화면 진입, 튜토리얼만으로 참여를 만들지 않는다. 참여는 정답·도움·완료와 분리하며 같은 아동의 같은 Asia/Seoul 날짜는 한 참여일로 중복 집계하지 않는다. | **구현 미완료, 검증 미완료.** 활동별 증거 조건은 Activity Version 설계로 위임. 기존 API의 round_result 의존 제거 필요. |
| DEC-02 | 완료·성공·실패·입력 인식 | **이번 통합 결정안 반영.** 완료와 학습 성공은 별개다. 중단·미완료·평가 미실시·평가상 미성공·시스템 오류는 구분한다. 평가 capability가 없으면 not_assessed이며, 불확실/무효 입력 및 시스템 오류는 유아의 오답·실패가 아니다. | **구현 미완료, 검증 미완료.** 평가 결과와 종료 조건은 개별 놀이 명세로 위임. |
| DEC-03 | 공통 놀이 계약과 선택 기능 | **이번 통합 결정안 반영.** Activity Version이 놀이 고유 규칙·분량·평가·라운드/시도·작품 저장/복원 등 선택 capability를 선언한다. 공통 엔진은 권한·생명주기·이벤트·무결성만 책임진다. | **개별 놀이 설계 위임, 구현 미완료.** 확정되지 않은 교육적 수치·조건을 이 문서에서 정하지 않음. |
| DEC-04 | 계획 변경 및 교육적 개입 | **이번 통합 결정안 반영.** 시작 전 항목은 수정·취소할 수 있다. 진행 중에는 교사가 교육적 판단으로 중단·대체·순서 변경할 수 있으나 revision, 행위자, 이유, 시각을 남긴다. 완료 기록은 수정하지 않는다. 자발적 중단·교사 개입·시스템 장애를 구분한다. | **구현 미완료, 검증 미완료.** 기관 권한의 실제 배포 절차는 법적·운영 검토. |
| DEC-05 | 계획 놀이·유아 선택·자유 놀이 | **이번 통합 결정안 반영.** `teacher_planned`, `child_added`, `free_play`를 구분한다. 교사는 자유 놀이 가능 시간과 허용 활동을 설정한다. 허용된 자유 놀이는 참여/기록에 반영할 수 있으나 교사 계획 완료에 자동 포함하지 않으며 보상은 승인 정책만 적용한다. 자동 대체와 교사 계획 변경도 구분한다. | **구현 미완료, 검증 미완료.** 자유 놀이별 참여 증거 및 보상 연결은 DEC-01/11 정책과 개별 놀이 명세에 의존. |
| DEC-06 | 데이터 출처와 계보 | **이번 통합 결정안 반영.** `data_origin`(actual/synthetic/unknown), legacy/계보, 계약 버전, 환경, 행위자, 선택 출처, 검증 상태는 서로 다른 축이다. 출처 불명은 추정하지 않으며 합성 데이터는 실제 아동 통계와 실제 보상에서 제외한다. | **구현 미완료, 검증 미완료.** 기존 행의 출처 및 DB 현황은 근거 확인 필요. |
| DEC-07 | 소속 변경 뒤 기록 접근 | **이번 통합 결정안 반영.** 당시 기관·학급·교사 맥락을 보존한다. 이전 담당자의 통상 접근은 관계 종료 시 끝나고 과거 접근권한을 신규 기관·교사에 자동 승계하지 않는다. 예외는 목적·역할·기간·감사 근거가 있어야 한다. | **법적·운영 검토 필요.** 실제 보존 기간, 정정/내보내기 및 예외 승인 역할 미확정. |
| DEC-08 | 보호자 관계·동의 계약 | **이번 통합 결정안 반영.** 향후 검증된 보호자 관계, 제한적 읽기 전용 열람, 동의 버전·범위·철회·접근 로그를 표현할 계약을 둔다. 복수 보호자 및 관계 변경을 고려한다. 실제 화면/API 사용은 별도 승인 전 보류한다. | **법적·운영 검토 필요, 구현 미완료.** 보호자 확인·권한·동의 법적 기준 미확정. |
| DEC-09 | 관리자와 교차 기관 접근 | **이번 통합 결정안 반영.** 최소 권한·목적 제한이 기본이다. 상시 광범위한 교차 기관 아동 기록 접근은 허용하지 않는다. 예외 접근은 대상·목적·승인자·기간·감사 로그를 갖춰야 한다. | **법적·운영 검토 필요, 구현 미완료.** 운영자 역할·승인·긴급 접근 절차 미확정. |
| DEC-10 | 7일 적응 안내 | **기존 승인 완료 + 이번 통합 결정안 반영.** 1–2일 전체 안내, 3–4일 부분 안내, 5–6일 독립 조작 우선, 7일 이후 익숙한 기능의 자동 안내 해제를 유지한다. 실제 유효 참여일을 세고 비연속 참여를 허용한다. 신규 기능/튜토리얼 버전은 안내를 유지하며 도움·다시 보기는 언제나 가능하다. 교사 재설정은 기능·버전·행위자·사유 이벤트이며 과거 참여/성취/보상을 지우지 않는다. 도움 요청은 실패가 아니다. | **구현 미완료, 검증 미완료.** 저장·조회 연결과 날짜 fixture 검증 필요. |
| DEC-11 | 배지·테마 승인 및 추적 | **기존 승인 완료.** 공식 배지 70종과 테마 기준 4·8·11·21·34를 그대로 보존한다. 승인 원본→ID/이름/조건/놀이 매핑→에셋→시드→DB→화면을 추적한다. 70개 코드 후보를 승인 원본의 증거로 간주하지 않는다. 누적/테마별 산정은 기존 승인 근거에서 확인하고, 정당한 기존 지급을 소급 회수하지 않으며 중복 지급을 방지한다. | **기존 근거 확인 필요, 구현 미완료, 검증 미완료.** 기준 수치의 산정 의미·70행 매핑·실제 DB는 확인되지 않음. |
| DEC-12 | 관찰·집계·교육과정·AI 해석 | **이번 통합 결정안 반영.** 원본 행동, 파생 관찰 수치, 교사 관찰, AI 해석을 분리한다. 참여·완료·시도·재시도·평가·도움·교사 개입·자유 놀이를 구별하고 지원 가능한 지표만 제공한다. 누락/0/평가 안 함/출처 불명을 구별한다. 단일 점수로 발달·흥미를 추정하지 않는다. 누리과정 연결에는 승인된 버전과 근거를 요구한다. | **개별 놀이 설계 위임, 구현 미완료, 검증 미완료.** 놀이별 목표·관찰 가능 행동·누리과정 근거는 개별 명세에서 승인. |
| DEC-13 | 개인정보 생명주기와 안전 | **이번 통합 결정안 반영.** 목적 제한·최소 수집·최소 권한·동의/철회·보존·삭제·내보내기·백업 생명주기를 공통 계약에 둔다. 별도 승인된 필요가 없으면 카메라 영상·얼굴 이미지·원시 손동작을 서버에 저장하지 않는다. 승인되지 않은 실아동 데이터 수집·외부 제공은 차단한다. | **법적·운영 검토 필요.** 법정 보존·삭제 기한, 보호자 동의 및 요청 처리 기준 미확정. |
| DEC-14 | API 원본·검증·오류·호환 | **이번 통합 결정안 반영.** OpenAPI를 원본 계약으로 하고 생성 TypeScript 타입과 runtime validation을 실제 호출 경로에 연결한다. 오류는 `code`, 안전한 `message`, `request_id`, 선택적 `field_errors`, 재시도 가능 여부를 제공하고 내부 DB/비밀정보를 노출하지 않는다. payload/API 버전을 두고 기존 클라이언트를 고려해 단계적으로 폐기한다. | **구현 미완료, 검증 미완료.** 실제 client 연결, 오류 envelope 및 지원 클라이언트별 호환 기간 확인 필요. |
| DEC-15 | 정식 스키마·마이그레이션 승인 게이트 | **이번 통합 결정안 반영.** 정식 write contract는 하나만 둔다. 격리 스키마는 fixture/호환성 검증용이다. 대상, 백업과 실제 복원시험, 제약 조건, 격리 시험 및 명시 승인을 선행한다. 공용 개발 DB 변경 승인자는 사용자다. CHECK 보호 및 운영 쓰기 차단을 해제하지 않는다. 부분 적용은 상태를 조사해 재개/복구하며 임의 삭제·journal 수정·무조건 재실행을 금지한다. TiDB 백업/복원/마이그레이션은 별도 승인 게이트다. | **구현 미완료, 실환경 검증 미완료.** 이번 범위는 설계 반영뿐이며 DB 적용은 승인 전 금지. |
| DEC-16 | DearDot 데이터 경계 | **이번 통합 결정안 반영.** 독립 서비스를 유지하고 원본 이벤트·파생 관찰·교사 판단·AI 해석을 분리한다. 목적별 최소 허용목록과 가명 식별자를 사용하며 내부 원본 ID나 전체 이벤트를 무조건 전달하지 않는다. 동의·철회·필드·역할·보존·삭제 계약을 설계한다. | **법적·운영 검토 필요, 구현 미완료.** 실전송은 별도 승인 전 차단. |
| DEC-17 | 복원·오프라인·접근성 | **이번 통합 결정안 반영.** 활동이 지원하는 범위에서 같은 기기 복원을 제공하고, 제한된 로컬 outbox는 원 event ID 재전송을 사용한다. 로컬 기록과 서버 확정 기록을 구별하고 다기기 충돌을 막는다. 실시간 다기기 동기화는 후속 확장이다. 최소 접근성은 충분한 터치 영역, 색상 외 구분, 음성 재생/음소거, 도움 요청 및 지원되는 대체 조작을 포함한다. | **개별 놀이 설계 위임, 구현 미완료, 검증 미완료.** outbox 한도/만료/충돌·재시도 실패 정책과 활동별 대체 입력은 확정·시험 필요. |

### 결정 상태의 범위

- **기존 승인 완료:** 공식 배지 수량 70, 테마 수치 4·8·11·21·34, 7일 안내 구간. 승인된 값은 현재 구현의 주석이나 대체 후보보다 우선한다.
- **이번 통합 결정안 반영:** DEC01–09, DEC12–17의 위 표에 명시된 공통 방향. 이는 정책 틀의 승인이지 운영 설정·법률 판단·실행 승인이 아니다.
- **기존 근거 확인 필요:** DEC11의 승인된 개별 배지 행, 지급 조건, 테마 수치의 누적/테마별 의미, 시드 및 실제 DB 매핑. 추정 금지.
- **법적·운영 검토 필요:** DEC07–09, DEC13, DEC16 및 실데이터 처리를 수반하는 DEC15의 실제 적용 절차.
- **개별 놀이 설계 위임:** DEC01–03, DEC05, DEC12, DEC17의 활동별 evidence, 평가/종료 조건, 학습 목표, 대체 입력.
- **사용자 최종 승인 필요:** 현재 통합안에서 새로 남은 공통 원칙의 포괄적 재승인은 요구하지 않는다. 남은 판단은 식별된 증거 부재, 법률·운영 세부사항, 구체적 DB 적용 또는 개별 놀이 정책에 한정한다.

### 사용자 결정이 다시 필요한 경우와 선행 관계

당장 공통 문서 승인을 막는 추가 정책 선택은 없다. 다음 절차에서 사용자의 별도 결정/승인이 필요한 것은 실행 경계 또는 근거 부재가 해소되지 않을 때다.

1. **DEC11 근거 확인:** 승인 원본에서 70개 ID/조건 및 테마 기준이 누적 합계인지 지정 배지 묶음인지 대조한다. 예: 배지 4개를 얻었을 때 첫 테마가 열리는지 판단하려면 원 승인 정의와 과거 DB 규칙을 먼저 확인해야 한다. 근거가 없으면 해당 의미를 사용자에게 질의한다.
2. **DEC07–09·13·16 운영/법률 결정:** 보호자 확인과 동의, 소속 변경 후 보관·열람, OA 예외 접근, 삭제/보존 기간, DearDot 제공 목적을 관계·권한 정책보다 먼저 정한다. 예: 유아가 기관을 옮겼을 때 이전 교사가 기록을 계속 보는지, 예외적으로 누가 승인하는지는 코드 관행으로 추정하지 않는다.
3. **DEC15 실제 DB 적용 승인:** 목표 DB 식별, 백업의 실제 복원 검증, CHECK 등 제약 지원, 격리 적용 결과와 복구안을 제시한 뒤 DDL/DML 실행을 별도로 승인받는다. 사용자가 개발 DB 변경 승인자라는 원칙은 이 실행 승인을 자동으로 부여하지 않는다.
4. **개별 Activity Version 승인:** 공통 계약을 바탕으로 각 놀이의 유효 참여 행동·평가 여부·놀이 단위 종료·접근성 대체 조작을 결정한다. 예: 상상표현놀이는 작품 조작 또는 저장 중 무엇을 참여 증거로 쓸지, 수 세기는 어떤 문제 단위에서 완료되는지 해당 교육 명세에서 결정한다.

### 기존 승인값과 구현 증거의 차이

상세 보상 추적표는 §23에 둔다. 요약하면 승인값은 70종 및 4·8·11·21·34로 고정되어 있지만 코드의 70개 활성 후보, 이미지 사전검사, 준비 SQL은 각각 후보 근거일 뿐이다. 실제 DB는 이번 작업에서 조회하지 않았으며 개별 지급·테마 기준·에셋 관계의 완전 일치는 미검증이다.

## 25. 공통 설계 완료 게이트

상태 용어: **설계**=승인된 계약, **구현**=정식 경로 연결, **자동 검사**=반복 가능한 테스트, **브라우저**=실사용 흐름, **실환경**=격리 TiDB 제약·복구 검증. 한 단계 통과는 다음을 대신하지 않는다.

| 완료 조건 | 근거 | 현재 설계 | 현재 구현/검증 |
|---|---|---|---|
| 용어와 선택적 활동 증거 | 본 문서 3/13/18/24절 | 공통 계약 반영; 활동별 증거 위임 | 실제 활동 통합 미완료; 이번 테스트 없음 |
| 참여·평가·인식·완료·중단 구분 | 본 문서 13/19/24절, `phase01_api.py` | 공통 정의 반영; 활동별 종료/평가 위임 | 일부 후보 코드; 모든 활동 검증 아님 |
| 데이터 책임·권한 원본 | 본 문서 14/16/20/24절, `backend/models.py` | 최소권한·맥락보존 원칙 반영; 세부 법률/운영 결정 대기 | 기존 teacher/institution API; guardian 통합 미완료 |
| API-DB 정식 단일화 | 본 문서 17/22절, `phase01_models.py`, `daily_play_schema.py` | 정식 후보/실험 경계 제안 | 0006 미적용, 통합 미완료 |
| 70 배지·5 테마 승인 추적 | 본 문서 23절, `reward_catalog_preflight.json` | 수량/수치 보존 | 후보 70 매칭 보고; 원 승인/실제 DB 대조 미완료 |
| 교사 개입·누리과정·접근성 | 본 문서 14/16/18/24절 | 공통 원칙 반영; 활동별 매핑/대체 입력 위임 | 일부 observation 후보; 실사용 기능 미완료 |
| 7일 안내·예외 영속성 | 본 문서 18/21/24절, `daily_guidance.py` | 구간 및 예외 원칙 반영 | 순수 로직 후보; 서비스 저장/UI 미완료 |
| 개인정보·동의·DearDot | 본 문서 16/20/24절 | 설계 경계 반영; 법률/운영 결정 대기 | guardian/DD 실제 전송 없음 |
| 멱등성·동시성·복구 | 본 문서 17/22절, `migrate.py` | 전환 절차 제안 | SQLite 일부 테스트; TiDB 동시성/복구 미검증 |
| 신규 놀이 추가 기준 | 본 문서 13/18/26절 | 절차 초안 | 새 archetype E2E 미검증 |

현재는 **공통 결정안 문서 반영 완료, 구현 및 실환경 검증 대기** 상태다. 설계 방향 반영, 코드 구현, 자동 테스트, 브라우저 검증, 격리 TiDB 적용은 서로 다른 완료 상태다. 본 문서 작성만으로 구현이나 실환경 검증 완료로 간주하지 않는다.

## 26. 신규 놀이 등록 및 검증 기준

1. Activity ID/version, 공개 상태, 역할·환경 범위를 선언한다.
2. 라운드·시도·평가·작품·재개·교사 개입 중 필요한 capability만 선택한다.
3. 참여 증거·완료·평가·입력 인식 상태를 각각 정의한다. 근거가 없으면 성공/실패를 만들지 않는다.
4. event envelope, 버전 있는 payload schema, 권한, 멱등성, 출처/계보를 검증한다.
5. 누리과정 연계를 주장할 때는 framework version과 직접 근거를 첨부한다.
6. 승인된 보상 정책 ID만 참조하고 놀이 컴포넌트가 배지를 지급하지 않는다.
7. 자동 계약 검사: 유효/무효 payload, 권한, 중복, 상태 전이, 인식 오류와 평가 분리.
8. 저장소/API 검사: 원본 이벤트·projection 일치, 개입/중단/재개, 동시 요청, 기관 경계.
9. 브라우저 검사: 직접 조작, 안내·도움, 접근성, 복귀, 화면/API/DB 대조.
10. 격리 실환경 검사: TiDB schema·transaction·재시작 지속성·복구. 운영 변경은 별도 승인.

가위바위보·묵찌빠·수학·상상표현·탐색형 예시는 계약 확장성 검토용이며, 분량·교육 성취·보상 조건을 승인하는 근거가 아니다.

## 27. 결정안 구현 이행 계획

아래 순서는 공통 기반의 선행 관계다. 이 표는 후속 구현 계획이며 이번 문서 반영 자체가 코드·DB 작업의 승인은 아니다.

| 순서 | 작업 묶음 | 구현 범위 및 기존 자산 재사용 | 선행/차단 조건 | 완료 증거 |
|---|---|---|---|---|
| 0 | 승인 근거·현황 대조 | §23 추적표를 승인 원본·에셋·코드 후보·시드·DB 읽기 결과로 채울 수 있게 준비. 실제 DB는 이번 문서 작업에서 조회하지 않음 | 승인 원본 부재 시 DEC11 의미를 추정하지 않고 질문. DB 쓰기 금지 | 배지 70행과 테마 5개 근거 연결, 불일치 목록, 조회 대상 명시 |
| 1 | 정식 계약·OpenAPI 원본 | 기존 `models.py`, `phase01_models.py`, API/OpenAPI와 타입 생성 경로 재사용. 선택적 capability, evidence, origin/lineage/context, validation 및 오류 envelope 정리 | 격리 스키마와 정식 write contract의 소유자 구분. 검수 의존성 확인 전 중복 파일 삭제 금지 | schema/type/runtime 검증 및 호환성 기준 |
| 2 | 정식 스키마·저장소 후보 | `phase01_*`와 기존 `play_sessions`/`play_events` 관계를 기준으로 revision, 선택적 round/attempt, 중단 원인, 개입, participation evidence를 정리 | CHECK 보호 유지. FK/unique/transaction/TiDB 검증. 마이그레이션 후보를 실제 DB에 적용하지 않음 | 마이그레이션 후보, 기존 행 호환 정책, 복구·재개 계획 |
| 3 | 권한·계획·생명주기·멱등성 | 기존 auth/assignment/repository를 재사용. plan revision, planned/child-added/free-play, 중단 actor/reason/time 및 동일 event ID 재시도를 연결 | DEC07–09·13의 운영 세부사항은 검토 대기. 활동별 완료 기준을 임의 생성하지 않음 | 권한 부정·상태전이·동시성·중복 요청 테스트 |
| 4 | 활동·Recorder·보상·안내·교사 projection 연결 | 기존 Activity Version, API recorder/outbox, reward evaluator, daily guidance, teacher projection을 단일 서버 원본에 연결 | DEC11 근거와 각 활동의 participation/completion/assessment 명세 필요 | 실제 놀이 브라우저 흐름과 event·보상·집계 대조 |
| 5 | 개인정보·외부 연동 경계 | 보호자 관계/동의, 관리자 예외 grant, DearDot allowlist를 계약으로 준비. 카메라 원본은 별도 승인 없는 기본 비저장 | 보존·삭제·동의·외부 전송은 법률/운영 승인 전 비활성 | 권한·철회·감사 테스트, 허용 필드만 전송함을 검증 |
| 6 | 격리 TiDB·복구·브라우저 검증 | 백업 생성과 별도로 실제 복원 리허설. SQLite 계약검증 후 격리 TiDB DDL·동시성·재시작 및 대표 활동 E2E 확인 | 대상 확인, 복원 성공, 제약 지원 및 구체적 DB 적용 승인이 필요. 운영 DB는 범위 밖 | 실행 로그, 정합성 조회, 복구 리허설, 브라우저/API 증거 |

### 기존 자산 재사용 및 중복 책임 해소

- 기존 `PlaySession`/`PlayEvent`는 원본 놀이 기록과 기존 클라이언트 호환에 사용한다. 공통 모델은 이를 대체하지 않고 필요한 계획·참여·튜토리얼·관찰 참조를 추가하는 방향으로 검토한다.
- `daily_play_schema.py`와 `daily_play_isolated_api.py`는 격리 fixture/호환성 기준으로 제한한다. 정식 경로는 한 repository/API 계약으로 수렴하되 의존성과 기록을 확인하기 전 파일이나 데이터를 제거하지 않는다.
- `phase01_models.py`/API/Repository는 정식 후보이지 production-ready 구현이 아니다. 선택적 capability를 반영하고 실제 TiDB 호환 검증을 통과해야 한다.
- 기존 outbox의 event UUID와 보상 멱등성 원리를 재사용한다. 참여일·교사 지표·배지 지급은 화면마다 재계산하지 않고 서버의 버전된 정책 projection을 따른다.
- `deardot_adapter.py`는 projection 후보로 재사용하되 목적·동의·allowlist 승인 전 외부 전송을 연결하지 않는다.

### 공통 설계 게이트 판정

| 게이트 | 현재 판정 | 남은 조건 |
|---|---|---|
| 공통 방향 및 DEC-01–17 반영 | 문서 설계 반영 완료 | 본 문서 §§13–24를 공통 기준 후보로 유지 |
| 공통 원칙 차원의 추가 사용자 정책 | 현재 추가 미결 없음 | 근거 미확인·법률/운영 세부·실제 DB 적용은 각각 별도 의사결정 트랙 |
| 활동별 교육·평가 규칙 | 미완료, 활동 설계로 위임 | Activity Version별 evidence/completion/assessment/목표 승인 |
| 정식 데이터/API 계약과 단일 write path | 미완료 | 이행 계획 1–3단계 및 호환성 검증 |
| 배지 원본 및 테마 의미 | 근거 확인 대기 | 70종 매핑과 4·8·11·21·34의 기준 의미 확인 |
| 법률·운영 데이터 정책 | 검토 대기 | 기관 이동, 보호자 동의, 관리자 접근, 보존/삭제, 외부 제공 |
| 자동·브라우저·실환경 검증 | 미완료 | 이행 계획 4–6단계. 문서 작성만으로 통과 처리하지 않음 |

**다음 공통 기반 단계:** 승인된 공통 계약과 저장소 자산을 대조하고 정식 API/schema 후보 및 격리 테스트 계획을 구체화한다. 실제 TiDB DDL/DML, 권한/전역 설정 변경, 운영 DB 접근·변경, DearDot 전송은 별도 구체 승인 전 실행하지 않는다.
