# FEATURE-085 A 연결부 시각 보정 후보

## 목적

새싹 언덕 왼쪽 진입로와 승인된 새싹 언덕 사이 x=0 접합선의 실제 렌더링 원인을 확인하고, 승인된 원본을 수정하지 않은 채 진입로의 오른쪽 전환부 후보만 교체했다.

## 적용 범위

- 대상: `previewUnified=1` 개발 통합 검수 모드의 x=0 진입부 접합
- 유지: 승인된 새싹 언덕 `sprout-integrated-user-v1.png`
- 유지: 승인된 마법 샘 `spring-integrated-v1.png`
- 유지: 왼쪽 진입로, B/C/D 연결부, 일반 `/play/world-phaser`
- 유지: A 연결부의 보행 경로 구조와 검증 전 통과 차단

## 변경 내용

기존 왼쪽 진입로 후보 대신 다음 별도 후보를 사용한다.

`frontend/src/assets/secret-land/phaser-world-v1/continuity-v3/sprout-left-approach-seamfix-v2.png`

- 원본 크기: `1536 × 1024`
- 월드 배치: 기존 `x=-1800..0`, 월드 높이 `1200px` 유지
- 기존 진입로의 왼쪽 80%와 흙길·꽃·바위 구성은 보존하고 오른쪽 전환부만 새싹 언덕의 왼쪽 가장자리와 이어지도록 재구성했다.
- 승인 원본을 알파 감소, 블러, 덮어쓰기 방식으로 변경하지 않았다.

## 원인 확인

- 실제 패널 키: `unified-sprout-left-approach`
- 실제 소스: `sprout-left-approach-seamfix-v2.png`
- 기존 v1과 승인 새싹 PNG 모두 불투명 RGB PNG이며 알파·crop·mask가 없다.
- 진입로 패널은 `x=-1800`, `width=1800`, `height=1200`, `depth=1`로 렌더링되어 오른쪽 끝이 정확히 `x=0`에 닿는다.
- 승인 새싹 패널은 `x=0`, `depth=1`로 바로 시작한다.
- 따라서 캐시가 아니라 서로 다른 불투명 이미지의 마지막 열과 첫 열이 겹침 없이 맞붙으며 발생한 구조적 세로선이었다.
- v2는 파일명이 달라 브라우저 캐시가 기존 v1을 재사용하지 않도록 했다. Vite 응답도 `no-cache`로 확인했다.

런타임 소스와 테스트는 `secretLandUnifiedWorldPreview.ts` 및 해당 Vitest 파일만 변경했다. 보행 노드, 월드 폭, 오른쪽 출구, A/B/C/D 연결부는 변경하지 않고 새 후보를 실제 패널 소스로 참조한다.

## 정적 비교

x=0 양쪽 가장자리만 잘라 비교한 자료:

`frontend/artifacts/secret-land/feature-085-A-seamfix/x0-seam-diagnostic-before-after.png`

기존 v1과 새 v2 모두 왼쪽 진입로 마지막 영역과 승인 새싹 이미지 첫 영역 사이에 시각적 차이가 남아 있다. 따라서 v2는 후보로는 저장했지만, 정적 비교만으로도 접합선 제거를 통과시키지 않았다.

이전 A 연결부 비교 자료는 별도로 보존한다:

`frontend/artifacts/secret-land/feature-085-A-seamfix/A-seamfix-before-after.png`

## 검증 결과

- 이미지 PNG 헤더 확인: `1670 × 941`
- A 패널의 원본 비율 유지 코드 확인
- A 양끝 경로 좌표 및 월드 패널 경계 단위 테스트 대상 유지
- 브라우저 시각 검증: 미완료. 현재 Windows 브라우저 자동화 호스트가 현재 URL을 안정적으로 식별하지 못해, 1440×900 및 1024×768 실제 화면을 확인하지 못했다.

따라서 v2는 실제 통합 검수 화면에 로드되는 후보이지만 시각적 승인본이 아니다. 실제 브라우저에서 x=0 접합부가 자연스럽게 보이고, 정적 비교에서도 세로선이 사라지는 추가 수정이 확인되기 전에는 완료로 판정하지 않는다.

