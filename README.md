# PIKIPICK

React/TypeScript·Vite 프런트와 FastAPI·TiDB 백엔드로 구성된 놀이 기록 MVP다. 이 저장소의 개발 결과와 실제 운영 DB 구축 상태는 별개다.

## Windows에서 시작

이 작업 환경에서 확인한 버전은 Python 3.14.5, Node.js 26.13.0, npm 11.20.0이다. 다른 버전이나 다른 OS의 호환성은 별도 확인해야 한다. 프로젝트 루트 PowerShell에서 다음을 실행한다.

```powershell
python -m venv backend/.venv
./backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
npm.cmd --prefix frontend ci
```

`backend/.env.development.example`을 참고해 직접 `backend/.env`를 준비한다. DB 호스트·포트·DB명·계정·비밀번호, TLS CA 경로와 독립적으로 생성한 `GUEST_AUTH_SECRET`을 설정한다. 실제 설정과 비밀번호는 Git에 올리지 않는다. `backend/certs/`는 Git 제외이므로 신뢰할 수 있는 CA 인증서를 별도로 준비한다. 프로젝트를 복제해도 TiDB 인스턴스나 데이터가 함께 생성되지 않는다.

```powershell
$env:PIKIPICK_ENV='development'
./backend/.venv/Scripts/python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

다른 PowerShell에서 `frontend/.env.example`을 참고해 `frontend/.env`를 준비한다. 실제 API 주소와 기록 사용 여부를 확인하고 서버를 시작한다.

```powershell
npm.cmd --prefix frontend run dev -- --host 127.0.0.1 --port 5173
```

API `/health`는 프로세스 상태이며 `/health/db`로 실제 DB 연결을 확인한다. 테스트용 `PIKIPICK_ENV=test`는 독립된 TiDB 인스턴스와 `backend/.env.test`가 필요하다. `production`은 별도 운영 설정을 요구하며 일반 마이그레이션과 시드를 차단한다. [환경 및 운영 DB 준비](frontend/docs/features/MVP_TiDB_검증환경_준비.md)를 먼저 읽는다.

## RAG 자료

누리과정 PDF `data/nuri_pdfs/`와 `data/rag_store/`의 FAISS 색인·청크·manifest는 저작권 및 용량 등의 이유로 Git에 포함하지 않는다. 권한을 확인한 원본과 색인을 별도로 보관해 같은 경로에 복원한다. 색인이 없을 때의 복구 절차는 [RAG 안내](backend/docs_RAG_NURI.md)를 참조한다. 외부 LLM은 비용 정책 확정 전 활성화하지 않는다.

## 배포 전 확인

운영용 프런트 빌드에는 공개 API 주소 `VITE_API_BASE_URL`과 기록 설정이 필요하다. 배포 주소 확정 후 백엔드 `CORS_ORIGINS`와 HTTPS 쿠키 동작을 확인한다. DB 비밀번호와 `GUEST_AUTH_SECRET`은 프런트 변수에 넣지 않는다. 운영 DB 테이블·필수 활동·공식 배지·해금 규칙은 승인된 절차로 별도 구축해야 하며, 기존 사용자 데이터를 복사하지 않는다. 활동과 배지의 현재 공용 개발 DB 상태 및 배포 전 미완료 사항은 [놀이 배지 연동](frontend/docs/features/놀이_서버_배지_연동.md)을 확인한다.

```powershell
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
./backend/.venv/Scripts/python.exe -m unittest discover -s backend/tests -p 'test_*.py' -q
```

Playwright는 별도의 격리 환경이 필요하며 실제 TiDB 테스트와 구분한다. 보물상자 개봉 후 해금 표시의 지속성과 실제 서버의 전체 보상 흐름은 아직 검증되지 않았다.
