# FEATURE-077 Phaser 개발 테스트 자동 해금·구름 표시 영역

## 목적

운영 해금 상태를 변경하지 않고 비밀나라 5개 지역을 빠르게 점검할 수 있도록 개발 전용 이동 속도와 접근 기반 자동 해금을 분리했다.

## 변경 파일

- `frontend/src/components/SecretLandPhaserScene.tsx`

## 구현 방식

- 운영 이동 속도는 `OPERATING_WALK_SPEED = 200`으로 보존한다.
- `import.meta.env.DEV`이고 URL이 `?debug=world&testUnlock=walk`일 때만 `DEV_TEST_WALK_SPEED = 600`을 사용한다.
- 키보드와 클릭/터치 이동 모두 동일한 `walkSpeed`를 사용한다.
- 개발 테스트 모드에서 현재 이동 지점이 다음 테마에 진입하면 해당 테마만 메모리 상태로 해금하고, 기존 구름 reveal tween을 시작한다.
- 개발 테스트 모드에서는 `pikipick:phaser-theme-changed` 이벤트가 `markThemeDiscovered`를 호출하지 않는다. 따라서 서버·운영 localStorage의 테마 발견 기록을 변경하지 않는다.
- 잠금 구름은 테마별 월드 폭을 사용하며, 제공된 구름 PNG의 상단·중단 경관 영역만 표시한다. 보행 경로와 피키가 구름 레이어 아래에 묻히지 않도록 하단 보행면은 노출한다.
- 일반 환경 구름과 햇살 레이어는 잠금 구름 reveal과 독립적으로 유지한다.

## 검증

- `npm.cmd run test -- --run`: 14개 파일, 81개 테스트 통과
- `npm.cmd run build`: TypeScript 검사 및 Vite 빌드 통과
- 실제 브라우저 개발 서버 `http://127.0.0.1:5184/play/world-phaser?debug=world&testUnlock=walk`에서 Canvas 1개와 이미지 로딩 확인
- 1440×900 및 1024×768에서 잠긴 마법 샘의 보행면·피키 노출 확인
- 해금 중·해금 후 마법 샘 캡처 확인
- 개발 테스트 이동 중 네트워크 요청은 페이지/모듈/이미지 GET만 발생했으며 DB·해금 쓰기 요청은 확인되지 않음

## 남은 문제

잠금 구름 PNG 원본이 불투명한 전체 이미지라, 현재는 보행면을 보호하기 위해 상단·중단 표시 영역으로 제한했다. 구름 하단을 경로에 맞춰 자연스럽게 휘게 하는 정밀 알파 마스크는 Phaser WebGL 마스크 호환성 검토가 추가로 필요하다. 새싹 언덕 돌길과 일반 지형의 원본 연결 품질 문제는 이번 변경에서 수정하지 않았다.
