# FEATURE-067 — Phaser 비밀나라 월드 시각 연속성

## 목적

14,554×1,200 Phaser 월드에서 투명 환경 PNG 뒤로 하늘색 기본 배경이 드러나던 문제와 연결 PNG의 직선 절단선을 보정했다. 5개 테마 순서, 월드 좌표, 경로점 27개, 이동 속도 100px/s, 카메라는 유지했다. 기존 React 비밀나라와 원본 이미지 파일은 수정하지 않았다.

## 변경 파일과 구현

- `frontend/src/components/SecretLandPhaserScene.tsx`
  - 9개의 불투명 원경 패널을 `depth: 0` 배경으로 로드했다.
  - 연결 전경 PNG 4장의 월드 Y 배치를 보행로가 기존 경로에 가까워지도록 조정했다. 흙길·물길·장식 이미지의 표시 크기와 경로 데이터는 바꾸지 않았다.
- `frontend/src/assets/secret-land/phaser-world-v1/world-backdrop-01-sprout-v1.png` … `world-backdrop-09-starlight-v1.png`
  - 각 원본은 1536×1024 불투명 PNG다. 테마 풍경과 사이 풍경을 9장으로 나눴다.
- `frontend/src/assets/secret-land/phaser-world-v1/continuity-v1/`
  - 런타임 배경 9장: 1920×1280 WebP. 원본 종횡비를 유지하고 1.25배 크기로 배치했다.
  - 투명 전경 파생본 9장: 테마 군집 5장과 연결 지형 4장. 원본 PNG는 유지했다. 좌우 접합부는 기존 겹침 폭으로 알파 페이드하고, 연결 지형 파생본에는 위 52px·아래 118px의 월드 기준 페이드를 추가해 사각형 절단선이 배경에 섞이도록 했다.
  - `continuity-asset-processing-report.json`: 원본 크기, 표시 좌표, 겹침과 페이드 기록.
- `frontend/artifacts/secret-land/world-continuity-review-v1/`
  - 축소 월드 미리보기, 레이어·알파 분석, 화면별 캡처, 27개 경로점 정지 캡처 시트를 저장했다.

## 배치와 접합

배경 패널은 월드 높이 전체를 덮고, 이웃 패널 사이에 341px 겹침을 둔다. 월드 경계는 x=0…14,554, y=0…1,200이며 패널의 실제 덮는 Y 범위는 −40…1,240이다. 수평·수직으로 빈 픽셀 열이나 행이 남지 않도록 구성했다.

| 패널 | 월드 x | 설명 |
|---|---:|---|
| 01 | 0 | 새싹 언덕 |
| 02 | 1,579 | 새싹 언덕–마법 샘 |
| 03 | 3,158 | 마법 샘 |
| 04 | 4,738 | 마법 샘–무지개 다리 |
| 05 | 6,317 | 무지개 다리–구름 정원 |
| 06 | 7,896 | 구름 정원 |
| 07 | 9,476 | 구름 정원–별빛 문 |
| 08 | 11,055 | 황혼 전환 |
| 09 | 12,634 | 별빛 문 |

| 전경 연결 지형 | 기존 y | 적용 y | 이동 |
|---|---:|---:|---:|
| 새싹 언덕–마법 샘 | 380 | 300 | −80px |
| 마법 샘–무지개 다리 | 380 | 300 | −80px |
| 무지개 다리–구름 정원 | 300 | 230 | −70px |
| 구름 정원–별빛 문 | 280 | 190 | −90px |

연결 이미지의 갈색 길 색상 픽셀을 경로점 주변에서 측정한 값은 보조 지표로만 사용했다. Y 보정 후 대표 경로점의 갈색 표면 중심 차이는 x=2,630에서 +82→+2px, x=5,750에서 +90→+24px, x=9,390에서 +90→+20px, x=11,990에서 +100→+14px로 줄었다. 색상 기반 측정은 돌길·초록 지면을 판별하지 못하므로 실제 접촉 판정은 브라우저 캡처로 확인했다.

## 실제 브라우저 확인

기준 URL: `http://127.0.0.1:5178/play/world-phaser`

- 1440×900, 1024×768, 390×844에서 네 연결 구간을 정지 캡처로 확인했다.
- 새싹 언덕, 마법 샘, 무지개 다리, 구름 정원, 별빛 문은 1440×900에서 확인했다.
- 기존 27개 경로점 각각의 정지 화면을 1440×900으로 캡처해 한 시트로 검토했다. 자동 이동은 실행하지 않았다.
- 캡처 동안 Canvas는 하나였고, 페이지 너비 초과와 브라우저 콘솔 오류는 없었다.
- 하늘색 빈 영역과 연결 PNG의 뚜렷한 수평 사각 절단선은 검토한 화면에서 보이지 않았다. 테마 간 조명·색감 변화는 장면 전환으로 남아 있으나 겹침 구간에서 급격한 직선 경계로 나타나지 않았다.
- 정지 캡처에서 발은 흙길, 돌길 또는 초지에 놓였다. 특히 x=10,430 부근은 흙길이 아니라 구름 정원 입구의 풀밭 가장자리다. 발밑은 지면으로 보이지만, 그 지점의 전용 흙길은 명확하지 않다.

## 검증과 제한

- `npm.cmd run build`: 통과 (`tsc -b` 및 Vite build). 번들 500KB 초과 경고가 남아 있다.
- Vitest는 실행하지 않았다.
- 전체 자동 이동, 프레임별 발 접지, 해금·저장·재입장은 이번 시각 검수에서 재시험하지 않았다. 이동 로직은 변경하지 않았다.
- 27개 경로점의 정적 캡처는 보행 중 모든 프레임의 접지를 보장하지 않는다. 구름 정원 진입부 x≈10,430의 흙길 표현과 실제 이동 시 접지는 후속 확인이 필요하다.

## 검수 자료

- 전체 월드: `frontend/artifacts/secret-land/world-continuity-review-v1/full-world-overview-4366x360-labeled.png`
- 27개 지점: `frontend/artifacts/secret-land/world-continuity-review-v1/route-foot-contact-sheet-27nodes-1440x900.png`
- 실제 브라우저 연결부 캡처: `browser-sprout-spring-1440x900.png`, `browser-spring-bridge-1440x900.png`, `browser-bridge-cloud-1024x768.png`, `browser-cloud-starlight-390x844.png`
- 전체 레이어·알파 분석: `frontend/artifacts/secret-land/world-continuity-review-v1/world-layer-alpha-overlap-report.json`
- 처리 좌표·알파 페이드: `frontend/src/assets/secret-land/phaser-world-v1/continuity-v1/continuity-asset-processing-report.json`

