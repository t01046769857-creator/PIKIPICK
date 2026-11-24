# FEATURE-071 — DB·배지·비밀나라 통합

## 목적

놀이의 서버 검증 이벤트를 공통 세션/이벤트 테이블에 저장하고, 검증 가능한 증거만 배지 및 비밀나라 테마 해금 판정에 사용하는 통합 경로를 추가했다.

## 변경 파일

- `backend/reward_models.py`: 배지 정의, 아동 배지, 테마 규칙, 테마 해금 모델.
- `backend/reward_rules.py`: 서버에서 검증 가능한 30개 카탈로그(활성 가능 26개, 표현 놀이 4개는 서버 이벤트 계약 전 비활성).
- `backend/reward_service.py`: 검증 이벤트 기반 배지 지급과 순차 해금, 최초 발견 기록.
- `backend/reward_policy.py`: Phaser ID와 DB theme slug 매핑, 제안 임계값.
- `backend/migrate.py`: 명시적 `0005_rewards_and_theme_unlocks` 스키마와 학습 활동/보상 카탈로그 시드 함수.
- `backend/main.py`: 학습 `round_result` 서버 검증 연결, 세션 보상 조회 및 테마 발견 API.
- `frontend/src/game/learning/learningApiRecorder.ts`: 마지막 세션 capability로 보상 조회/테마 발견 호출.
- `frontend/src/components/SecretLandPhaserScene.tsx`: 서버 해금 상태에 따른 구름 오버레이, 이동 제한, 최초 발견 통지.
- `backend/tests/test_rewards_integration.py`: 위조 답안, 중복 이벤트/배지, 해금·발견 권한 통합 테스트.

## 스키마 적용 안전성

운영 TiDB에는 이번 작업 중 DDL·시드·기존 데이터 변경을 실행하지 않았다. 현재 DB에는 네 보상 테이블이 수동으로 존재하지만 `schema_migrations`에 `0005_rewards_and_theme_unlocks`가 없고, 배지 정의/획득/사용자 해금 행은 0건이다. 기존 테이블은 읽기 전용으로 구조와 건수를 확인했다.

운영 적용 전에는 구조 검토와 별도 승인을 거쳐 다음을 수행한다.

```text
python -m backend.migrate apply --include-rewards
python -m backend.migrate apply --include-rewards --activate-learning --activate-rewards
```

두 번째 명령은 아직 확정되지 않은 학습 활동과 보상 정책을 활성화하므로 승인 없이 실행하지 않는다. 기존 행이 있으면 자연키가 없을 때만 삽입하고 기존 행은 수정하지 않는다.

## 보상·해금 정책

현재 코드의 서버 보상 카탈로그는 30개이며, 그중 놀이 세션/검증 이벤트로 증명 가능한 26개만 활성화 후보다. 표현 작품 3개와 표현 첫 경험 1개는 서버 저장 이벤트 계약이 없으므로 비활성 상태로 남긴다. 약 70개까지 확장할 수 있도록 `criteria` JSON과 rule kind를 사용하지만, 미검증 조건은 지급하지 않는다.

테마 제안 임계값은 단일 놀이 이용자도 단계적으로 도달할 수 있도록 `0 / 1 / 2 / 3 / 4`로 제시했다. 현재 운영 DB의 테마 행은 `0 / 4 / 11 / 21 / 34`이며 모두 비활성이라 변경하지 않았다. 최종 수치는 실제 지급 시뮬레이션과 제품 승인 후 테마 규칙 행으로 확정한다.

## API

- `GET /api/sessions/{session_id}/rewards`: 세션 capability token으로 해당 아동의 배지와 테마 상태를 조회한다.
- `POST /api/sessions/{session_id}/themes/{theme_slug}/discover`: 이미 서버가 해금한 테마의 `discovered_at`만 최초 1회 기록한다.

학습 `round_result`는 문제 ID·레벨·rule ID·선택지·정답 일치 여부를 서버에서 재계산한다. 클라이언트의 `success` 값만으로 보상을 지급하지 않는다. 배지와 해금은 이벤트 저장과 같은 DB 세션/트랜잭션에서 처리하고, 자연키 제약으로 중복 지급을 막는다.

## 검증

- `backend.test_learning_validation`: 2개 테스트 통과.
- `backend.test_reward_policy`: 6개 테스트 통과.
- `backend.tests.test_rewards_integration`: 3개 테스트 통과.
- 프론트엔드 `npm.cmd run build`: TypeScript/Vite 빌드 통과.
- 전체 백엔드 테스트는 기존 RAG 인덱스 파일이 현재 작업 트리에 없어 1개 실패와 1개 오류가 남았다. 이번 작업과 무관한 RAG fixture 문제다.

실제 TiDB에 새 배지 지급 또는 테마 해금이 발생하는 브라우저 검증은 운영 시드/활성화가 보류되어 미검증이다. 로컬 SQLite에서는 정상 답안 저장, 위조 답안 422, 중복 이벤트 무해성, 서버 해금/발견 권한을 확인했다.

## Reward catalogue expansion (2026-11-24)

The catalogue is now 71 entries: 67 server-evidence candidates and 4 inactive
expression drafts. Evidence uses validated round results, hint flags, distinct
problems, recovery after an incorrect attempt, and completed play sessions;
elapsed time or a client-only claim is never sufficient.

Single-game capacity simulation:

| preferred game | maximum candidate badges |
|---|---:|
| rock-paper-scissors | 11 |
| muk-jji-ppa | 13 |
| finger-count | 13 |
| number-play | 15 |
| pattern-order | 15 |

Threshold proposals (not applied to any database):

| option | thresholds | single-game final-region reachability |
|---|---|---|
| A fast | 0 / 2 / 4 / 6 / 8 | yes |
| B balanced | 0 / 3 / 5 / 7 / 9 | yes |
| C slower | 0 / 3 / 6 / 8 / 11 | yes, including RPS |

The simulation requires at least three completed sessions for the persistence
badge and hint-free validated answers for the independent rules. No migration,
seed, activation, or production data change was executed.
## Final pre-production review (2026-11-24)

### Review-only unlock thresholds

The B proposal remains review-only: `0 / 3 / 5 / 7 / 9`. It has not been
written to TiDB and no activation command was run. The comparison simulation
also retained A (`0 / 2 / 4 / 6 / 8`) and C (`0 / 3 / 6 / 8 / 11`). Each is
reachable by one game type in the isolated policy simulation.

The catalogue contains 71 rules: 67 active candidates and 4 inactive
expression drafts. The RPS-only validation path uses 3 sessions and 7 valid
round results (one failed attempt followed by six successful rounds):

1. WIN session: experience, growth, WIN-mode, three-gesture, and balanced-choice badges.
2. LOSE session: retry-recovery, LOSE-mode, and six-combination variety badges.
3. DRAW session: DRAW-mode, three-mode variety, and three-session persistence badges.

That produces 11 RPS badges, enough to reach the fifth B threshold in the
isolated review simulation. This is not a production payout decision.

### RAG test correction

The two former failures were caused by the source-controlled workspace not
containing the production Nuri PDFs/vector store. `backend/tests/test_rag.py`
now creates a temporary manifest, FAISS index, and chunk metadata using the
same `NuriRagService` loader and search path. A separate test confirms that an
empty store still raises `rag_not_indexed`; RAG was not disabled and no test
result was bypassed.

### Read-only TiDB audit

The audit used SELECT-only access. TiDB currently has the four reward tables,
but no `0005_rewards_and_theme_unlocks` journal row; reward row counts are
zero and existing RPS sessions/events remain present. The four learning
activities and their versions exist but are inactive. Their DB contracts need
review before activation: the database lists `DEFEND` for 묵찌빠 and `ORDER`
for 패턴·순서, while the current server validator accepts `ATTACK` and
`PATTERN` respectively.

`0005` is additive and fingerprint-checked. In the current database, an
approved explicit application is expected to create zero physical reward
tables and add one migration-journal row; a fingerprint mismatch stops before
DDL. The 71-row seed is insert-only and uses unique slugs; it would insert 71
missing definitions, preserve the four inactive drafts, and insert zero theme
rows because the five theme rules already exist. Existing activities,
versions, rewards, sessions, and events are not updated or deleted.

### Verification

- Backend: 39 tests passed.
- Frontend: 81 Vitest tests passed across 14 files.
- Frontend TypeScript/Vite build: passed.
- Production TiDB writes, migration, seed, and activation: not run.
- Production browser verification: not part of this read-only pre-production review.

### Mode contract preflight

The runtime learning recorder sends only `ATTACK`, `COUNT`, `ADD`, and
`PATTERN` for the four learning games. The API now rejects an unimplemented
learning mode at session creation when the version exposes the published
`round_result` contract; legacy/custom activity versions using other event
types remain compatible with the shared session tables. The TiDB rows that
currently advertise `DEFEND` and `ORDER` are therefore a pending configuration
change, not an activated feature.

Before production activation, take the logical backup first, then apply the
additive 0005 journal/schema check, seed the 71 definitions, reconcile the
four learning activity/version configs to the canonical modes, and only after
review activate the B thresholds. Validate row counts, schema fingerprints,
RPS session/event counts, badge uniqueness, and unlock ordering after each
independent step. MySQL-compatible DDL is not treated as automatically
rollbackable; if DDL partially completes, stop and restore from the backup
after operator review rather than issuing destructive cleanup automatically.
