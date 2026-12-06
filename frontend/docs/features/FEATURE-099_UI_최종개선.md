# FEATURE-099 배지 도감 UI 최종 개선

## 변경 목적

공식 배지 70개와 기존 서버 획득 기록은 유지하면서 배지 도감의 공간 비율과 마지막 페이지 구성을 개선했다.

## 구현

- `frontend/src/components/LxpSecretLandDashboard.tsx`
  - 70개 배지를 6개씩 12페이지로 유지한다.
  - 12페이지의 남은 2칸은 DB에 등록하지 않는 `준비 중` 플레이스홀더로 채운다.
  - 서버 상태를 로딩, 조회 실패, 빈 기록, 동기화 상태로 표시한다.
- `frontend/src/components/LxpSecretLandDashboard.css`
  - 배지함 헤더를 약 142px에서 약 88px 수준으로 축소했다.
  - 데스크톱·태블릿은 3열×2행, 카드 최소 높이 195px, 그리드 최소 높이 420px을 사용한다.
  - 공식 PNG 표시 영역을 76px에서 128px로 확대했다.
  - 모바일은 2열×3행, 배지 표시 영역 92px로 대응한다.

## 보존 범위

공식 PNG, `badgeAssets.ts`, `badgeImageCatalog.ts`, DB/API, 획득·해금 조건은 변경하지 않았다. 플레이스홀더는 UI 전용이며 실제 배지 수를 72개로 늘리지 않는다.

## 검증

- Vitest: 22개 파일, 115개 테스트 통과
- TypeScript/Vite build 통과
- 브라우저 PC·태블릿 실화면 검증: 브라우저 자동화 호스트 오류로 미검증
