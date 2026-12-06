# FEATURE-086 새싹 언덕 왼쪽 진입로

## 변경 목적

통합 검수 모드에서 새싹 언덕 본체와 오른쪽 출구를 그대로 유지하면서, 언덕 왼쪽에 음수 X 좌표의 긴 숲속 진입로를 추가했다. 일반 연속 월드와 독립 장면 비교 모드는 변경하지 않았다.

## 실제 변경 파일

- `frontend/src/assets/secret-land/phaser-world-v1/continuity-v3/sprout-left-approach-v1.png`
- `frontend/src/components/secretLandUnifiedWorldPreview.ts`
- `frontend/src/components/secretLandUnifiedWorldPreview.test.ts`
- `frontend/src/components/SecretLandPhaserScene.tsx`

## 구현 방식

- 새 진입로 배경은 1536×1024 불투명 PNG를 통합 검수 모드에서만 로드한다.
- 렌더링 크기는 1800×1200이며 월드 범위는 `x=-1800..0`이다.
- 승인된 새싹 언덕 패널은 기존대로 `x=0`에 고정했다.
- 기존 언덕 경로의 첫 지점은 바꾸지 않고, 새 진입로의 마지막 점을 기존 첫 흙길 높이(`y=930` 이미지 기준)에 맞춰 합류시켰다.
- 월드 최소 X, 카메라 범위, 디버그 좌표 클램프만 통합 검수 모드에서 음수 X를 허용하도록 확장했다.
- 새 진입로 합류점 `x=0`은 통과 가능하게 했고, 기존에 검증되지 않은 다른 테마 접합부의 차단은 유지했다.

## 보호 범위

- 승인된 `sprout-integrated-user-v1.png` 원본을 수정하지 않았다.
- 새싹 언덕 오른쪽 출구와 다른 테마 패널·좌표·경로는 변경하지 않았다.
- `/play/world-phaser`의 일반 모드, 운영 DB, GitHub는 변경하지 않았다.

## 검증

- Vitest: 18개 파일, 101개 테스트 통과.
- TypeScript/Vite build 통과.
- 로컬 개발 서버에서 신규 PNG와 검수 URL의 HTTP 200 및 `image/png` 응답 확인.
- 생성한 정적 합성 미리보기: `frontend/artifacts/secret-land/feature-086-sprout-left-approach/sprout-left-entry-static-overview.png`.
- Chrome 실제 이동 캡처는 주소 이동 단계에서 Windows 브라우저 자동화 정책이 중단되어 미검증이다. 따라서 실제 브라우저에서의 경계·카메라·발 접점 완료 판정은 보류한다.

## 남은 확인

1440×900 및 1024×768에서 실제 브라우저로 왼쪽 진입로를 걸어 x=0 합류점까지 이동하고, 세로 경계와 피키 발 접점을 확인해야 한다. 이 확인 전에는 새 진입로의 시각적 최종 승인을 표시하지 않는다.
