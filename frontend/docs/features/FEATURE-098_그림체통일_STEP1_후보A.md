# FEATURE-098 그림체 통일 — STEP 1 후보 A

## 범위

마법 샘 → 무지개 다리 구간의 후보 A만 제작했다. FEATURE-095 승인 원화와 기존 후보 A는 변경하지 않았으며, B·C와 Phaser 런타임에도 적용하지 않았다.

## 참조와 결과물

- 스타일 기준: `frontend/src/assets/secret-land/phaser-world-v1/long-walk-prototype-v1/sprout-spring-long-walk-prototype-v1.png`
- 배치·지형 참고: `frontend/artifacts/secret-land/feature-097-long-world-candidates/segment-a-spring-to-bridge-corrected-v1.png`
- 신규 후보: `frontend/artifacts/secret-land/feature-098-style-corrected/segment-a-spring-to-bridge-style-v1.png`
- 실제 게임 스타일 재검토 후보: `frontend/artifacts/secret-land/feature-098-style-corrected/segment-a-spring-to-bridge-game-style-v2.png`
- 신규 후보 해상도: `1899×828`

## 제작 원칙

- FEATURE-095의 둥글고 단순한 유아용 동화풍, 밝은 낮 색감, 부드러운 명암을 최우선으로 적용했다.
- 기존 후보 A의 기능적 순서인 샘 → 건조한 보행로 → 단일 무지개 다리 → 출구를 유지했다.
- 무지개 다리는 하나만 두고, 보석·첨탑·복잡한 건축 장식을 줄였다.
- 보행로는 물·바위·꽃밭을 통과하지 않도록 넓고 연속된 흙길로 표현했다.

## 정적 검수 결과

- 기존 후보 A보다 장식 밀도와 건축 복잡도가 낮아졌다.
- FEATURE-095와 같은 밝고 친근한 색감 및 둥근 식생 형태에 가까워졌다.
- 샘, 보행로, 다리의 순서는 유지되었다.
- 다리 중복은 신규 후보 내부에서 확인되지 않았다.

## 미검증 및 보류

- 기존 FEATURE-095 구간과의 실제 월드 접합선은 아직 검증하지 않았다.
- 새 후보의 보행 중심선 좌표와 실제 Phaser 발 접점은 아직 산출하지 않았다.
- 1440×900·1024×768 브라우저 검증은 수행하지 않았다.
- 따라서 B·C 제작, 개발용 미리보기 적용, 운영 월드 적용은 보류한다.

## 실제 게임 스타일 기준 재검토

사용자 요청에 따라 단순 카툰 후보는 최종 기준에서 제외했다. 이후 재검토 후보는 FEATURE-095 승인 원화, 기존 승인 다리 원본 `world-terrain-compact-rainbow-bridge-v3-2400x800.png`, 기존 마법 샘 원본을 직접 참조해 제작했다.

- 풍성한 벚꽃나무·숲·꽃·바위·먼 산의 입체감을 복원했다.
- 고채도 색감과 자연스러운 햇빛·그림자를 유지했다.
- 기존 승인 다리의 일체형 무지개, 금색 구슬, 작은 무지개 문양, 돌 데크와 강물을 기준으로 삼았다.
- 별도 무지개 아치나 새로운 다리 디자인은 추가하지 않았다.

이 후보는 정적 아트 방향 검토용이다. 실제 길 중심선, 원본과의 접합, Phaser 렌더링은 아직 미검증이므로 런타임에 적용하지 않는다.

