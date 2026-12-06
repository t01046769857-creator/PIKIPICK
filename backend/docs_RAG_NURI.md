# 2019 개정 누리과정 RAG

원본 PDF는 `data/nuri_pdfs/`에 보관하며 Git에서는 제외한다. 인덱스도 `data/rag_store/`에만 생성된다.

## 실행

```powershell
cd C:\Users\mbc\Desktop\PIKIPICK
.\backend\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --port 8000
```

`backend/.env`에 아래 경로를 설정한다. 실제 API 키는 `.env`에만 둔다.

```env
RAG_PDF_DIR=../data/nuri_pdfs
RAG_VECTOR_STORE_DIR=../data/rag_store
RAG_INDEX_ENABLED=1
```

승인된 개발 환경에서만 `POST /api/rag/index`로 색인한다. 일반 실행에서는 `RAG_INDEX_ENABLED=0`을 유지한다.

## API

- `GET /api/rag/health`: PDF 4종, manifest, 인덱스 상태
- `POST /api/rag/index`: 원본 PDF 추출·청크·FAISS 색인
- `POST /api/rag/search`: 문서 유형·쪽·발췌문이 포함된 실제 벡터 검색
- `POST /api/rag/analyze-play`: 관찰 문장과 실제 검색 근거를 분리해 반환

현재 기본 임베딩은 `local-hash-embedding-v1`이다. 이는 로컬 검색 검증용이며, 승인된 임베딩 API가 제공되면 `EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`, `EMBEDDING_API_KEY` 설정과 전용 어댑터를 추가한 뒤 반드시 재색인해야 한다. LLM 설정이 없으면 `analyze-play`은 생성형 해석을 만들지 않는다.

## 실제 색인 결과

2026-11-20 기준 원본 PDF 4종, 총 573 PDF 페이지를 확인했고 598개 청크를 만들었다. manifest에는 각 원본의 SHA-256, 페이지 수, 텍스트 누락·추출 불가 페이지를 기록한다. 인쇄 페이지 번호는 PDF만으로 확인되지 않아 `printed_page_label`을 임의로 채우지 않는다.

## 제출 ZIP으로 다른 PC에서 복원

1. `3. 소스코드.zip`을 풀고 프론트엔드·백엔드 의존성을 설치한다. `4. 데이터셋.zip`의 `data/nuri_pdfs/`를 같은 프로젝트 루트의 `data/nuri_pdfs/`에 푼다. PDF 파일명은 `backend/rag.py`의 `DOCUMENTS`와 일치해야 한다.
2. 아래 명령은 기존 색인 파일을 덮어쓰므로 해당 파일이 없는 새 환경에서만 실행한다. 기존 색인이 있으면 먼저 별도로 보존하고 확인한다.

```powershell
python -c "from backend.rag import NuriRagService; m = NuriRagService().index_documents(); print(m['status'], m['chunk_count'])"
```

기존 `LocalHashEmbeddings`는 로컬에서 계산되며 외부 임베딩 API를 호출하지 않는다. 재생성 후 API 서버를 시작하고 `GET /api/rag/health`, `POST /api/rag/search`, `POST /api/rag/analyze-play`를 확인한다. 서버의 색인 API는 기본 비활성 상태지만 위 명령은 기존 Python 서비스 함수를 직접 호출한다.

PDF는 교육부 공공누리 제4유형의 출처표시·비상업·변경금지 조건을 확인해 사용한다. 원문을 추출한 청크와 벡터 색인의 별도 재배포 권한은 확정하지 못해 제출 ZIP과 Git에서 제외한다. 로컬에서 이미 복구한 데이터는 변경하지 않는다.
