# FEATURE-103 — 비밀나라 임베디드 화면 높이 및 보물상자 클리핑 복구

## 목적

`/play/world`에서 lazy-loaded Phaser 장면의 부모 높이가 확정되지 않아 월드가 얇은 줄처럼 축소되는 문제와, 짧은 Pixi 표시 영역에서 닫힌 상자 알파 영역 및 그림자가 경계에 닿는 문제를 보정한다.

## 변경

- `LxpSecretLandDashboard.css`: `app-shell--secret-land`에 명시적인 viewport grid를 지정했다. 레이아웃이 lazy Phaser 자식의 마운트 여부나 `:has()`에 의존하지 않으며, play card → dashboard grid → map의 남은 높이가 Phaser host까지 전달된다.
- `TreasureAttraction.tsx`, `chestAttractionGeometry.ts`: 닫힌 뚜껑과 몸체의 실제 +260px 배치를 반영한 Alpha-128 공통 경계 `(113, 445, 1028, 851)`를 사용한다. 인라인 슬롯이 160×125px일 때 상자 실제 너비는 127px, 하단은 슬롯 위에서 114.7px이며 도감 PNG의 불투명 하단 약 114.69px과 맞춘다. 실험실의 전체 프레임 맞춤 방식은 유지한다.
- 보상 및 도감 카드는 공통 이미지 행의 하단 기준을 유지하고, 필요한 Pixi 캔버스 공간만 분리해 제공한다.
- `App.tsx`, `LxpSecretLandDashboard.tsx`, CSS: 비밀나라 화면의 제목과 설명을 로고 옆으로, 기존 뒤로가기를 메뉴 왼쪽으로 옮긴다. 대시보드의 보상은 같은 너비의 두 열이고, 월드는 기존 viewport grid의 남은 공간을 사용한다. 다른 게임 화면의 헤더 선택자는 변경하지 않는다.
- 개발 모드에서 `/play/world?rewardDebug=1`을 열면 보상 카드(빨강), Canvas·이미지 표시 박스(파랑), Alpha-128 기준 영역(초록), 하단선(주황), 텍스트 슬롯(보라)을 표시한다. 초록 영역은 원본 Alpha Bounds와 CSS 배치로 계산한 검수용 표시이며 실제 화면 계측은 별도로 필요하다.

## 검증

- Vitest: 29개 파일, 153개 테스트 통과.
- TypeScript/Vite build: 통과.
- 5173의 현재 Phaser, 대시보드, Pixi 및 geometry 모듈 GET 응답: 모두 200. 직전 브라우저의 HMR 500은 현재 재현되지 않았다.
- PC 1440×900 및 태블릿 720×900에서 브라우저 치수 측정은 자동화 도구 중단으로 미완료이며, 이 문서는 이를 시각 검수 완료로 간주하지 않는다.
- 이후 헤더 및 Alpha 경계 보정 후 전체 Vitest 154개와 TypeScript/Vite 빌드가 통과했다. 화면상 실제 좌표, 개봉 VFX 및 버튼 조작은 브라우저 확인이 필요하다.

## 남은 확인

`http://127.0.0.1:5173/play/world`에서 월드가 남은 영역을 채우는지, 닫힌 상자와 개봉 VFX가 잘리지 않는지 두 기준 화면 크기에서 확인한다.
