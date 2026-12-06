# FEATURE-102 — GSAP 첫 인트로 개발용 프로토타입

## 목적

운영 인트로를 교체하지 않고, 기존 DOM 구조와 승인된 2D 피키 에셋을 GSAP 타임라인으로 연결해 등장·접근·손 내밀기 흐름을 검수한다.

## 실행 경로

개발 서버에서 `/dev/piki-intro-gsap`에 접속한다.

## 구현

- 타임라인 단계: `PEEK → REVEAL → ENTER → FRONT_WALK → REACH → HOLD`
- 기존 `PikiIntroScene.tsx`는 변경하지 않음
- `play-start-body`와 손 파츠를 공통 1323×1189 아트보드에 배치
- Alpha Bounds 기준 정렬값을 CSS에 고정해 포즈 전환 시 크기·발 기준선 점프를 줄임
- GSAP 재생/일시정지, 다시 재생, 0.5배속/정상 속도, 단계 점프, 기준선·Anchor 디버그 제공
- 기존 `PikiSpeechBubble`, `StoryNavigation`, `BrandLogo`를 재사용
- 손잡기 영역은 `REACH/HOLD`에서만 활성화하며 클릭 후 짧은 반응 애니메이션 뒤 `/play/games`로 이동
- 손잡이 주변의 별빛은 새 이미지 없이 개발 프리뷰 전용 CSS 효과로 표시
- `prefers-reduced-motion`에서는 HOLD 상태로 정지

## 오류 수정

- PEEK/REVEAL의 오른쪽 잘림선을 무대 오른쪽 화면 경계에 맞추고, 인트로 전용 stage에서만 넘치는 이미지를 잘라 벽 뒤 빼꼼처럼 보이게 했다.
- 승인된 정면 걷기 프레임이 없으므로 FRONT_WALK의 반복 상하 바운스를 제거하고, 발 기준선과 그림자를 유지하는 짧은 수평 접근만 사용한다.
- REACH/HOLD에서는 운영 인트로와 같은 `play-start-body + play-start-hand` 조합만 사용한다. 별도 `right-hand-reach` PNG의 반투명 겹침을 제거하고, 시작 손을 HOLD 내내 보이도록 유지한다.
- 손잡기 버튼은 동일한 큰 손 좌표에 둔 채 비활성 상태를 제어한다.
- GSAP 프로토타입은 `.intro-v2` 공통 말풍선 색상 규칙 밖에서 실행되므로 SVG 기본 검정색이 노출될 수 있었다. 프리뷰 범위에 승인된 분홍색 SVG fill, 갈색 선, 텍스트 배치를 명시했다.
- HOLD 반복 호흡을 메인 타임라인과 분리해 재생/일시정지 및 단계 점프에서 독립 정리한다.

## 참조 에셋 Alpha Bounds

측정한 원본 픽셀 기준 영역은 다음과 같다.

| 에셋 | 원본 크기 | Alpha Bounds |
| --- | ---: | --- |
| `piki-intro-peek-right.png` | 1254×1254 | (130,71)–(1254,1254) |
| `piki-surprised.png` | 1312×1199 | (81,55)–(1282,1159) |
| `piki-intro-play-start-body.png` | 1323×1189 | (0,46)–(1220,1165) |
| `piki-intro-play-start-hand.png` | 1323×1189 | (39,337)–(952,951) |
| `piki-intro-right-hand-reach.png` | 1322×1190 | (380,228)–(1205,1132) |

## 운영 보호

기존 인트로, Phaser 비밀나라, 배지/DB, 새 에셋, 라이브러리, Git 기록은 변경하지 않는다. 운영 적용은 개발 화면의 사용자 확인 이후 별도 작업으로 진행한다.

## 검증

- 수정 후 전체 Vitest: 26개 파일 / 128개 테스트 통과
- 수정 후 TypeScript/Vite build 통과 (1050 modules, 기존 대형 청크 경고)
- HTTP 개발 서버의 `/dev/piki-intro-gsap` 응답: 200 확인
- 수정 후 실제 브라우저에서 각 단계 정지 화면, 손 클릭, PC/태블릿 렌더링은 아직 시각 검수되지 않음
