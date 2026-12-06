# FEATURE-093 — 비밀나라 전체 연속 파노라마 개발 미리보기

## 목적

FEATURE-092에서 검수된 `새싹 언덕 → 마법 샘`의 연속 풍경을 출발점으로 삼아, 무지개 다리·구름 정원·별빛 궁전까지를 **한 장의 연속 원화**로 제작하고 Phaser 개발 미리보기에만 연결했다.

기존의 독립 PNG 직접 접합, seam-fix, 반투명 경계 보정, Occlusion 실험은 이 미리보기의 렌더링 경로에서 사용하지 않는다.

## 생성 에셋과 보존 범위

| 구분 | 경로 | 처리 |
| --- | --- | --- |
| 생성 원화 | `frontend/artifacts/secret-land/feature-093-continuous-panorama/secret-land-continuous-preview-v1.png` | FEATURE-093 정적 검수 원본 |
| 개발 런타임 복사본 | `frontend/src/assets/secret-land/phaser-world-v1/panorama-preview-v1/secret-land-continuous-preview-v1.png` | `previewPanorama=1`에서만 로드 |
| 기존 승인 원본 | FEATURE-083/084의 새싹 언덕·마법 샘·다리·정원·궁전 파일 | 삭제·덮어쓰기·좌표 변경 없음 |
| 기존 월드 | `/play/world-phaser`, `previewUnified=1`, `/play/world-phaser-scenes` | 변경하지 않음 |

생성에는 내장 이미지 생성 도구를 사용했다. 도구는 정확한 픽셀 잠금이나 마스크 기반 부분 보존을 제공하지 않으므로, 승인된 원본의 픽셀 동일성을 주장하지 않는다. 대신 하나의 단일 캔버스에서 연속된 풍경을 생성했다.

## 캔버스 및 테마 구간

원화는 `2172 × 724`이며, 원본 종횡비 3:1을 왜곡하지 않고 Phaser `3600 × 1200` 월드로 균일 확대한다.

| 테마 | 월드 X 범위 | 실제 설계 |
| --- | ---: | --- |
| 새싹 언덕 | 0–1060 | 왼쪽 숲길, 언덕 돌계단 등반·하산, 하단 흙길 |
| 마법 샘 | 1060–1850 | 꽃숲, 폭포·샘을 피해 지나는 흙길 |
| 무지개 다리 | 1850–2500 | 좌측 진입, 오르막, 정상, 내리막, 우측 출구 |
| 구름 정원 | 2500–3140 | 구름·꽃 정원과 성문 앞 길 |
| 별빛 궁전 | 3140–3600 | 황혼·별빛 전환과 포털 앞 도착지 |

`secretLandPanoramaPreview.ts`의 경로는 생성 원화의 실제 흙길 중심을 기준으로 작성했다. 새싹 언덕의 돌계단은 정상까지 갔다가 같은 계단으로 내려온 뒤 오른쪽 길로 합류한다. 마법 샘의 물 위, 다리 난간/기둥, 강물에는 경로를 두지 않았다.

## Phaser 미리보기

개발 서버에서만 다음 URL이 활성화된다.

```text
/play/world-phaser?testUnlock=walk&previewPanorama=1
```

- `testUnlock=walk`은 기존 개발용 2000px/s와 접근 기반 임시 해금을 재사용한다. 실제 보상·DB·브라우저 저장 상태를 변경하지 않는다.
- `previewPanorama=1`은 기존 `previewUnified=1`과 상호 배타적이다.
- 잠금 구름, 자연환경 구름, 햇살/입자, 키보드·클릭 이동, 카메라, 기존 서버 해금 경로는 재사용한다.
- 무지개 다리에서는 단일 원화의 하부 전경 아치/난간 부분만 별도 런타임 캔버스로 복제해 피키보다 앞에 그린다. 원화나 기존 다리 원본은 수정하지 않는다.

## 검수 산출물

`frontend/artifacts/secret-land/feature-093-continuous-panorama/`에 다음을 생성했다.

- `secret-land-continuous-preview-v1-overview.png`: 전체 원화
- `secret-land-continuous-preview-v1-route-review.png`: 실제 경로 중심선·노드 검수
- `theme-01-entry-sprout-crop.png` … `theme-05-starlight-palace-crop.png`: 테마별 확대
- `transition-*.png`: 마법 샘→다리, 다리→정원, 정원→궁전 전환 구간 확대
- `feature-092-to-feature-093-comparison.png`: FEATURE-092와 FEATURE-093의 세로 비교

## 정적 검수 결과와 한계

- 단일 생성 캔버스이므로 구간 사이의 독립 패널 수직 접합선은 없다.
- 길은 새싹 언덕·마법 샘·다리·구름 정원·포털까지 하나의 연속 경로로 검수했다.
- 현재 원화의 네이티브 해상도는 2172×724다. 균일 비율로 3600×1200에 표시하는 개발 검수용 자산이며, 사용자가 FEATURE-091에서 요청한 12,000–14,000px급 고해상도 최종 운영 아트는 아니다. 따라서 이 미리보기는 운영 월드를 대체하지 않는다.
- 실제 브라우저의 1440×900·1024×768·태블릿 이동, 잠금 구름, 다리 전경 가림은 코드·빌드 이후 별도로 확인해야 한다.

## 영향 범위

- 변경 파일: `SecretLandPhaserScene.tsx`, `secretLandPanoramaPreview.ts`, 해당 테스트, 개발 전용 이미지와 이 문서.
- 공통 게임·학습 놀이·보상 API·운영 DB·일반 연속 월드에는 변경이 없다.
