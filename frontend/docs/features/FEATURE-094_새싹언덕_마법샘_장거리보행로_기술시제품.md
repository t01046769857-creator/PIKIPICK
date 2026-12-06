# FEATURE-094 — 새싹 언덕 → 마법 샘 장거리 보행로 기술 시제품

## 목적

약 13,000×1,200px 장월드를 바로 운영 화면에 적용하지 않고, `새싹 언덕 → 마법 샘` 사이에서 **실제 길 중심선과 단일 연속 풍경**을 함께 사용해 장거리 보행이 가능한지 검증한다.

## 선정 방식

### A안: 단일 연속 풍경 확장 — 선택

FEATURE-092의 `sprout-spring-continuous-v1.png`는 독립 테마 패널의 직접 접합물이 아니라 이미 한 캔버스에서 생성된 연속 원화다. 이 시제품은 그 원화를 비파괴 복사하여 사용한다.

- 하늘·산·숲·잔디·흙길 사이에 런타임 패널 접합선이 없음
- 기존 승인 테마 원본을 수정하거나 덮어쓰지 않음
- 언덕 하산 후 마법 샘 진입까지의 월드 X 거리: **약 1,342.5px**
- 실제 Catmull-Rom 보행 경로 전체 길이: **약 4,520.2px**
- 개발 속도 2,000px/s는 변경하지 않음

### B안: Phaser 레이어 기반 재조합 — 이번 시제품에서는 미선정

Phaser 자체는 하늘·원경·전경·보행로를 분리하여 13,000px 월드를 만들 수 있다. 그러나 현재 승인 자산은 대부분 완성 합성 그림이며, 동일 조명·원근·식생이 보장된 재사용 가능한 타일 세트가 아니다. 그 방식으로 장거리를 만들면 과거와 같은 수직 경계·알파 중첩·그림체 불일치가 재발할 가능성이 높다.

따라서 B안은 다음 자산이 준비된 경우에만 후속 후보가 된다.

- 공통 하늘/원경/중경/전경 타일 세트
- 보행로만 별도로 배치 가능한 지형 베이스
- 테마별 식생·돌·물·난간의 투명 전경 레이어
- 공통 조명·색보정 기준

## 개발 전용 접근 주소

```text
/play/world-phaser?testUnlock=walk&prototypeLongWalk=1
```

- `import.meta.env.DEV`와 `testUnlock=walk`가 모두 있을 때만 활성화된다.
- 기존 운영 월드, `previewUnified=1`, `previewPanorama=1`, 독립 장면 모드를 대체하지 않는다.
- 기존 피키 애니메이션·발 앵커·카메라·잠금 구름·개발 자동 해금 처리를 재사용한다.
- 테스트 상태는 서버·운영 DB·사용자 기록에 저장하지 않는다.

## 월드·경로 좌표

| 항목 | 값 |
| --- | ---: |
| 원화 해상도 | 2172×724px |
| Phaser 시제품 월드 | 3600×1200px |
| 비율 변환 | 1.65745856배, 균일 확대 |
| 새싹 언덕 구간 | X=0~2450 |
| 마법 샘 구간 | X=2450~3600 |
| 언덕 하산 후 샘 진입 전 거리 | 약 1342.5px |
| 전체 경로 노드 | 39개 |
| 전체 Catmull-Rom 경로 길이 | 약 4520.2px |
| 평지 경로 폭 | 198~252px |
| 언덕·진입부 경로 폭 | 112~222px |

경로는 왼쪽 숲길에서 시작하여 언덕 돌계단을 정상까지 올라간 뒤 같은 돌계단으로 하산한다. 이후 실제 그림의 아래쪽 흙길을 따라 꽃숲을 지나 마법 샘 우측 입구까지 진행한다. 물·바위·나무 위에는 경로를 두지 않았다.

## 생성 파일

| 구분 | 경로 |
| --- | --- |
| 개발 런타임 원화 | `frontend/src/assets/secret-land/phaser-world-v1/long-walk-prototype-v1/sprout-spring-long-walk-prototype-v1.png` |
| 원화 보관·정적 검수 | `frontend/artifacts/secret-land/feature-094-long-walk-prototype/` |
| 월드·경로 설정 | `frontend/src/components/secretLandLongWalkPrototype.ts` |
| 경로 단위 테스트 | `frontend/src/components/secretLandLongWalkPrototype.test.ts` |

정적 산출물:

- `sprout-spring-long-walk-prototype-overview.png`
- `sprout-spring-long-walk-prototype-route-review.png`
- `hill-exit-and-forest-road-1x.png`
- `forest-road-to-spring-entry-1x.png`
- `magic-spring-entry-1x.png`

## 검증 결과

| 항목 | 상태 | 근거 |
| --- | --- | --- |
| 연속 단일 풍경 | 통과 | 한 PNG만 렌더링하며 독립 패널 접합 없음 |
| 하산 후 연결 길 1,000px 이상 | 통과 | 1342.5px |
| 보행로 중심선 | 정적 검수 통과 | route-review 이미지와 39개 좌표 |
| 기존 운영 월드 보호 | 코드 구조상 통과 | 개발 쿼리 분기에서만 신규 자산 선택 |
| Vitest | 통과 | 20 files / 109 tests |
| TypeScript/Vite build | 통과 | `npm.cmd run build` |
| PC·태블릿 실제 브라우저 이동 | 미검증 | Windows 브라우저 자동화 호스트를 이용할 수 없어 실제 캡처 불가 |

## 한계와 후속 판단

이 시제품은 장거리 **연결 구간 제작 방식**의 검증이며, 13,000px 전체 세계의 최종 원화는 아니다. 단일 원화가 3:1이므로 1200px 높이에 비율 유지 시 월드 폭은 3600px로 제한된다.

시제품의 시각·실제 이동 검증이 통과하면, 다음 전체 월드 제작은 하나의 고해상도 연속 마스터 원화에서 시작하고 렌더링 때만 타일로 절단하는 방식을 사용해야 한다. 독립 그림 패널 생성 후 접합 또는 기존 seam-fix 방식은 재사용하지 않는다.
