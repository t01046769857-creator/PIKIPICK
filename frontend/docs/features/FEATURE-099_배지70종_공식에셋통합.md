# FEATURE-099 배지 70종 공식 에셋 통합

## 변경 목적

첨부된 `PIKIPICK_배지70개_UI_DB연결_적용패키지.zip`의 PNG 70개를 배지 도감의 유일한 런타임 이미지 원본으로 연결했다.

## 구현

- 공식 이미지: `frontend/src/assets/badges/collection/badge-01.png` ~ `badge-70.png`
- 카탈로그: `frontend/src/game/rewards/badgeImageCatalog.ts`
- 기존 배지 도감: `frontend/src/components/LxpSecretLandDashboard.tsx`
- 도감 스타일: `frontend/src/components/LxpSecretLandDashboard.css`
- 서버 보상 타입: `frontend/src/game/learning/learningApiRecorder.ts`
- 도감은 6개씩 3열×2행으로 표시하고, 서버 `earned_at`이 있는 항목만 컬러로 표시한다.

## 보호 범위

- `badge_definitions`, `player_badges`, 보상 규칙, 해금 로직은 변경하지 않았다.
- 운영 DB 조회·쓰기와 GitHub 작업은 수행하지 않았다.
- 백업·역사 문서 자료는 보존했다.

## 검증

- 패키지 검증: 70개 PNG, 고유 이름·rule slug, 320×320 RGBA, CSV SHA-256 일치.
- 정적 slug 대조: 패키지 70개가 현재 `backend/reward_rules.py`의 70개 slug와 일치했다. 백엔드에만 있는 `draft-v1:EXPRESSION:PAPER` 1개는 이미지 패키지에 없다.
- 프론트 Vitest: 22개 파일 / 115개 테스트 통과.
- TypeScript/Vite build 통과.

## 남은 제한

패키지 CSV의 70개 `db_badge_id`가 비어 있고 `draft_visual_assignment_not_db_verified` 상태이므로, 이미지와 운영 DB 배지 UUID의 최종 의미 매핑은 미검증 상태다. DB 변경 없이 서버가 반환하는 slug와 일치하는 획득 기록만 컬러로 표시한다.
