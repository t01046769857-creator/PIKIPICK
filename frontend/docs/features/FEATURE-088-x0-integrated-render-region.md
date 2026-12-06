# FEATURE-088 x=0 통합 렌더링 영역 실험

## 목적

왼쪽 진입로와 승인된 새싹 언덕의 불투명 PNG를 x=0에서 직접 맞붙이지 않고, 넓은 하나의 통합 렌더링 패널로 대체하는 개발 전용 구조를 추가했다.

## 접근 주소

```text
/play/world-phaser?testUnlock=walk&previewUnified=1&integratedX0=1
```

`verifyA=1`은 별도 A 연결부를 통과할 때만 추가한다. `integratedX0=1`은 `import.meta.env.DEV`의 통합 검수 모드에서만 활성화된다.

## 구현

- 신규 후보: `sprout-x0-integrated-junction-v1.png` (`1536×1024`, 불투명 RGB)
- 표시 영역: 월드 `x=-900..900`, `y=0..1200`, depth `5`
- 기존 왼쪽 진입로·승인 새싹 PNG는 파일과 월드 좌표를 유지한다.
- 통합 패널이 x=0 양쪽 총 `1800px` 구간을 완전히 소유하므로, 실험 모드에서는 두 원본이 x=0에서 직접 맞닿지 않는다.
- 피키의 경로, 발 앵커, 속도, 카메라, 오른쪽 출구는 변경하지 않는다.
- 기존 `previewUnified=1`과 일반 `/play/world-phaser`에서는 통합 패널을 만들지 않는다.

## 검증 상태

- PNG 네이티브 크기 `1536×1024` 및 코드 배치 확인 완료
- 정적 비교 자료: `frontend/artifacts/secret-land/feature-088-x0-integrated/x0-integrated-before-after.png`
- 정적 비교에서 통합 패널의 새 양끝 경계가 완전히 사라졌다고 판정할 수 없으므로 시각적 승인 전 상태다.
- 실제 브라우저 1440×900·1024×768 검증은 별도로 수행해야 한다.
- 실제 브라우저에서 통합 패널의 양끝(`x=-900`, `x=900`)에 새 경계가 생기지 않는지 확인하기 전에는 시각적 완료로 판정하지 않는다.

