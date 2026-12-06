# FEATURE-086 새싹 언덕 왼쪽 진입로 접합 보정

## 요청 범위

기존 왼쪽 진입로 `x=-1800~0`과 승인된 새싹 언덕 `x=0` 사이의 수직 접합선만 보정했다. A 연결부, B·C·D 연결부, 일반 연속 월드, 오른쪽 출구는 변경하지 않았다.

## 변경 내용

- 기존 `sprout-left-approach-v1.png`는 보존했다.
- 새 후보 `sprout-left-approach-seamfix-v1.png`를 별도 저장하고, 오른쪽 약 25% 영역의 큰 수목·꽃 군락을 열린 원경·낮은 초지로 재구성했다.
- 왼쪽 75%의 숲·꽃·바위·흙길은 유지하고, 길의 위치와 월드 폭은 바꾸지 않았다.
- 통합 미리보기 패널만 새 후보를 로드하도록 변경했다.
- 승인된 `sprout-integrated-user-v1.png`는 수정하거나 덮어쓰지 않았다.

## 검증 자료

- Before/After: `frontend/artifacts/secret-land/feature-086-sprout-left-seamfix/sprout-left-seamfix-before-after.png`
- 패널 월드 범위: `x=-1800~0`
- 새싹 언덕 기준점: `x=0` 유지
- 실제 브라우저 1440×900·1024×768 검증은 브라우저 자동화 호스트 오류로 미완료이며, 정적 비교·HTTP 에셋 로딩·코드 검증과 구분한다.
