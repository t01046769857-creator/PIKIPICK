# FEATURE-100 — 상상 표현 놀이 공통 기반과 6종 편집기

## 목적

기존 상상 표현 놀이의 과거 작품 기록은 보존한 채, 6종 창작 활동의 실행 화면과 공통 JSON 작품 저장 기반을 구현했다.

## 변경 파일

- `frontend/src/creative/types.ts`
- `frontend/src/creative/history.ts`
- `frontend/src/creative/palette.ts`
- `frontend/src/creative/pointer.ts`
- `frontend/src/creative/serializer.ts`
- `frontend/src/creative/useCreativeDocument.ts`
- `frontend/src/components/ImaginationExpressionPlay.tsx`
- `frontend/src/components/ImaginationExpressionPlay.css`
- `frontend/src/components/ImaginationExpressionPlay.test.tsx`
- `frontend/src/components/ActivitySelection.tsx`
- `frontend/src/components/ActivitySelection.test.tsx`

## 구현 내용

- 숫자 그림에 6개 픽셀 도안, 1~5 숫자 힌트, 고정된 다양한 덧셈식, 자유 색칠, 팔레트 선택, 미리보기, 작품 애니메이션을 넣었다.
- 모양 놀이에 SVG 도형 추가, 선택, 이동, 복제, 크기/회전 조정, 삭제를 구현했다.
- 거울 그림에 자유 선과 좌우·상하·4방향 반사 모드를 구현했다.
- 패턴 공방에 ABAB/AABB/ABC 빠른 구성과 Web Audio 음 재생을 추가했다.
- 정원에 요소 배치, 개수 표시, 물·햇빛 누적에 따른 결정적 성장 단계를 구현했다.
- 블록 공방에 블록 형태 배치, 바닥 지지 확인, 개수 및 높이 표시를 넣었다.
- 모든 편집기에서 실행 취소·다시 실행, 새 작품, JSON 저장, 전시관 열기/이어 편집을 공유한다.
- 빠른 드래그에서도 칸이 비지 않도록 격자 선분 보정 로직을 공통 포인터 모듈로 분리했다.
- 작품은 JSON으로 `pikipick.creative-studio.artworks.v1`에 별도 보관하며, 전시관에서 다시 열어 이어 만들 수 있다.
- 기존 `pikipick.imagination-expression.works.v1`은 읽거나 수정하지 않았다.

## 보존 및 후속 범위

- 배지, 해금, DB, 교사 대시보드, RAG, 비밀나라 및 기존 일반 놀이는 변경하지 않았다.
- 로컬 저장은 새 버전 JSON 키를 사용하며 기존 `pikipick.imagination-expression.works.v1`은 읽거나 수정하지 않았다.
- DB 저장/API, 과정 재생, 교사 작품 열람은 이 프런트엔드 단계에 포함하지 않았다.
- 도형/정원/블록 도구는 기능 프로토타입 수준이다. 정교한 다중 선택, 격자 안정성 물리, 사용자 정의 도안 제작은 후속 고도화 항목이다.

## 검증

- Vitest: 24개 파일, 117개 테스트 통과
- TypeScript/Vite build: 통과 (번들 크기 경고는 기존처럼 출력됨)
- 실제 브라우저·태블릿 입력 검증: 미완료
