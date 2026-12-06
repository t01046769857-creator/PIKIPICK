# 운영 DB 구축 준비 — 2026-12-04

이번 단계는 운영 DB 생성이나 DDL·시드를 실행하지 않는다. 공용 개발 DB는 SELECT만 수행했다.

## 변경 및 검증

- `backend/migrate.py`: 공유 TiDB 호스트는 독립 확인된 운영 접두사와 개발 `.env`의 호스트·접두사, 실제 엔진 사용자 접두사를 비교한다. 확인된 개발 대상만 허용하고 다른 대상·접두사 누락·불일치는 차단한다. production 프로필과 마커 및 기존 DDL/시드 차단은 유지한다. DB 권한이 최종 보안 경계다.
- `frontend/vitest.config.ts`: `src` 단위 테스트만 수집한다. Playwright는 기존 `frontend/playwright.config.cjs`의 `e2e`를 사용한다.
- 격리 DB를 이용한 백엔드 환경·격리 서버·보상 통합 25건, Vitest 159건 통과. TypeScript/Vite 빌드 성공. Playwright 11개 목록 확인만 했고 이번에 E2E 재실행은 하지 않았다.

## 운영 스키마 후보

기존 마이그레이션 기준 실제 테이블: `schema_migrations`; `activities`, `activity_versions`, `players`, `play_sessions`, `play_events`; `teacher_accounts`, `teacher_auth_sessions`, `teacher_child_assignments`; `institutions`, `classrooms`, `enrolled_children`, `teacher_institution_memberships`, `institution_play_leases`, `play_session_contexts`; `home_record_access_grants`, `manager_access_audit_logs`; `badge_definitions`, `player_badges`, `theme_unlock_rules`, `player_theme_unlocks`. 사용자·교사 권한 및 대시보드 범위를 포함한 후보이며 MVP에서 각 기능의 필요 여부와 실제 TiDB DDL 적용 가능성은 배포 전 검증해야 한다. FK, 이벤트 멱등성 유니크 키, 사용자별 배지·해금 유니크 키 및 인증 제약은 모델과 마이그레이션을 기준으로 검증한다.

## 초기 데이터와 미결 정책

2026-12-04 공용 개발 DB SELECT: `rock-paper-scissors` 활동·버전 1.0.0만 활성, `muk-jji-ppa`, `finger-count`, `number-play`, `pattern-order`, `expression-play` 및 버전은 비활성. 배지 정의 0개, 테마 규칙 5개 전부 비활성, 필요 수 0/4/11/21/34. 개발 DB의 이 데이터는 승인된 운영 시드가 아니다.

현재 코드의 표현 공통 활동은 `imagination-expression` 1.0.0이며 하위 ID는 `number-paint`, `shape-invention`, `mirror-drawing`, `pattern-workshop`, `magic-garden`, `block-workshop`이다. 창작 이벤트는 `creative_activity_started`, `creative_work_saved`, `creative_work_completed`, `session_ended`; 일반 놀이 계약은 `round_result`, `session_ended`다. 개발 DB의 `expression-play`와 불일치하므로 계약·활성화를 별도로 검증해야 한다.

운영에 필요한 것은 승인된 활동·버전과 공식 이미지 70종에 대한 배지 정의 및 승인된 해금 규칙이다. 70개 이미지 대 71개 후보, 표현 배지 조건, 나머지 테마 기준과 실제 지급 가능성은 정책 확정이 필요하다. 새싹 언덕 4개 요청과 `calculate_theme_states`의 첫 테마 무조건 해금 로직이 충돌한다. 운영 활성화 전에 해결해야 한다. 개발 계정·놀이 기록·획득 배지·해금 기록은 복사하지 않는다.

## 절차와 권한

1. 사용자가 운영 Connect 대상, $0 한도, 과거 자격정보의 실제 사용 여부와 교체 필요성을 확인한다.
2. 격리 TiDB에서 스키마와 승인된 시드 및 11개 활동 계약을 검증하고 결과와 변경 건수를 검토한다. 현재 공용 DB를 테스트 대상으로 사용하지 않는다.
3. 별도 승인 후 관리자 계정으로 `pikipick` DB와 전용 서비스 계정을 만들고, TLS·대상 검증 및 권한을 확인한다. 현행 production DDL·시드 가드는 차단 상태이므로 별도 승인된 실행 절차와 보호 장치 설계가 선행되어야 한다.
4. 서비스 계정은 실제 호출 기준 해당 DB에 필요한 SELECT/INSERT/UPDATE/DELETE만 최소 부여하며 DDL·계정·GRANT 권한은 부여하지 않는다. 테이블별 SQL 권한은 실제 경로를 격리 환경에서 확인한다. 관리자 자격정보는 서비스에 넣지 않는다.
5. 실제 사용자 데이터 없이 승인된 정의만 반영하고 검증한다. 배포 후 코드 배포와 DDL을 분리하며, 백업 및 복구 연습과 호환성 검증 후 승인된 마이그레이션을 실행한다.

TiDB Starter의 $0 한도에서는 무료 할당량 도달 시 연결이 거부될 수 있다. 자동 스냅샷 복원은 새 인스턴스로 수행되고 Starter는 시점 복구와 수동 백업을 지원하지 않으므로 실제 계정에서 보관·복구 가능성과 비용을 사전에 확인한다. 예시 파일 과거 값은 현재 원본이 없어 실제 비밀값인지 확인 불가하며 실제 자격정보였으면 재설정이 필요하다.
