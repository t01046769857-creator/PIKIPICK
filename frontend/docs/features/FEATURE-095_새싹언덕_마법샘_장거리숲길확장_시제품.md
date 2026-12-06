# FEATURE-095 — 새싹 언덕·마법 샘 장거리 숲길 확장 시제품

## 목적

FEATURE-094의 개발 전용 보행 시제품을 보존한 상태에서, 새싹 언덕 하산 지점부터 마법 샘의 안전한 입구까지 실제 흙길 중심선 거리를 `2,000~2,500px`로 늘린다. 이 문서는 운영 월드 적용 문서가 아니라, 장거리 월드 제작 방식의 개발 검증 기록이다.

## 범위와 보호 조건

- 개발 전용 주소: `/play/world-phaser?testUnlock=walk&prototypeLongWalk=2`
- 기존 FEATURE-094 주소 `prototypeLongWalk=1`, 운영 `/play/world-phaser`, `previewUnified=1`, `previewPanorama=1`, 독립 장면은 보존한다.
- 피키 이동·Catmull-Rom·카메라·테스트 자동 해금 로직을 재사용한다.
- 개발 검증 속도 `2,000px/s`를 변경하지 않는다.
- DB, 배지, 서버 해금 기록, Git 원격은 변경하지 않는다.

## 신규 원화와 기존 원화의 구분

| 구분 | 파일 | 사용 방식 |
| --- | --- | --- |
| 기존 FEATURE-092/094 원화 | `sprout-spring-continuous-v1.png` / `sprout-spring-long-walk-prototype-v1.png` | 보존. `prototypeLongWalk=1` 비교 시제품이 계속 사용한다. |
| 신규 FEATURE-095 원화 | `long-walk-prototype-v2/sprout-spring-long-walk-extended-v1.png` | 생성형 이미지 도구로 만든 **단일 연속 캔버스**. `prototypeLongWalk=2`에서만 사용한다. |

신규 원화는 독립 이미지를 접합하거나 기존 이미지를 확대·복제한 결과가 아니다. 한 캔버스 안에 왼쪽 숲길, 새싹 언덕, 하산 후 긴 숲길, 완만한 풀 언덕, 꽃숲, 마법 샘 입구를 함께 그린 후보이다. 원본 PNG를 덮어쓰지 않았다.

## 이미지·월드 규격

| 항목 | 값 |
| --- | ---: |
| 신규 원화 해상도 | `2172 × 724px` |
| Phaser 개발 월드 표시 크기 | `3600 × 1200px` |
| 균일 배율 | `1.65745856` |
| 경로 노드 | 35개 |
| 새싹 언덕 하산 후 → 마법 샘 입구 중심선 | `2330.0px` |
| 전체 Catmull-Rom 기준 입력 경로 길이 | `3913.7px` |
| 새싹 언덕 구역 | `X=0~3000` |
| 마법 샘 구역 | `X=3000~3600` |

`2330.0px`는 캔버스 폭이 아니라, 하산 뒤 원화 좌표 `(470, 505)`에서 물을 피한 마법 샘 입구 `(1850, 410)`까지 도로 중심을 따라 노드별 선분 길이를 합산한 값이다. 길을 억지로 구불구불하게 늘리지 않았으며, 작은 오르막과 꽃숲 진입으로만 완만하게 변화한다.

## 실제 경로 구성

1. 왼쪽 숲길에서 새싹 언덕 아래로 진입한다.
2. 원화의 돌계단을 따라 정상까지 올라간 뒤 같은 계단으로 내려온다.
3. 하산 지점에서 넓은 흙길을 따라 긴 숲길을 지난다.
4. 작은 풀 언덕 아래의 완만한 길과 꽃숲길을 통과한다.
5. 물·폭포·바위를 가로지르지 않고 마법 샘의 마른 입구에서 멈춘다.

경로 폭은 평지에서 `226~262px`, 돌계단에서 `118~214px`로 설정했다. 피키의 기존 발 접점과 크기 계산은 변경하지 않았다.

## 구현 파일

| 파일 | 변경 |
| --- | --- |
| `src/assets/secret-land/phaser-world-v1/long-walk-prototype-v2/sprout-spring-long-walk-extended-v1.png` | 신규 개발용 단일 연속 원화 |
| `src/components/secretLandLongWalkExtendedPrototype.ts` | 원화 배치, 35개 실측 경로, 구역·거리 데이터 |
| `src/components/secretLandLongWalkExtendedPrototype.test.ts` | 비율·경로 길이·언덕 오르막/내리막 검사 |
| `src/components/SecretLandPhaserScene.tsx` | DEV + `testUnlock=walk` + `prototypeLongWalk=2`에서만 신규 원화·경로 선택 |

## 정적 검수 산출물

`frontend/artifacts/secret-land/feature-095-long-walk-extension/`:

- `sprout-spring-long-walk-extended-v1.png` — 신규 단일 원화
- `sprout-spring-long-walk-extended-overview.png` — 축소 전체 검수
- `sprout-spring-long-walk-extended-source-grid.png` — 원화 좌표 그리드
- `sprout-spring-long-walk-extended-route-review.png` — 실측 경로 중심선
- `hill-exit-and-long-forest-1x.png` — 하산·숲길 확대
- `gentle-rise-and-flower-forest-1x.png` — 완만한 언덕·꽃숲 확대
- `flower-forest-and-spring-entry-1x.png` — 샘 입구 확대
- `feature-094-to-095-comparison.png` — 기존 시제품과 확장본의 동일 크기 비교

정적 검수에서는 단일 원화 내부에 수직 접합선이 없고, 길 중심선이 흙길을 벗어나지 않으며, 물 위로 진입하지 않는 것을 확인했다. 이는 이미지·좌표 검수이며, 실제 브라우저 이동 결과와는 구분한다.

## 선택하지 않은 방식

Phaser 레이어만으로 새 길이를 만들거나 기존 풍경을 반복 배치하는 방식은 사용하지 않았다. 현재 승인 자산은 레이어가 충분히 분리되어 있지 않아, 그 방식은 이전의 수직 경계·반복 장식 문제를 재발시킬 위험이 크다. 이 시제품은 단일 연속 원화 방식을 검증한 것이며, 13,000px 전체 월드에는 같은 누적 생성 품질을 추가로 검증해야 한다.

## 검증 상태

| 항목 | 상태 | 근거 |
| --- | --- | --- |
| 단일 신규 풍경 생성 | 완료 | 신규 v2 PNG, 원화 재사용/확대가 아님 |
| 보행 거리 `2,000~2,500px` | 완료 | `2330.0px` 중심선 계산 및 단위 테스트 |
| 역방향 경로 데이터 | 코드상 지원 | 기존 Catmull-Rom 거리 모델을 재사용 |
| 기존 FEATURE-094 보존 | 완료 | 별도 URL·별도 이미지·별도 설정 |
| PC 1440×900 실제 화면 | 미검증 | 이 문서 작성 시점에 브라우저 UI 자동화가 사용 가능하지 않음 |
| 태블릿 1024×768 실제 화면 | 미검증 | 동일 사유 |
| 실제 피키 이동·카메라·터치 | 미검증 | 브라우저 검증이 필요 |

브라우저 검증 전에는 운영 월드나 기존 통합 미리보기를 이 시제품으로 교체하지 않는다.
