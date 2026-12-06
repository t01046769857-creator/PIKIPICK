# FEATURE-076 새싹 언덕 오른쪽 재배치 비교 시안

## 목적

새싹 언덕을 오른쪽의 빈 지형 방향으로 옮겼을 때의 배치를 비교하기 위한 시안이다. 사용자가 옵션을 선택하기 전까지 Phaser 런타임에는 적용하지 않는다.

## 확인한 원본

- `frontend/src/assets/secret-land/place-sprout-hill-v2.png`
  - 원본: 1536×1024 PNG
  - 구성: 새싹 언덕 본체, 돌길, 언덕 내부 꽃·풀·바위가 한 장에 합성됨
  - 원본 파일은 변경하지 않음
- `frontend/src/assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-01-runtime-v1.webp`
  - 새싹 언덕 왼쪽의 일반 지형과 기존 꽃·풀 배경 기준
- `frontend/src/assets/secret-land/phaser-world-v1/continuity-v2/approach-path-grounded-v2.png`
  - 기존 일반 보행 지형의 흙길 기준

이번 시안은 합성된 언덕 내부 장식을 억지로 분리해 인페인팅하지 않고, 원본 언덕을 온전한 투명 이미지로 이동시켰다. 따라서 이전 시안에서 발생한 원형 구멍과 녹색 패치가 생기지 않는다.

## 비교 시안

| 옵션 | 이동한 언덕 월드 좌표 | 표시 크기 | 의도 |
|---|---:|---:|---|
| A | `(850, 180)` | `1100×733` | 오른쪽으로 완만하게 이동하고 왼쪽 장식 영역을 넓게 보존 |
| B | `(1120, 140)` | `1100×733` | 빈 지형을 더 많이 활용하고 다음 보행 구간과 여유 확보 |

공통으로 일반 지형의 기존 흙길 기준은 비교용으로 `(x=500, y=760, width=1600, height=360)`에 표시했다. 초록 선은 기존 경로 중심 기준이며, 최종 런타임 경로 보정값이 아니다.

## 산출물

- `frontend/artifacts/secret-land/feature-076-reposition-drafts/sprout-hill-reposition-option-a-v3.png`
- `frontend/artifacts/secret-land/feature-076-reposition-drafts/sprout-hill-reposition-option-b-v3.png`
- `frontend/artifacts/secret-land/feature-076-reposition-drafts/sprout-hill-reposition-options-comparison-v3.png`

## 적용 상태

- `SecretLandPhaserScene.tsx`: 변경하지 않음
- 기존 `sprout-exit`, 경로, 카메라, 속도, 자동 해금, 구름: 변경하지 않음
- 운영 DB 및 GitHub: 변경하지 않음
- 두 옵션 중 사용자 선택 전까지 런타임 적용 보류

## 남은 확인

시안 선택 후에만 선택한 위치를 Phaser 월드 좌표로 반영하고, 언덕 돌길 끝점과 기존 일반 보행로의 중심·발 접점을 실제 브라우저에서 검증한다.
