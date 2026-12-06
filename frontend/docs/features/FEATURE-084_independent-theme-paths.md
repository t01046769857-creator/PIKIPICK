# FEATURE-084 독립 테마 배경과 보행 경로

## 목적과 범위

`/play/world-phaser-scenes`의 네 장면에 실제 보행면이 있는 단일 배경과 각 이미지 기준 경로를 연결한다. 승인된 FEATURE-083 새싹 언덕, 기존 연속 월드, 보상 API 및 운영 데이터는 변경 대상이 아니다. 개발 전용 `?testUnlock=walk`의 2000px/s와 기존 서버 해금 분리, 페이드 전환을 유지한다.

## 적용한 구성

| 장면 | 배경과 경로 | 현재 검증 상태 |
| --- | --- | --- |
| 마법 샘 | `spring-integrated-v1.png`, 1536×1024. 왼쪽 길에서 폭포와 연못 앞쪽 가로 흙길을 지나 오른쪽으로 이동한다. | 변경 후 실제 브라우저에서 흙길 클릭 이동 확인. 출구 전환과 지정 해상도 미검증. |
| 무지개 다리 | 사용자가 선택한 기존 `world-terrain-compact-rainbow-bridge-v3-2400x800.png`를 원본 그대로 사용한다. 왼쪽 길→상판의 오르막·정상·내리막→오른쪽 길. | 원본 위 좌표 정적 대조만 완료. 실제 보행과 난간 가림 미검증. |
| 구름 정원 | `garden-integrated-v1.png`, 1536×1024. 왼쪽에서 성문 앞길까지 이동한 뒤 같은 길을 되돌아 오른쪽 출구로 이어진다. | 정적 경로 대조만 완료. 실제 이동·전환 미검증. |
| 별빛 궁전 | `palace-integrated-v1.png`, 1536×1024. 왼쪽 접근로에서 포털 앞 계단 쪽으로 이동하고 마지막 지점에 정지한다. | 정적 경로 대조만 완료. 실제 이동·도착 미검증. |

세 신규 배경은 기존 테마 랜드마크와 원경을 참조하여 생성한 **검수 후보**다. 원본과 픽셀이 동일한 복제본이나 사용자가 승인한 최종 이미지가 아니며, 테마의 세부 모습이 달라질 수 있다. 재현을 위한 생성 요청 요지: `Use the existing transparent landmark and opaque landscape as visual references to create one complete 3:2 fairytale 2.5D scene; preserve the landmark's overall appearance and lighting, provide a continuous traversable dirt path, avoid people, UI and duplicate landmarks.` 각 이미지에는 해당 테마의 샘·정원·포털과 필요한 길 방향을 추가 지정했다. 원본 이미지는 덮어쓰지 않았다.

다리 전경은 원본의 앞 난간·기둥에 해당하는 픽셀만 Phaser 캔버스 마스크로 재사용하여 피키 앞 depth에 놓는다. 원본의 모양을 다시 그리거나 파일을 수정하지 않는다. 마스크의 가장자리와 다리 위 피키의 실제 깊이 관계는 브라우저에서 확인이 필요하다.

경로 좌표와 크기는 `secretLandIntegratedThemes.ts`에 이미지 픽셀 기준으로 기록했다. `secretLandScenePreview.tsx`는 배경마다 단일 이미지, 별도 피키, 각 배경 비율을 유지하는 카메라를 사용한다. 기존 40개 연속 월드 노드를 변환하지 않았다. 다리의 PC·태블릿 가로 카메라는 이미지 안에서 이동하며 검은 여백을 피하도록 계산한다.

## 확인 자료와 실행

- 원본 다리 및 좌표: `frontend/artifacts/secret-land/feature-084-scene-candidates/approved-bridge-reference-grid.png`, `approved-bridge-deck-grid.png`, `approved-bridge-route-review.png`
- 나머지 정적 대조: 같은 폴더의 `spring-route-review.png`, `garden-route-review.png`, `palace-route-review.png`. 빨간 선은 화면 기능이 아닌 검수용 경로 표시다.
- 수정 전 동일 카메라 구도의 브라우저 캡처는 이번 작업에서 확보하지 못했다. 이 자료를 Before로 대체하지 않는다.
- 로컬 개발 서버 비교 화면: `/play/world-phaser-scenes?testUnlock=walk`; 특정 테마를 격리하여 볼 때만 개발 환경에서 `&testScene=magic-spring`, `rainbow-bridge`, `cloud-garden`, `starlight-palace`를 사용할 수 있다. 테스트 상태는 서버에 쓰지 않는다.

## 검증 및 남은 일

- Vitest: 17개 파일, 97개 테스트 통과. 신규 테스트는 좌표 범위·노드 간 연속성·다리 정상과 정원 왕복·화면 비율을 확인한다. 픽셀 단위 접지나 실제 이동의 시각적 성공을 보증하지 않는다.
- TypeScript/Vite 빌드 통과. 번들 크기 경고가 있다.
- 실제 변경 후 브라우저에서 마법 샘의 이미지 로딩과 흙길 위 클릭 이동을 확인했다. 1440×900·1024×768 이동, 네 장면 전환, 다리 기둥 전경 가림, 서버 잠금과 경계의 시각 품질은 아직 확인해야 한다.
- 후보 이미지 3장에 대한 사용자 시각 검토가 필요하며, 브라우저 검증 전 전체 품질을 최종 완료로 보지 않는다.
