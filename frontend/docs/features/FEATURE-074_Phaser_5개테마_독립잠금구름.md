# FEATURE-074 — Phaser 5개 테마 독립 잠금 구름

## 목적

비밀나라의 잠금 구름을 전체 화면 오버레이가 아닌 각 테마의 월드 영역에 고정하고, 새싹 언덕을 포함한 5개 테마에 동일한 최초 발견 연출을 적용한다.

## 변경 파일

- `frontend/src/components/SecretLandPhaserScene.tsx`
- `frontend/src/assets/secret-land/phaser-world-v1/unlock-clouds-v1/`의 기존 PNG 참조

## 구현 방식

- `themeZones`의 `startX`, `endX`를 기준으로 테마별 `LockCloudLayer`를 하나씩 생성한다.
- 잠금 구름은 `cloud_locked_full.png`로 닫힌 상태를 표시하고, 해금 중에는 `cloud_opening_preview.png`와 좌·우 PNG를 함께 사용한다.
- 각 레이어에는 해당 테마 폭과 월드 높이로 만든 GeometryMask를 적용해 인접 테마를 덮지 않도록 한다.
- 레이어 위치는 카메라 이동에 따라 `worldToScreen()`으로 갱신하며 화면 전체에 고정하지 않는다.
- 해금 애니메이션은 1900ms 동안 중앙 틈, 좌우 이동, 투명도 감소를 함께 적용한다.
- `sprout`은 배지 요구 없이 기본 입장 가능하지만 첫 진입 시 같은 시각적 구름 연출을 사용한다. 서버에서 `discovered_at`이 있으면 재접속 시 즉시 완료 상태로 표시한다.
- 자연환경 구름은 잠금 구름과 별도 Graphics 레이어로 유지한다.
- `isThemeUnlocked()`는 해금 중인 테마의 이동을 잠시 막고, 애니메이션 완료 후에만 보행을 허용한다.
- `markThemeDiscovered()` 응답은 `pikipick:rewards-updated`로 다시 반영해 서버 상태와 Phaser 상태를 맞춘다.

## 보호한 기능

- 5개 테마의 월드 좌표, 경로 노드, 이동 속도, 피키 접지, 카메라 및 기존 React 화면은 변경하지 않았다.
- 운영 DB, 마이그레이션, 시드, GitHub에는 쓰지 않았다.

## 검증

- 개발 서버 `http://127.0.0.1:5180/play/world-phaser`에서 실제 캔버스 렌더링 확인
- 새싹 언덕과 각 잠금 테마 중심 화면 캡처 확인
- 테마 경계(`debugX=2500`)에서 좌우 인접 구름이 각각의 영역에서 렌더링되는 상태 확인
- 테스트 및 빌드는 변경 후 재실행 예정이며, 브라우저 캡처 파일은 `frontend/artifacts/secret-land/`에 보관한다.

## 남은 확인

- 서버가 반환하는 실제 신규 아동의 `discovered_at` 없음 상태에서 새싹 언덕 최초 연출을 별도 테스트 계정으로 확인해야 한다.
- 네트워크가 연결된 운영/스테이징 계정의 잠금·해금 순서 검증은 운영 DB를 변경하지 않는 격리 환경에서 추가 확인한다.
