
# PIKIPICK 프로젝트 자동 점검 및 개발 현황 문서 생성
# 기존 앱 소스, DB, Git 커밋은 변경하지 않음

$ErrorActionPreference = 'Stop'

$root = 'C:\Users\mbc\Desktop\PIKIPICK'

if (-not (Test-Path -LiteralPath $root -PathType Container)) {
    throw "PIKIPICK 프로젝트 폴더를 찾을 수 없습니다: $root"
}

Set-Location -LiteralPath $root

# 결과 문서 저장 폴더
$docs = Join-Path $root 'docs'
New-Item -ItemType Directory -Path $docs -Force | Out-Null

$time = Get-Date -Format 'yyyyMMdd-HHmmss'

$logFile = Join-Path $docs (
    "PROJECT_AUDIT_" + $time + '.txt'
)

$statusFile = Join-Path $docs 'DEVELOPMENT_STATUS.md'

# 기존 현황 문서가 있으면 백업
$backupPath = $null

if (Test-Path -LiteralPath $statusFile) {
    $backupPath = Join-Path $docs (
        "DEVELOPMENT_STATUS.backup-" + $time + '.md'
    )

    Copy-Item -LiteralPath $statusFile `
        -Destination $backupPath
}

$lines = New-Object System.Collections.Generic.List[string]

function Add-Result([string]$message) {
    Write-Host $message
    $script:lines.Add($message)
}

function Run-Capture(
    [string]$label,
    [scriptblock]$command
) {
    Add-Result "`n=== $label ==="

    try {
        $output = & $command 2>&1 |
            Out-String -Width 240

        $output = $output.TrimEnd()

        if ($output) {
            Add-Result $output
        } else {
            Add-Result '(no output)'
        }
    } catch {
        Add-Result (
            "ERROR: " + $_.Exception.Message
        )
    }
}

Add-Result 'PIKIPICK PROJECT AUDIT'
Add-Result (
    'Time: ' +
    (Get-Date -Format 'yyyy-MM-dd HH:mm:ss zzz')
)
Add-Result ('Project: ' + $root)

# 1. Git 상태 확인
Run-Capture 'GIT STATUS' {
    git status --short
}

Run-Capture 'GIT CHANGES SUMMARY' {
    git diff --stat
}

Run-Capture 'GIT BRANCH' {
    git branch --show-current
}

# 2. 주요 파일 확인
Run-Capture 'IMPORTANT SOURCE FILES' {
    @(
        'frontend/src/components/LearningGames.tsx',
        'frontend/src/game/learning/learningApiRecorder.ts',
        'frontend/src/game/apiRecorder.ts',
        'frontend/src/game/rewards/draftBadgeRules.ts',
        'frontend/src/game/rewards/readDraftEvidence.ts',
        'backend/main.py',
        'backend/models.py',
        'backend/reward_models.py',
        'backend/content_catalog.py',
        'backend/migrations/create_badge_unlock_tables.sql'
    ) | ForEach-Object {
        '{0} : {1}' -f $_, (
            Test-Path -LiteralPath $_ -PathType Leaf
        )
    }
}

# 3. 학습 놀이 기록기 연결 확인
Run-Capture 'LEARNING RECORDER INTEGRATION' {
    $path = 'frontend/src/components/LearningGames.tsx'

    if (Test-Path -LiteralPath $path) {
        Select-String -Path $path `
            -Pattern 'learningRecordingService' |
            ForEach-Object {
                '{0}: {1}' -f `
                    $_.LineNumber, $_.Line.Trim()
            }
    } else {
        'LearningGames.tsx not found'
    }
}

# 4. Python 문법 확인
Run-Capture 'BACKEND SYNTAX CHECK' {
    python -c "import ast,pathlib; files=list(pathlib.Path('backend').rglob('*.py')); [ast.parse(p.read_text(encoding='utf-8-sig'),filename=str(p)) for p in files]; print('BACKEND_SYNTAX_OK:',len(files),'files')"
}

# 5. FastAPI 접속 확인
Run-Capture 'FASTAPI CONNECTION' {
    try {
        $response = Invoke-WebRequest `
            -Uri 'http://127.0.0.1:8000/openapi.json' `
            -UseBasicParsing `
            -TimeoutSec 5

        'OPENAPI_HTTP_STATUS: ' + $response.StatusCode
    } catch {
        'OPENAPI_UNAVAILABLE: ' + $_.Exception.Message
    }
}

# 6. 프론트엔드 빌드 확인
Run-Capture 'FRONTEND BUILD' {
    Push-Location (Join-Path $root 'frontend')

    try {
        npm.cmd run build

        'FRONTEND_BUILD_EXIT_CODE: ' + $LASTEXITCODE
    } finally {
        Pop-Location
    }
}

# 7. 개발 현황 문서 작성
$report = @'
# PIKIPICK 개발 현황 및 다음 작업

> 점검일: {DATE}

이 문서는 PIKIPICK의 개발 현황을 정리한 자료입니다.

구현 완료, 빌드 성공, 실제 API 및 DB 검증을
서로 구분하여 관리합니다.

---

## 1. 프로젝트 개요

PIKIPICK은 5~7세 유아를 대상으로 하는
AI·디지털 기반 놀이 학습 플랫폼입니다.

아이가 스스로 놀이를 선택하고,
학습 과정과 성장 기록을 확인하며,
비밀나라를 탐험하는 LXP 지향 서비스입니다.

### 기술 스택

- Frontend: React, TypeScript, Vite
- Backend: Python, FastAPI
- Database: TiDB 호환 SQL 데이터베이스
- Game: Phaser
- AI/RAG: FAISS, PyMuPDF
- Version Control: Git, GitHub

---

## 2. 놀이별 개발 현황

| 놀이 | 구현 상태 | DB 기록 |
| --- | --- | --- |
| 가위바위보 | 구현 및 API 검증 | 저장 확인 |
| 묵찌빠 | 화면 및 기록기 연결 | 미검증 |
| 손가락 수 세기 | 화면 및 기록기 연결 | 미검증 |
| 숫자 놀이 | 화면 및 기록기 연결 | 미검증 |
| 패턴·순서 놀이 | 화면 및 기록기 연결 | 미검증 |
| 표현 놀이 | 창작 기능 기반 존재 | 미연결 |

### 가위바위보

2026-11-24 조회 기준:

- 세션: 22개
- 이벤트: 53개
- FastAPI 세션 생성 성공
- TiDB 저장 확인

이 수치는 과거 검증 결과이며
현재 실시간 DB 건수를 의미하지 않습니다.

### 학습 놀이 4종

묵찌빠, 수 세기, 숫자, 패턴 놀이에
공통 기록기 호출이 연결되었습니다.

- 정답 및 오답 기록 호출
- 놀이 종료 시 세션 종료 호출
- TypeScript 빌드 성공

아직 서버의 학습 정답 검증과
실제 DB 저장을 확인해야 합니다.

---

## 3. 비밀나라 개발 현황

비밀나라는 다음 다섯 지역으로 구성됩니다.

1. 새싹 언덕
2. 마법 샘
3. 무지개 다리
4. 구름 정원
5. 별빛 궁전

### 진행된 작업

- Phaser 기반 월드 구성
- 탐험가 피키 캐릭터
- 지역별 배경 및 이동 경로
- 무지개 다리 경로 조정
- 보물상자 및 배지 도감 UI

### 남은 작업

- 경로와 캐릭터 접지 정확도 확인
- 잠긴 지역 진입 제한
- 지역별 구름 해제 연출
- 배지 획득과 지역 해금 연결
- 태블릿 반응형 화면 점검

---

## 4. 배지 및 보상 시스템

### 준비된 구조

- badge_definitions
- player_badges
- theme_unlock_rules
- player_theme_unlocks

### 현재 상태

- 배지 규칙 프론트엔드 초안 존재
- 배지 테이블 생성
- 테마 규칙 5개 임시 등록
- 실제 자동 지급 기능 미구현
- 실제 자동 해금 기능 미구현

### 주의사항

임시 테마 해금 기준:

0 / 4 / 11 / 21 / 34

이 값은 확정되지 않았습니다.

실제로 획득 가능한 배지 수와
학습 난이도를 고려하여 재설계해야 합니다.

---

## 5. 교사 대시보드

### 구축 기반

- 교사 계정 및 인증 관련 모델
- 아동별 놀이 기록 관계
- 기록 관리 기능의 기반

### 검증할 내용

- 교사별 아동 접근 권한
- 놀이별 학습 기록 집계
- 정답률 및 학습 시도
- 힌트 사용량
- 배지 및 지역 해금 상태

---

## 6. AI 및 RAG

### 진행된 작업

- FAISS 설치 및 import 성공
- PyMuPDF 설치 및 import 성공
- FastAPI 서버 실행 성공

### 앞으로 할 일

- 교육 콘텐츠 검색 결과 검증
- 검색 결과의 근거 출처 확인
- AI 추천 기능의 적용 범위 확정
- 아동 개인정보 보호 점검

---

## 7. 데이터 및 보안 원칙

- 기존 가위바위보 데이터 보존
- 기존 DB 테이블 임의 삭제 금지
- 신규 놀이 검증 전 DB 전송 활성화 금지
- 로컬 UUID만으로 아동 신원 확정 금지
- 클라이언트 성공 여부를 그대로 보상에 사용 금지
- 서버에서 중복 기록 및 권한 검증
- 기관용 접근 권한 별도 확인

---

## 8. 개발 우선순위

### P0. 안정화

- [ ] 학습 놀이 화면 실제 동작 확인
- [ ] 기록기 중복 및 재전송 테스트
- [ ] 기존 가위바위보 회귀 테스트

### P1. API 및 DB

- [ ] 묵찌빠 API 검증
- [ ] 수 세기 API 검증
- [ ] 숫자 놀이 API 검증
- [ ] 패턴 놀이 API 검증
- [ ] 놀이별 TiDB 저장 확인

### P2. 배지 및 해금

- [ ] 배지 획득 기준 확정
- [ ] badge_definitions 등록
- [ ] 배지 자동 지급
- [ ] 중복 지급 방지
- [ ] 지역별 해금 기준 확정
- [ ] 비밀나라 해금 API 연동

### P3. 품질 개선

- [ ] 태블릿 반응형 최적화
- [ ] 큰 이미지 및 번들 최적화
- [ ] 교사 대시보드 점검
- [ ] README 및 포트폴리오 정리
- [ ] GitHub 변경사항 정리

---

## 9. 최근 확인한 결과

2026-11-24 기준:

- 프론트엔드 빌드 통과
- 학습 놀이 기록기 연결 확인
- FastAPI 실행 성공
- 가위바위보 DB 세션 22개
- 가위바위보 이벤트 53개

최신 점검 결과는
docs/PROJECT_AUDIT_날짜.txt 파일을 확인하세요.

---

## 10. 개발 관리 원칙

1. 기존 코드 재사용 우선
2. 파일 전체 덮어쓰기 최소화
3. 코드 변경 전 백업
4. 빌드 성공과 동작 검증 구분
5. 데이터베이스 변경 전 확인
6. 기능 완료 여부는 검증 결과에 따라 판단
7. GitHub 반영 전 변경 파일 검토
'@

# 8. 날짜 삽입
$report = $report.Replace(
    '{DATE}',
    (Get-Date -Format 'yyyy-MM-dd HH:mm')
)

# 9. UTF-8 BOM으로 문서 저장
$utf8Bom = New-Object System.Text.UTF8Encoding($true)

[System.IO.File]::WriteAllText(
    $statusFile,
    $report,
    $utf8Bom
)

Add-Result "`n=== REPORT FILE ==="
Add-Result $statusFile

if ($backupPath) {
    Add-Result (
        'Previous document backed up to: ' +
        $backupPath
    )
}

Add-Result ('Audit log: ' + $logFile)

# 10. 점검 로그 저장
[System.IO.File]::WriteAllLines(
    $logFile,
    $lines,
    $utf8Bom
)

Write-Host "`n=== AUDIT COMPLETED ==="
Write-Host "STATUS_DOCUMENT: $statusFile"
Write-Host "AUDIT_LOG: $logFile"

if ($backupPath) {
    Write-Host "BACKUP: $backupPath"
}

Write-Host "`nDONE."
Write-Host "Git commit/push and DB changes were not performed."
