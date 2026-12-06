# FEATURE-085 A 연결부 숲속 산책길 후보

## 목적

새싹 언덕과 마법 샘을 기존 테마 PNG를 맞붙이는 방식으로 연결하지 않고, 두 테마 사이에 독립된 숲속 산책길 풍경을 배치한다. 이 변경은 개발용 `previewUnified=1` 검수 모드에만 적용한다.

## 적용 파일

- `frontend/src/assets/secret-land/phaser-world-v1/continuity-v3/sprout-spring-forest-trail-v1.png`
- `frontend/src/components/secretLandUnifiedWorldPreview.ts`
- `frontend/src/components/SecretLandPhaserScene.tsx`
- `frontend/src/components/secretLandUnifiedWorldPreview.test.ts`

## 구현 방식

- 새 후보 PNG는 1672×941 원본이며, 통합 월드에서 높이 1200으로 균일 배율 표시한다. 따라서 A 패널 폭은 약 2132 월드 px가 된다.
- 새싹 언덕의 오른쪽 흙길 끝점과 마법 샘의 왼쪽 흙길 시작점의 월드 Y를 각각 계산해 A 패널의 경로 양끝에 연결했다.
- A 패널은 기존 1024×1024 후보 대신 독립적인 숲·잔디·먼 산·하늘·흙길 풍경을 사용한다.
- 승인된 새싹 언덕·마법 샘 원본과 B·C·D 연결 에셋은 수정하지 않는다.
- 기본 `previewUnified=1`에서는 A 양끝 접합 경계를 계속 차단한다.
- A 연결부만 이동 검증할 때는 개발 환경에서 `?testUnlock=walk&previewUnified=1&verifyA=1`을 사용한다. 이 옵션은 운영 해금·DB 저장과 무관하며 B·C·D 차단은 유지한다.

## 보존 범위

- 일반 `/play/world-phaser`는 변경하지 않는다.
- 독립 장면 비교 모드, 오른쪽 출구, 다른 테마 좌표, 운영 DB와 GitHub는 변경하지 않는다.
- 기존 실패 후보 이미지는 삭제하거나 덮어쓰지 않는다.

## 검증

- PNG 해상도와 런타임 경로를 코드에서 확인한다.
- 정적 비교 자료 `frontend/artifacts/secret-land/feature-085-A-forest-trail/A-forest-trail-static-overview.png`에 승인 새싹 언덕·신규 A 풍경·승인 마법 샘을 나란히 기록한다.
- Vitest 18개 파일 / 103개 테스트 통과, TypeScript/Vite 빌드 통과.
- 브라우저 자동화가 가능한 경우 `verifyA=1`에서 A 접합부 이동·카메라를 확인한다. 브라우저 자동화가 불가능한 경우 코드·정적 합성 검증과 실제 화면 검증을 구분해 보고한다.
