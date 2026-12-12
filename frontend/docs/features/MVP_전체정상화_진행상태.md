# PIKIPICK 전체 MVP 정상화 진행 상태

## 범위

`fix/mvp-stabilization` 브랜치에서 카메라·손동작 인식을 제외한 핵심 놀이 규칙, 학습 기록, 콘텐츠 공개 상태를 점검하고 수정했다. 운영 DB, 개발 DB의 기존 기록, Render 배포본은 변경하지 않았다.

## 이번 수정

- `frontend/src/game/learning/mukJjiPpa.ts`: 묵찌빠 공격자에 따른 정답을 분리하고, 선행 가위바위보 시나리오의 실제 승패에서 공격권을 계산하며, 상대 손을 이기는 손의 역산 규칙을 일관되게 적용했다.
- `frontend/src/game/learning/counting.ts`: 모든 난이도에서 정답을 포함한 서로 다른 4개 선택지를 같은 범위로 생성한다.
- `frontend/src/game/learning/numbers.ts`: 비교 문제의 동률을 제거하고 혼합 뺄셈의 음수 결과 및 중복 선택지를 제거했다.
- `frontend/src/game/learning/patterns.ts`: AB/AAB·ABB·ABC, 색·모양 복합 패턴, 2칸 기억 패턴의 정답과 선택지를 일치시켰다.
- `frontend/src/components/LearningGames.tsx`: 오답 시 같은 문제를 유지하고, 빠른 중복 입력을 잠그며, 문제별 시도 번호를 기록한다.
- `frontend/src/game/learning/storage.ts`: 정답일 때만 다음 문제로 이동하도록 수정했다.
- `frontend/src/game/learning/learningApiRecorder.ts`: `round_index`와 문제별 `attempt_index`를 전송하고, 같은 문제의 서로 다른 재시도를 중복 차단하지 않는다.
- `backend/learning_validation.py`: 프론트 규칙과 동일한 선택지·정답·시도 검증을 적용했다.

## 검증 결과

- 프론트 단위 테스트: 31개 파일, 161개 통과.
- 프론트 빌드: TypeScript 및 Vite 빌드 통과.
- 백엔드 전체 테스트: 74개 통과.
- 백엔드 학습 검증: 3개 통과.
- 기존 격리 Chrome E2E: 11개 통과.
- 추가 격리 Chrome E2E: 4개 학습 놀이의 모든 레벨 진입, 숫자 놀이 오답→동일 문제 재시도→정답 흐름 통과. 격리 SQLite에서 동일 `round`의 `attempt_index` 1·2와 실패·성공 이벤트를 확인했다.

## 환경 및 미완료

- 브라우저 검증은 인메모리 SQLite 격리 서버와 별도 Vite 프론트에서 수행했으며 종료 시 데이터가 삭제된다.
- Docker CLI가 없는 환경이므로 Docker 이미지 빌드·실행과 512MB 메모리 측정은 미검증이다.
- RAG 색인·외부 LLM·도서 외부 API는 필요한 운영 자료 및 키가 없으므로 정상 기능으로 판정하지 않았다.
- Render 공개 URL은 이번 수정 브랜치로 재배포하지 않았다.
- 운영 DB 마이그레이션·시드·기존 사용자 기록 변경은 수행하지 않았다.
