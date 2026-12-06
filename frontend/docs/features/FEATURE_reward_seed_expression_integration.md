# 보상 시드 및 상상표현놀이 이벤트 연동

## 목적

일반 학습 놀이와 6종 상상표현놀이가 동일한 FastAPI 보상 흐름을 사용할 수 있도록 준비했다. TiDB 반영은 승인 전이며, 이번 작업에서는 라이브 데이터베이스에 쓰지 않았다.

## 변경 파일과 동작

- `backend/creative_events.py`: 허용된 여섯 activity ID와 저용량 이벤트 계약을 정의한다. 작품 본문, 이름, 포인터 경로는 서버로 전송하지 않는다.
- `backend/main.py`, `backend/reward_service.py`, `backend/reward_rules.py`: CREATE 세션에서 활동 시작 이벤트만 EXPRESSION 경험 배지 조건에 사용한다. 작품 저장/완료 이벤트는 점수로 취급하지 않는다. 이벤트 응답은 서버 보상 증분을 반환한다.
- `backend/migrate.py`: 70개 이미지 매핑만 추가하고 기본 비활성으로 저장하는 반복 실행 안전 시드를 제공한다. 배지 정의·테마 정책·표현 활동 계약은 한 트랜잭션에서 처리할 수 있고 기존 충돌은 전부 롤백한다. 실행 CLI는 변경 전후 보상 테이블 건수를 출력한다. 테마 수치 변경과 활성화는 전체 수치 및 명시적 승인 플래그가 모두 있어야 한다. 새싹 언덕은 4개로 검증한다. 사용자 획득/해금 기록은 삭제하지 않는다.
- `frontend/src/game/learning/learningApiRecorder.ts`, `frontend/src/components/ImaginationExpressionPlay.tsx`: 서버 기록이 활성화된 개발 환경에서만 세션을 기록한다. 놀이 시작, 저장, 완성 마일스톤만 보내고 저장 이벤트와 보상 판정 이벤트를 분리한다.
- `frontend/src/components/TreasureAttraction.tsx`: 실제 서버가 반환한 신규 배지 slug에 대해서만 보물상자 연출을 순차 실행한다. successCount나 로컬 작품 저장으로 배지를 지급하지 않는다.
- `frontend/src/components/LxpSecretLandDashboard.tsx`: 보물상자 주변 배지 미리보기, 12페이지 도감, 해금 목표 카드가 서버 보상 스냅샷과 `pikipick:rewards-updated` 이벤트를 사용한다.
- `frontend/.env.example`: 개발 기록 기능은 기본 비활성으로 명시했다. 공통 개발 TiDB에 직접 연결되는 기록 기능은 별도 테스트 플레이어 승인 후 켜야 한다.

## 보상 데이터 검토 상태

- 공식 PNG/slug 후보는 70개이며 71번째 backend draft (`draft-v1:EXPRESSION:PAPER`)는 공식 이미지와 매칭되지 않아 시드에서 제외한다.
- 후보 규칙 제목과 기준은 원본 MySQL seed의 권위 있는 대체 자료가 확인되지 않아 공식 승인으로 간주하지 않는다. 시드는 모든 정의를 비활성으로 넣으며 활성화는 별도 승인 뒤 가능하다.
- 상상표현 놀이 시작으로 증명할 수 있는 경험 조건만 후보로 연결한다. 세 개의 작품 규칙 초안은 이벤트 계약/교육 기준이 확정되지 않아 비활성으로 남긴다.
- 새싹 언덕 필요 배지 수 4는 요청으로 확정되었다. 나머지 네 테마의 최종 수치는 승인 문서에서 확인하지 못해 기존 규칙을 바꾸지 않는다.
- 기존 TiDB 상태는 사전 읽기 검사에서 badge definitions/player badges/player unlocks가 0건, theme rules 5건(비활성, 0/4/11/21/34)이었다. 이 값은 현재 승인 정책으로 취급하지 않는다.

## 승인 후 실행 경계

`backend/migrate.py seed-rewards`는 기존 reward 테이블이 이미 존재할 때만 사용할 수 있다. 기본 실행은 70개 정의를 비활성으로 추가한다. 배지 활성화에는 카탈로그 승인뿐 아니라 검토자가 승인한 slug JSON 목록이 모두 필요하다. 테마 활성화는 모든 테마 slug의 최종 배지 수를 담은 JSON과 별도 승인 플래그가 필요하며, 새싹 언덕 값은 4여야 한다. CLI는 DB 접속 전에 승인 입력을 검증한다. `--include-expression`은 활동 계약만 준비하고 `--activate-expression`은 별도 선택이다.

DB 반영 전에는 생성될 70개 정의, 활성화할 배지 slug, 다섯 테마 수치를 비교표로 다시 검토한다. 이 문서는 TiDB 반영 승인이 아니다.

## 검증

자동 검증은 관련 backend SQLite 격리 테스트와 frontend Vitest/TypeScript/Vite build로 확인한다. 이 테스트는 공통 TiDB에 접속하거나 변경하지 않는다. 실제 보상 흐름(실제 플레이어 세션, DB 기록, 브라우저 화면)은 공통 DB seed 승인 및 격리 테스트 플레이어 준비 이후에만 검증할 수 있다.

## 2026-12-06 개발 DB 반영 및 검증 기록

이전의 사전 승인 대기 문구를 갱신한다. 사용자의 개발 DB 쓰기 승인에 따라 `development` 프로필의 TLS 검증된 TiDB에 다음을 반영했다.

- `0005_rewards_and_theme_unlocks` 마이그레이션을 기록했고, 공식 이미지 매핑 70개 배지 정의를 모두 활성화했다. 이미지가 없는 `draft-v1:EXPRESSION:PAPER`는 계속 제외했다.
- 테마 해금 규칙 5개를 활성화했다. 기준은 새싹 언덕 4, 마법 샘 8, 무지개 다리 11, 구름 정원 21, 별빛 궁전 34다.
- 기존 비활성 학습 놀이 4개와 `imagination-expression` 활동 계약을 활성화했다. 기존 `expression-play`와 기존 기록은 변경하지 않았다.
- 반영 전후 기존 데이터는 놀이 세션 23건·이벤트 55건이 동일했고, 기존 사용자 배지·테마 해금은 0건에서 변하지 않았다.
- 실제 FastAPI 라우트와 개발 DB를 연결한 합성 플레이어 검증에서 WIN/LOSE/DRAW 세션 기록, 서버 배지 6종 지급, 새싹 언덕 해금, `/rewards` 스냅샷 및 discover 응답을 확인했다. 합성 검증 기록 3세션·6이벤트와 해당 플레이어의 보상 행은 개발 DB에 보존되어 있다.
- 백엔드 73건, 프론트 Vitest 159건, 프론트 TypeScript/Vite build가 통과했다. 실제 서비스 배포와 운영 DB 쓰기는 수행하지 않았다.

### 권한 재확인

같은 날 `SHOW GRANTS`를 읽기 전용으로 재확인한 결과, 개발 계정은 전역 DDL/DML 권한과 `WITH GRANT OPTION`을 갖고 있었다. 계정 권한은 변경하지 않았으며, 운영 배포 전 최소 권한 서비스 계정과 별도 마이그레이션 계정으로 교체해야 한다.
