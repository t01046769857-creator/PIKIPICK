# MVP 데이터 계약과 TiDB 검증 계획

기준: 2026-12-04 코드와 공용 개발 TiDB SELECT. 운영 DB 쓰기·시드·인프라 생성은 하지 않았다. 활동 ID는 API의 slug이고 DB UUID가 아니다. 아래는 코드에 정의된 계약이며 실제 11개 놀이의 TiDB 성공을 뜻하지 않는다. 70개별 이미지·slug·조건·후보 UUID는 [배지 매핑표](MVP_badge_catalog_70.md)를 참조한다.

## 11종 계약

공통: `POST /api/sessions`에 slug, 버전, player ID, client session ID, mode 등을 전달하고 `POST /api/sessions/{id}/events`에 이벤트를 전달한다. 서버는 활동/버전, 사용자, 세션 및 이벤트를 `activities`, `activity_versions`, `players`, `play_sessions`, `play_events`로 연결한다. 이벤트 식별자·sequence의 세션 내 유니크 제약이 있다. 배지는 DB 활성 정의와 서버 판정기에 의존한다. 교사 집계는 단순 모든 기록이 아니라 기관 놀이 권한과 세션 문맥에 제한된다.

| 놀이 | 화면/경로 | 활동 slug / 버전 | 세부 ID | 시작·진행·결과·종료 계약 | 공용 DB 활성 | 배지 / 교사 관련성 |
|---|---|---|---|---|---|---|
| 가위바위보 | `/play/games` 선택 후 게임 상태 | `rock-paper-scissors` / 1.0.0 | WIN·LOSE·DRAW | 세션 생성, `round_result`, `session_ended` | 활동·버전 활성 | 후보 규칙, 기관 세션 집계 가능 |
| 묵찌빠 | `/play/learning` 학습 화면 | `muk-jji-ppa` / 1.0.0 | ATTACK | 세션, `round_result`, `session_ended` | 둘 다 비활성 | 후보 규칙, 기관 세션 집계 가능 |
| 수 세기 | `/play/learning` | `finger-count` / 1.0.0 | COUNT | 동일 | 둘 다 비활성 | 동일 |
| 숫자 놀이 | `/play/learning` | `number-play` / 1.0.0 | ADD | 동일 | 둘 다 비활성 | 동일 |
| 패턴·순서 | `/play/learning` | `pattern-order` / 1.0.0 | PATTERN | 동일 | 둘 다 비활성 | 동일 |
| 알록달록 숫자 그림 | `/play/imagination` | `imagination-expression` / 1.0.0 | `number-paint` | 세션, `creative_activity_started`, `creative_work_saved`, `creative_work_completed`, `session_ended` | 해당 slug 미등록 | 표현 후보 68–70 미확정; 교사 집계 방식 별도 검증 |
| 모양으로 상상하기 | `/play/imagination` | 동일 | `shape-invention` | 동일 | 미등록 | 동일 |
| 거울 속 마법 그림 | `/play/imagination` | 동일 | `mirror-drawing` | 동일 | 미등록 | 동일 |
| 반짝반짝 패턴 공방 | `/play/imagination` | 동일 | `pattern-workshop` | 동일 | 미등록 | 동일 |
| 나만의 마법 정원 | `/play/imagination` | 동일 | `magic-garden` | 동일 | 미등록 | 동일 |
| 똑딱똑딱 블록 공방 | `/play/imagination` | 동일 | `block-workshop` | 동일 | 미등록 | 동일 |

창작 이벤트는 작품 메타데이터를 전달하며 실제 그림 문서 자체의 서버 영구 저장을 의미하지 않는다. 클라이언트 저장·갤러리의 재접속 범위는 별도로 실측한다. 공용 DB의 `expression-play` 1.0.0은 비활성이나 현재 프론트 recorder, 백엔드 창작 검증·시드는 `imagination-expression`을 사용한다. 기존 레코드 UUID/FK를 덮어쓰지 않고 기존 slug를 보존하면서 새 계약을 별도로 등록하는 방안을 우선 제안한다. 기존 기록 유무와 이중 집계, 활성화 후 복귀 경로는 격리 TiDB에서 검증하고 승인한다.

`learningApiRecorder.ts`는 `import.meta.env.DEV && VITE_LEARNING_API_RECORDING_ENABLED === 'true'`이므로 운영 빌드에서 학습 4종·표현 6종 전송이 비활성이다. 플래그만 설정해서 해결되지 않는다. 배포 전 최소 수정과 인증·실패 처리·보안 검증이 별도로 필요하다. 가위바위보 recorder는 별도 경로이며 운영 빌드 실제 전송 검증이 필요하다.

## 배지와 해금

preflight는 이미지 70개·고유 slug 70개와 서버 후보 71개 중 70개 대응, 이미지 누락·slug 중복 0을 보고한다. 71번째는 공식 이미지가 없는 `draft-v1:EXPRESSION:PAPER`이며 등록·삭제하지 않는다. 후보 active 68/inactive 3은 실제 DB 활성화가 아니다. 공용 DB `badge_definitions`는 현재 0건이므로 실제 DB 지급 가능한 배지는 없다. 이미지-규칙 의미의 공식 승인, 실제 과거 DB UUID, 테마별 디자인 배정은 확인되지 않았다. 정적 검토에서 이벤트와 판정기가 있는 후보도 실제 지급 검증은 별개다.

공용 DB의 비활성 테마 5개 기준은 새싹 0, 샘 4, 다리 11, 정원 21, 궁전 34다. 이는 승인된 운영 수치가 아니다. 사용자는 새싹 4개를 지정했으나 `calculate_theme_states`는 첫 테마를 무조건 해금한다. 나머지 4개 수치와 표현 69·70 조건은 미확정이다. 실제 획득/중복 방지/자동 이동은 승인된 정의와 이벤트의 TiDB 검증을 기다린다.

## 21개 테이블 분류

분류는 현재 구현의 MVP 제안이며 삭제 지시가 아니다. DB의 실제 스키마와 필수 제약은 격리 TiDB에서 마이그레이션 후 다시 대조한다.

| 분류 | 테이블 | 근거/범위 |
|---|---|---|
| MVP 기록·보상 필수 | `schema_migrations`, `activities`, `activity_versions`, `players`, `play_sessions`, `play_events`, `badge_definitions`, `player_badges`, `theme_unlock_rules`, `player_theme_unlocks` | 세션 API·기록·DB 보상/해금 및 마이그레이션 이력 |
| 교사 기능 유지에 필요 | `teacher_accounts`, `teacher_auth_sessions`, `teacher_child_assignments`, `institutions`, `classrooms`, `enrolled_children`, `teacher_institution_memberships`, `institution_play_leases`, `play_session_contexts` | 교사 인증, 배정, 기관 토큰·세션 문맥 및 기관 기록 집계. 일반 HOME 기록과 구분 |
| 관리자 가정 기록 공유 기능 유지 | `home_record_access_grants`, `manager_access_audit_logs` | 승인된 가정 기록 접근·감사 API. MVP 포함 여부는 사용자 결정 |
| 향후 확장 전용 / 사용 미확인 | 없음으로 단정하지 않음 | 모델과 API 참조는 있으나 실제 운영 사용 여부는 검증되지 않음 |

## TiDB 검증 환경 비교

| 기준 | 공용 개발 인스턴스 내 별도 DB | 별도 Starter 검증 인스턴스 |
|---|---|---|
| 비용 | 별도 인스턴스 추가 없이 기존 한도·RU 공유 | 조직의 무료 슬롯과 $0 한도 확인 시 무료 범위 가능; 실제 슬롯·한도는 미확인 |
| 격리 | 전용 DB/계정과 권한 필요. 동일 인스턴스에서 관리자 실수·리소스 경합 위험 | 인스턴스·접두사·계정 분리, 개발 데이터와 리소스 간섭 감소. 공유 퍼블릭 호스트만으로 식별 불가 |
| 설정 | 새 DB 이름, 제한 계정 및 DB 대상 확인 | 새 인스턴스 접두사·호스트·CA·전용 설정과 대상 확인 |
| 정리 | 승인된 테스트 DB만 삭제해야 하므로 범위 검증 필수 | 테스트 인스턴스만 명시적으로 확인 후 별도 승인 아래 삭제 |

권장: 무료 슬롯과 $0 한도 및 사용자 승인이 확인되면 **별도 인스턴스**를 우선한다. 불가능하면 전용 DB/계정과 대상 allowlist를 갖춘 동일 인스턴스 방식을 검토한다. 공용·운영 접두사 및 DB 이름은 금지 목록으로 차단하고 `SELECT DATABASE()`와 인증 계정 접두사를 검증한 뒤에만 합성 데이터 쓰기를 허용한다. 쓰기 전 사용자 승인과 테스트 환경 생성이 필요하다. SQLite 성공은 MySQL 타입, 문자셋, 제약, 격리 수준, DDL 자동 커밋, 동시 트랜잭션, TLS/권한을 증명하지 않는다. TiDB DDL은 트랜잭션 롤백만으로 안전하다고 가정하지 않는다.

## 검증 및 의사결정

1. 기존 격리 Playwright 11개·API 시나리오 재사용: 환경과 인증 대상 차단, 각 놀이 시작/수행/완료, 전송 응답과 세션·이벤트 및 activity_version FK를 대조한다.
2. 같은 이벤트 재전송, 서로 다른 합성 계정, 동시 요청과 고유키 중복 방지를 확인한다. 승인된 배지·해금 정책만 따로 검증하고 합성 조건과 실제 정책을 구분한다.
3. 새로고침/재접속과 서버 재시작을 구별하고, 창작물 로컬 저장과 서버 이벤트 저장을 따로 확인한다. 교사 권한에 따른 기관 기록과 HOME 공유 기록의 조회 범위를 검사한다.
4. 운영 빌드의 기록 활성화 수정 후 PC·태블릿에서 실조작·API·TiDB 기록 일치를 확인한다. 운영 빌드가 수정되기 전 10종의 전송은 실패 예상이며 정상으로 표시하지 않는다.
5. 비용·접두사·권한·테스트 전용 대상·정리 계획을 먼저 확인하고, 실 TiDB 쓰기는 승인 이후에만 시행한다. 기존 8011 메모리 기록은 보호한다.

사용자 결정 항목: (a) 무료 슬롯이 있는 별도 테스트 인스턴스 생성과 정리 승인, (b) 공식 배지 이미지·의미 및 각 조건 승인, 특히 68–70번, (c) 새싹 외 4개 테마 수와 선행 조건, (d) 새싹 4개 정책을 실제 첫 진입에 적용할지, (e) 기존 표현 기록 호환 방식, (f) 교사/관리자 가정 기록 공유의 MVP 포함 범위. 운영 DB 생성·DDL·시드는 별도 승인 대상이다.

근거: `backend/migrate.py`, `backend/models.py`, `backend/reward_models.py`, `backend/creative_events.py`, `frontend/src/game/learning/learningApiRecorder.ts`, 기존 배지 검토표 및 격리 테스트. [TiDB Starter 무료 한도](https://docs.pingcap.com/tidbcloud/serverless-limitations/), [공유 엔드포인트와 접두사](https://docs.pingcap.com/tidbcloud/connect-via-standard-connection-serverless/).
