# FEATURE-073 — Phaser 새싹 언덕 지형 경계 보정

## 요청 범위

새싹 언덕 하단의 투명 랜드마크와 일반 보행 지형이 겹치며 보이던 이중 흙길·반투명 띠를 정리했다. 무지개 다리, 잠금 구름, 다른 지역 경로와 DB는 변경하지 않았다.

## 확인 결과

- `place-sprout-hill-v2.png`: 1536×1024, `Format32bppArgb`, 투명 알파 경계가 존재한다.
- 언덕은 월드 `(0,260)`, 표시 크기 `1100×733`, depth `3`, 하단 90px 페이드로 렌더링된다.
- 기존 `sprout-exit` 보정은 `approach-path-v2.png`를 언덕 위에 다시 그려 실제 돌길과 다른 반투명 흙길 띠를 만들고 있었다.

## 수정

`frontend/src/components/SecretLandPhaserScene.tsx`

- `sprout-exit` 합성 보정 레이어를 제거했다. 이동 계산용 경로는 그대로 유지한다.
- 기존 투명 `connector-sprout-spring-edgeblend-v1.png`를 월드 `(700,380)`에 배치해 언덕 하단과 연결 지형이 투명 가장자리로 겹치도록 했다.
- 새싹 구간 경로 노드 수는 유지하고, 언덕 출구의 중심을 연결 지형 보행면에 맞춰 다음처럼 최소 조정했다.
  - `(1070,865) → (1070,900)`
  - `(1590,825) → (1590,860)`
  - `(2110,800) → (2110,820)`
  - 첫 노드 `(550,920)` 및 이후 구역 노드는 유지했다.
- 기존 27개 노드 구조, 100px/s 이동, 발 앵커, 카메라 및 경로 보정 구조는 보존했다.

## 브라우저 캡처

- 1440×900 경계: `frontend/artifacts/secret-land/sprout-final-boundary-v2-1440x900.png`
- 1440×900 일반 화면: `frontend/artifacts/secret-land/sprout-final-before-route-1440x900.png`
- 1024×768: `frontend/artifacts/secret-land/sprout-boundary-final-1024x768.png`

디버그 패널은 캡처에서 숨겼고, 실제 게임 화면의 PNG 레이어만 확인했다. 캡처에는 빨간 사용자 주석이 포함되지 않는다.

## 검증

- `npm run test`: 14개 파일, 81개 테스트 통과
- `npm run build`: TypeScript/Vite 통과
- 1440×900 및 1024×768에서 언덕·연결 지형·피키 발 위치를 확인했다.
- 경계의 기존 이중 합성 띠는 제거됐고, 연결부는 기존 투명 PNG의 식생·흙길로 렌더링된다.

## 남은 문제

새싹 언덕 돌길 자체가 연결 PNG의 직선 흙길로 이어지는 구간에는 원본 일러스트의 곡률 차이가 남아 있다. 이는 현재 보유한 투명 연결 PNG의 형태 한계이며, 추가 이미지 제작 없이 더 크게 수정하면 원본 에셋을 왜곡하게 된다.
