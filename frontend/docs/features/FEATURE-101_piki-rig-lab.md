# 피키 V3 리그 독립 실험실

개발 경로 `/dev/piki-rig-lab`에서 ZIP의 12개 레이어와 공통 1536px 좌표를 사용한다. 기존 운영 월드와 DB, 배지는 변경하지 않는다. 이미지 Origin은 각 절대 Pivot으로 설정하고 부모-자식 계산 결과를 전역 Draw Order에 따라 표시한다.

독립 장면의 `RAINBOW_BRIDGE_PATH`를 지면 중심선으로 사용하며 평탄에 가까운 정상, 오르막, 내리막, 다리 전체를 선택한다. 검수 속도는 `50/100/200/2000px/s`로 선택할 수 있고 기본값은 `200px/s`다. 일시정지 중 `한 프레임`으로 1/60초 시뮬레이션만 진행할 수 있어 양쪽 발 교차와 접지 상태를 느리게 확인한다. 기존 일반 Phaser 월드는 14554×1200이고 이 실험의 다리 경로는 독립 장면의 2400×800 이미지 좌표다. FEATURE-095 경로는 회귀 테스트 대상이며 이 실험실에 접속되지 않았다.

ZIP의 250 아트보드 px 보폭과 기존 표시 폭 116px을 적용하면 약 18.88 월드 px/주기이며, 200px/s에서 약 10.6주기/s, 2000px/s에서 약 105.9주기/s다. 고속에서는 일반적인 프레임 속도에서 지지·스윙을 모두 관찰할 수 없으므로 실제 접지 검증이라고 주장하지 않는다.

각 지지 구간은 이동 거리를 기준으로 월드 X 접점을 고정하고, 스윙 구간은 다음 접점으로 이동한다. 두 관절의 길이 제한과 경로 기울기를 이용해 무릎, 발목, 부츠 각도를 계산한다. 목표가 도달 범위 밖일 때 클램프하고 발목 오차를 표시한다. 고관절 높이 자동 보정, 전체 신발 윤곽 충돌, 급격한 방향 전환의 발 고정 연속성은 구현·검증되지 않았다. 오차 표시는 현재 프레임 기준이며 최댓값 누적 통계가 아니다. 정지 시 정지 합성 자세로 돌아간다.

프롬프트가 요구한 실제 시각·기기 검증은 브라우저 접근 호스트 오류로 수행하지 못했다. 머리·신발 이음새, 실제 이미지 위 발의 접촉, 역방향 및 2000px/s의 시각 품질은 미검증이다. 독립 화면은 실제 운영 통합 승인이 아니다. 전체 Vitest 26파일 125개와 TypeScript/Vite 빌드는 통과했다.

## Full-theme review prototype (developer only)

- URL: `/play/world-phaser?testUnlock=walk&prototypeRig=1` (latest full-world art; `prototypeLongWalk=6` may also be supplied explicitly)
- Existing world artwork and route remain unchanged. The query flag loads the
  12 V3 layers from `rig-walk-v3-lab` into the existing Phaser scene.
- Controls expose 50/100/200/2000px/s, pause, one-frame step, reset, theme
  jumps, and route/foot/IK diagnostics. The default review speed is 200px/s.
- `testUnlock=walk` is in-memory only. The operating `/play/world` route,
  reward tables, and database are not replaced by this prototype.
