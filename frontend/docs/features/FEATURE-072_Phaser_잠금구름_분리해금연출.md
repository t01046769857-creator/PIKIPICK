# FEATURE-072 — Phaser 잠금 구름 PNG 분리 해금 연출

## 목적

잠긴 지역을 단색 또는 절차형 원형 구름으로 덮지 않고, 제공받은 동화풍 투명 PNG로 가린다. 새 지역이 서버 권한 상태에 따라 해금될 때는 구름이 중앙에서 열리고 좌우로 흩어진 뒤 사라진다.

## 추가한 에셋

`frontend/src/assets/secret-land/phaser-world-v1/unlock-clouds-v1/`

| 파일 | 크기 | alpha | 역할 |
| --- | ---: | --- | --- |
| `cloud_locked_full.png` | 2172×724 | 있음 | 잠긴 지역 전체를 덮는 결합 구름 |
| `cloud_opening_preview.png` | 2172×724 | 있음 | 중앙이 열린 전환 기준 이미지 |
| `cloud_open_left.png` | 1086×724 | 있음 | 분리 후 왼쪽 구름 |
| `cloud_open_right.png` | 1086×724 | 있음 | 분리 후 오른쪽 구름 |

원본 PNG와 기존 지형·경로 에셋은 수정하거나 덮어쓰지 않았다.

## 구현

- `SecretLandPhaserScene.tsx`에서 잠긴 지역별 `LockCloudLayer`를 독립적으로 생성한다.
- 지역 폭과 월드 높이를 모두 덮는 균일 배율을 계산해 PNG의 종횡비를 유지한다. 지역 경계에는 약간의 수평 여유를 두어 구름이 섬처럼 떠 보이지 않게 한다.
- `unlocked`·`discovered_at` 서버 응답만 해금의 권한 기준으로 사용한다. API 응답이 없으면 잠긴 상태를 임의로 열지 않는다.
- 새 해금(`discovered_at` 없음)은 1.9초 `Sine.easeInOut`으로 처리한다.
  1. 결합 구름을 짧게 페이드아웃한다.
  2. 중앙이 열린 전환 PNG를 블렌딩한다.
  3. 원본 기준 좌표를 유지한 좌·우 PNG를 반대 방향으로 이동한다.
  4. 좌·우 구름을 약하게 페이드아웃한 뒤 해당 잠금 레이어만 숨긴다.
- 재접속한 해금 지역(`discovered_at` 있음)은 애니메이션을 다시 재생하지 않고 잠금 레이어를 바로 숨긴다.
- 하늘의 자연환경 구름, 햇살, 반짝임 레이어와 27개 이동 경로·100px/s·발 접지·카메라는 유지했다.

## 변경 파일

- `frontend/src/components/SecretLandPhaserScene.tsx`
- `frontend/src/components/SecretLandPhaserScene.css`
- `frontend/src/assets/secret-land/phaser-world-v1/unlock-clouds-v1/*`

## 브라우저 검증

Chrome DevTools Protocol을 통해 브라우저 메모리에서만 `magic-spring` 해금 응답을 모의했다. 운영 TiDB, 사용자 진행 기록, Git 원격에는 쓰지 않았다.

| 상태 | 캡처 |
| --- | --- |
| 잠금 전 | `frontend/artifacts/secret-land/phaser-unlock-png-before-1440x900.png` |
| 중앙 분리 중 | `frontend/artifacts/secret-land/phaser-unlock-png-mid-1440x900.png` |
| 해금 후 | `frontend/artifacts/secret-land/phaser-unlock-png-after-1440x900.png` |
| 태블릿 전환 중 | `frontend/artifacts/secret-land/phaser-unlock-png-mid-1024x768.png` |
| 모바일 시작 전환 | `frontend/artifacts/secret-land/phaser-unlock-png-mobile-opening-390x844.png` |
| 다른 잠금 지역 유지 | `frontend/artifacts/secret-land/phaser-unlock-png-bridge-still-locked-1440x900.png` |
| 재접속(재생 없음) | `frontend/artifacts/secret-land/phaser-unlock-png-reentry-no-replay-1440x900.png` |

- 1440×900에서 결합 구름 → 중앙 분리 → 해금 후 배경 노출을 확인했다.
- 1024×768에서 좌·우 구름이 화면 밖 방향으로 이동하며 직선 절단면 없이 전환되는 것을 확인했다.
- 390×844에서 HUD, 반환 버튼, 구름 캔버스가 가로 넘침 없이 렌더링되는 것을 확인했다.
- 마법 샘만 해금한 모의 응답 뒤 무지개 다리 잠금 구름이 남는 것을 확인했다.
- 이미 `discovered_at`이 있는 마법 샘은 재접속 모의 응답에서 분리 애니메이션을 재생하지 않고 바로 표시했다.
- 디버그 패널은 `?debug=1`에서만 보이며 기본 접힘 상태로 두어 일반 화면과 월드를 가리지 않는다.

## 테스트

- `npm run test` — 14 files, 81 tests passed
- `npm run build` — TypeScript 및 Vite build passed

## 남은 확인

실제 서버가 새 해금을 반환하는 통합 시점에는 `discovered_at` 값이 없는 최초 해금과 값이 있는 재방문을 한 번씩 점검해야 한다. 이 문서의 브라우저 검증은 DB를 변경하지 않는 모의 응답 기준이다.
