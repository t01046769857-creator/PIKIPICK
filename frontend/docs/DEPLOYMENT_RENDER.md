# Render Docker 동일 출처 배포

## 목적

저장소 루트의 멀티스테이지 `Dockerfile`이 React/Vite 정적 빌드와 FastAPI 실행 이미지를 함께 만든다. FastAPI는 `frontend/dist`를 제공하고, 확장자가 없는 프론트 경로는 `index.html`로 연결한다.

API 경로(`/api/...`)와 헬스 경로(`/health...`)는 SPA fallback에서 제외한다. 존재하지 않는 API는 JSON 404로 남고, 존재하지 않는 정적 자산도 404로 남는다.

## Render 서비스 설정

- Language: `Docker`
- Branch: `main`
- Root Directory: 빈칸(저장소 루트)
- Dockerfile Path: `./Dockerfile`
- Docker Build Context Directory: `.`
- Build Command: Docker 방식에서는 입력하지 않음
- Start Command: Dockerfile의 `CMD` 사용
- Health Check Path: `/health`

Dockerfile은 Render가 제공하는 `PORT`를 사용하며, 프로세스는 단일 Uvicorn worker로 실행한다.

## 빌드 환경변수

Docker 빌드 기본값은 다음과 같다.

```text
VITE_API_BASE_URL=/
VITE_LEARNING_API_RECORDING_ENABLED=true
```

프론트 빌드 시점에 적용되므로 런타임 Environment Variables가 아니라 Docker build ARG/ENV로 관리한다. Dockerfile 기본값을 바꾸지 않는 한 Render에 별도 입력하지 않아도 된다.

## 운영 런타임 환경변수

Render Environment Variables에 다음 이름을 등록한다. 비밀번호와 시크릿 값은 저장소나 보고서에 기록하지 않는다.

```text
PIKIPICK_ENV=production
PIKIPICK_CONFIG_SOURCE=environment
DB_TARGET_ENV=production
DB_HOST
DB_PORT
DB_NAME
DB_USER
DB_PASSWORD
DB_SSL_CA=/etc/secrets/isrgrootx1.pem
GUEST_AUTH_SECRET
CORS_ORIGINS=https://<실제-Render-서비스-URL>
DB_EXPECTED_HOST
DB_EXPECTED_PORT
DB_EXPECTED_NAME
DB_EXPECTED_INSTANCE_PREFIX
DB_ALLOW_INSECURE_LOCAL=0
```

`isrgrootx1.pem`은 Render Secret File로 등록하고, 애플리케이션 환경변수에는 지정된 파일 경로만 넣는다. `DB_SSL_CA` 파일이 실제로 존재하지 않으면 운영 프로필은 시작 설정 검증에서 실패한다.

도서 검색을 운영에서 사용할 때만 `DATA4LIBRARY_API_KEY`를 추가한다. 외부 LLM은 활성화하지 않으며 `LLM_PROVIDER`, `LLM_API_KEY`는 설정하지 않는다.

## RAG와 메모리

RAG PDF와 `data/rag_store` 색인은 Docker 이미지에 넣지 않는다. 누락된 RAG 파일은 서버 시작을 막지 않고 RAG 엔드포인트만 사용할 수 없는 상태로 응답한다. 운영에서 RAG를 켜려면 별도 보관소에서 PDF와 `manifest.json`, `nuri.faiss`, `chunks.json`을 복원한 뒤 검증한다.

무료 인스턴스에서는 외부 LLM과 자동 색인 실행을 사용하지 않는다. Dockerfile은 백엔드 단일 프로세스로 실행된다.

## 운영 DB 보호

운영 DB에는 개발 DB 사용자 기록을 복제하지 않는다. 운영 인스턴스·호스트·DB명·인스턴스 prefix를 읽기 확인한 뒤, 별도 최소권한 애플리케이션 계정과 구축용 계정을 사용한다. 마이그레이션 및 승인된 시드의 실제 운영 DB 쓰기는 대상과 실행 SQL을 사전 보고하고 별도 승인을 받은 뒤 수행한다.

기본적으로 production 프로필의 마이그레이션·시드는 차단된다. 최초 구축은 `pikipick` 빈 DB, 정확한 대상 fingerprint, `PIKIPICK_INITIAL_PRODUCTION_BOOTSTRAP_APPROVED=1`, `PIKIPICK_INITIAL_PRODUCTION_BOOTSTRAP_CONFIRMATION=CREATE_EMPTY_PIKIPICK_PRODUCTION_DB`가 같은 일회성 프로세스에 있을 때만 허용된다. DDL만 적용된 중단 상태를 재개할 때도 `PIKIPICK_INITIAL_PRODUCTION_BOOTSTRAP_RESUME=1`과 사용자 데이터 0건 검사를 함께 통과해야 한다. Render 런타임에는 이 승인 변수를 등록하지 않는다.
