# 비밀나라 Phaser 새싹 언덕 배경 미리보기

## 목적

기존 React 비밀나라 화면을 보존하면서 Phaser를 활용한 새싹 언덕 배경 검수 화면을 별도 경로에 추가했다.

## 접속 경로

- `http://localhost:5173/play/world-phaser`
- 기존 `http://localhost:5173/play/world`는 변경하지 않았다.

## 사용 에셋

- `src/assets/secret-land/secret-land-world-base-v3.png`: 하늘·먼 산·숲·언덕·강·기본 길이 포함된 고품질 불투명 베이스
- `src/assets/secret-land/world-environment-v1/sprout-path-foreground-cluster-v1.png`: 투명 전경 식생·바위·길 클러스터
- `src/assets/secret-land/place-sprout-hill-v2.png`: 투명 새싹 언덕 랜드마크

기존 랜드마크와 환경 PNG를 수정하거나 재생성하지 않았다.

## 구현 방식

`SecretLandPhaserScene.tsx`가 React 마운트 시 Phaser 게임을 생성하고 언마운트 시 `destroy(true)`로 정리한다. StrictMode에서도 호스트별 게임 참조를 확인하여 중복 인스턴스를 만들지 않는다.

Phaser depth는 베이스 0, 전경 20, 새싹 언덕 랜드마크 30으로 분리했다. 월드 좌표와 화면 좌표를 별도 계산하고, `Phaser.Scale.RESIZE`와 cover 배율로 화면 비율에 대응한다. 이동·카메라·해금·저장 기능은 이번 화면에 이식하지 않았다.

## 검증

- TypeScript/Vite build 통과
- Vitest: 13개 파일, 71개 테스트 통과
- 브라우저 `localhost:5173/play/world-phaser` 확인
- 1440×900, 1024×768, 390×844에서 Canvas 1개 생성
- 세 해상도에서 새싹 언덕 HUD와 배경 표시 확인
- 브라우저 런타임 오류 없음

## 미완성 범위

이번 단계는 새싹 언덕 배경 구도 검수용이다. 피키 이동, 27개 경로, 다른 탐험지, 랜드마크 상호작용, 기존 React 월드와의 진행 데이터 연동은 아직 이 화면에 연결하지 않았다.
