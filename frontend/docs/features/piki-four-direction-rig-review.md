# 피키 4방향 보행 검수 프리뷰

## 목적

기존 PikiRigLab에서 정면·후면·왼쪽·오른쪽의 움직이는 모습을 같은 화면에서 확인한다. 기존 운영 월드와 V3 측면 리그는 변경하지 않는다.

## 구현

- `PikiRigLab.tsx`에 4방향 비교 탭을 유지·확장했다. 공통 재생, 일시정지, 한 프레임, 처음으로 조작으로 네 방향을 함께 검수한다.
- 기존 좌우 `walk-v3-review/prepared` 프레임 4장을 반복 표시한다. 이는 프레임 검수 자산이지 좌우 V3 리그는 아니다.
- 정면 정지 원화와 사용자가 제공한 후면 원본에서 몸체와 두 다리를 알파 마스크로 분리했다. 원본은 보존했다.
- 정면과 후면 프리뷰를 1254×1254 아트보드, 시각 높이 1100px, 바닥 기준선 y=1198로 정규화했다. 각 `preview-manifest.json`의 원본 변환값과 추정 Pivot은 검수 초안으로 명시했다.
- 앞/뒤 두 다리는 반대 위상으로 앞뒤 깊이 이동, 작은 회전, 투영 방향에 따른 소폭 상하 이동을 하며, 화면 쪽 다리가 몸체 위로 나오도록 그리기 순서를 바꾸는 간단한 전체 다리 컷아웃 동작으로 표시한다. 파츠를 새로 그리거나 다리 길이를 늘리는 방식은 사용하지 않는다.
- 비교 결과는 `frontend/artifacts/piki-bidirectional-rig-v1/sheets/four-direction-asset-audit.png`에 기록한다.

## 검수 한계

정면·후면은 픽셀 마스크 기반 전체 다리 컷아웃이므로 V3 수준의 관절 리그가 아니다. 무릎/발목 분리, IK, 지지발 고정, 실제 접지 및 파츠 관통 검증을 통과한 상태가 아니다. 좌우는 기존 4프레임 검수 PNG 재생이며 독립 파츠 리그가 아니다. 방향 사이의 45도 전환 포즈도 없다. 그러므로 이번 결과는 네 방향의 실제 움직이는 모습을 확인하는 개발 프리뷰이고 운영 통합 승인 상태는 아니다.

## 파일

- `frontend/src/components/PikiRigLab.tsx`
- `frontend/src/assets/characters/piki/adventure/directional-preview/front-v1/`
- `frontend/src/assets/characters/piki/adventure/directional-preview/back-v1/`
- `frontend/artifacts/piki-bidirectional-rig-v1/sheets/four-direction-asset-audit.png`

## 검증

- `npm.cmd run build`: 통과 (TypeScript 및 Vite production build).
- 브라우저에서 움직임과 레이아웃을 직접 확인하는 시각 검수는 아직 완료되지 않았다.
