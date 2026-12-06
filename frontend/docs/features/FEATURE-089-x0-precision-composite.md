# FEATURE-089 x=0 정밀 합성 검증 결과

## 작업 범위

왼쪽 진입로와 승인된 새싹 언덕의 실제 런타임 표시 크기·월드 좌표를 기준으로 x=0 주변 `1800×1200` 편집 영역의 정적 합성 후보를 만들었다.

- 원본 왼쪽 진입로: 월드 `x=-1800..0`, `1800×1200`
- 승인 새싹 언덕: 월드 `x=0..1600`, `1600×1200`
- 정밀 합성 후보: 월드 `x=-900..900`, `1800×1200`

## 후보 파일

`frontend/src/assets/secret-land/phaser-world-v1/continuity-v3/sprout-x0-precision-composite-v1.png`

정적 비교:

`frontend/artifacts/secret-land/feature-089-x0-precision/x0-precision-before-after.png`

경계 조건부 후보:

`frontend/src/assets/secret-land/phaser-world-v1/continuity-v3/sprout-x0-boundary-conditioned-v1.png`

확대 비교:

- `frontend/artifacts/secret-land/feature-089-x0-precision/x0-boundary-conditioned-before-after.png`
- `frontend/artifacts/secret-land/feature-089-x0-precision/x0-boundary-conditioned-zoom.png`
- `frontend/artifacts/secret-land/feature-089-x0-precision/x0-boundary-conditioned-metrics.json`

## 검증 결과

- 후보 내부의 x=0 직접 접합선은 제거됨
- 그러나 후보와 기존 원본이 만나는 `x=-900`, `x=900` 양끝에서 새로운 수직 경계가 확인됨
- 따라서 “새로운 접합선이 없어야 한다”는 기준을 통과하지 못함
- 경계 조건부 후보는 양끝 열의 원본 대비 최대 채널 차이를 `0`으로 만들었고, 중앙 인접 열 평균 차이를 `33.76 → 7.19`로 줄였다.
- 그러나 확대 이미지에서 중앙의 잔여 색·형태 차이와 보행로 중첩 흔적이 남아 시각적 통과로 보지 않았다.
- 실제 Phaser 런타임에는 후보를 적용하지 않음
- 기존 `previewUnified=1`, 일반 연속 월드, 오른쪽 출구, A/B/C/D 연결부, 피키 경로는 변경하지 않음
- `occlusionA=1`은 이번 결과에 사용하지 않음

## 결론

현재 후보를 적용하면 x=0 선은 이동할 뿐 완전히 해결되지 않는다. 다음 수정은 합성 영역의 양끝을 실제 원본 픽셀로 보존하면서 중앙 지형을 재구성하는 방식으로 다시 제작해야 하며, 정적 비교에서 양끝 경계가 사라질 때까지 런타임 적용하지 않는다.

