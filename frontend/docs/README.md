# PIKIPICK 개발 문서

- 문서 목적: PIKIPICK의 현재 구현, 중요한 기능, 개발 상태를 코드 근거와 함께 설명합니다.
- 관련 기능: 전체 프론트엔드와 Python MediaPipe 보조 프로젝트
- 현재 상태: 문서화 체계 구축 완료, 인트로 화면은 계속 수정 중
- 마지막 확인일: 2026-12-21
- 관련 코드 위치: [`../src`](../src), [`../../mediapipe_hand`](../../mediapipe_hand)
- 관련 문서: [프로젝트 개요](PROJECT_OVERVIEW.md) · [개발 현황](DEVELOPMENT_STATUS.md) · [코드 가이드](CODE_GUIDE.md)
- 오디오 에셋 구조 및 목록: [audio asset list](audio/AUDIO_ASSET_LIST.md), [audio licenses](audio/AUDIO_LICENSES.md)

## 읽는 순서

1. 처음에는 [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md)와 [USER_FLOW.md](USER_FLOW.md)를 읽습니다.
2. PIKIPICK 2.0 공통 정책·데이터 계약의 검토 기준은 [공통 설계 통합 최종 검토본](PIKIPICK_2_0_공통설계_통합_최종검토.md)입니다. 사용자 승인 전에는 구현 정책으로 사용하지 않습니다.
3. 코드 구조가 궁금하면 [ARCHITECTURE.md](ARCHITECTURE.md), 학습용 설명은 [CODE_GUIDE.md](CODE_GUIDE.md)를 봅니다.
4. 특정 기능은 [features/](features/README.md)에서 찾습니다.
5. 완료 여부와 검증 여부는 [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md)에서 확인합니다.
6. 화면의 최초/최종 비교 규칙은 [before-after/README.md](before-after/README.md)를 따릅니다.

## 기록 규칙

- Git은 모든 파일 변경의 근거입니다. Markdown은 사람이 이해할 수 있는 이유와 현재 동작을 설명합니다.
- 중요한 기능은 구현되거나 구조가 크게 바뀐 시점에 `features/` 문서를 추가하거나 갱신합니다.
- 작은 색상·간격 수정은 상세 기능 문서를 새로 만들지 않습니다.
- Before/After에는 최초 기준과 **검증된 최종**만 기록합니다. 인트로처럼 수정 중인 화면은 최종으로 표시하지 않습니다.
- 문서의 상태는 코드 존재와 실제 검증을 구분합니다. 테스트를 실행하지 못했다면 `구현됨·미검증`으로 기록합니다.

## 기존 자료

- [GAME_RULES.md](GAME_RULES.md): 초기 규칙/상태 설명. 현재 구현은 FEATURE-002를 함께 확인합니다.
- [PIKI_CHARACTER_GUIDE.md](PIKI_CHARACTER_GUIDE.md): 피키 외형 기준.
- [PIKI_RIGGING_ANALYSIS.md](PIKI_RIGGING_ANALYSIS.md): 실패한 전체 리깅 실험과 재시도 조건.
- [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md): 초기 개발 기록. 이 문서 체계가 이후의 상태 관리를 보완합니다.

## 다른 Windows PC에서 개발 TiDB 체험 환경 실행

이 절차는 `fix/mvp-stabilization` 브랜치의 로컬 체험 앱을 기존 **개발용** TiDB에 연결합니다. 운영 DB, main 병합, Render 배포를 수행하지 않습니다.

```powershell
git clone --branch fix/mvp-stabilization --single-branch https://github.com/t01046769857-creator/PIKIPICK.git
Set-Location PIKIPICK
git pull --ff-only origin fix/mvp-stabilization
Copy-Item backend/.env.development.example backend/.env
```

`backend/.env`는 `.gitignore` 대상입니다. 로컬 파일에만 개발 TiDB Connect 화면에서 별도로 확인한 `DB_HOST`, `DB_NAME`, `DB_EXPECTED_HOST`, `DB_EXPECTED_NAME`, `DB_EXPECTED_INSTANCE_PREFIX`와 전용 `DB_RUNTIME_USER`/`DB_RUNTIME_PASSWORD`를 입력합니다. `DB_TARGET_ENV=development`, `DB_EXPECTED_PORT=4000`, `DB_PORT=4000`, `PIKIPICK_DATA_ORIGIN=synthetic`은 개발 템플릿 값을 유지합니다. 이 계정 값은 다른 PC에 복사할 때 비밀 채널을 사용하고, 채팅·Git에 넣지 않습니다. Runtime 계정에는 애플리케이션이 요구하는 개발 스키마 최소 권한만 사용합니다.

템플릿의 `DB_SSL_CA=certs/isrgrootx1.pem` 경로에 공개 TLS 루트 인증서를 준비합니다. 이 파일은 저장소에서 제외되므로 TiDB Cloud가 안내하는 신뢰 가능한 인증서 출처에서 받아 `backend/certs/isrgrootx1.pem`에 저장합니다. 인증서 검증을 끄거나 운영 자격증명을 재사용하지 않습니다.

Python과 Node 의존성을 설치합니다.

```powershell
python -m pip install -r backend/requirements.txt
npm ci --prefix frontend
```

PowerShell 창 두 개에서 각각 실행합니다.

```powershell
# 창 1: 백엔드
Set-Location PIKIPICK
$env:PIKIPICK_ENV = 'development'
$env:PIKIPICK_CONFIG_SOURCE = 'file'
$env:DB_TARGET_ENV = 'development'
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8016
```

```powershell
# 창 2: 프런트엔드
Set-Location PIKIPICK
$env:VITE_API_BASE_URL = 'http://127.0.0.1:8016'
npm run dev --prefix frontend -- --host 127.0.0.1 --port 5186 --strictPort
```

`http://127.0.0.1:8016/health/db`에서 `database=mysql` 및 TLS 확인 상태를 살피고, `http://127.0.0.1:5186`에서 체험합니다. `database=sqlite` 또는 대상 확인 오류가 나오면 계획 생성이나 놀이 기록을 진행하지 말고 먼저 `backend/.env`의 개발 대상과 Runtime 연결을 확인합니다. 마이그레이션은 이 실행 절차에서 자동 적용하지 않습니다.
