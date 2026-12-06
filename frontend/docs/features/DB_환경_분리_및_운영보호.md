# DB 환경 분리 및 운영 보호

## TiDB Starter 공유 엔드포인트 검증

- 개발·운영 인스턴스의 호스트가 같아도 TiDB 사용자명의 인스턴스 접두사가 다르면 구별한다. 동일 접두사에서 계정명만 바뀐 경우는 같은 인스턴스로 차단한다.
- 운영 TiDB에는 콘솔에서 독립적으로 확인한 `DB_EXPECTED_INSTANCE_PREFIX`가 필요하며, 사용자명 접두사와 다르거나 누락되면 연결 전에 중단한다. 호스트·포트·DB 이름, TLS 및 운영 마이그레이션·시드 차단은 유지한다.
- MariaDB 등 다른 호스트는 기존 호스트 기준의 차단을 유지한다. 검증은 합성 설정을 사용한 환경 프로필 테스트 12건과 기존 격리 서버·보상 통합 테스트 12건을 통과했다.
- 실제 운영 파일에 독립 예상 접두사가 없어 운영 연결 및 실제 TLS 검증은 진행하지 않았다. 이 값은 콘솔에서 직접 확인하여 입력해야 하며, 설정값의 일치만으로 클라우드 인스턴스 소유권을 증명할 수 없다.

2026-12-04. 기존 공용 DB와 8011 수동 기록을 보존하면서 환경 선택과 운영 마이그레이션 차단을 추가했다.

- `backend/settings.py`: PIKIPICK_ENV local/development/production, file 또는 environment 단일 소스, 명시 프로필 검증, 운영 대상 확인값·개발 호스트 충돌 검사. 미지정은 기존 legacy 동작을 유지한다.
- `backend/database.py`: 명시된 프로필의 설정 실패 시 서버 생성 중 오류를 전파하고 선택된 프로필을 엔진에 표시한다. TLS 호스트·CA 검증은 유지한다.
- `backend/migrate.py`: production 프로필 및 로컬 운영 파일에 설정된 호스트에 대한 마이그레이션과 시드 거부. CLI의 production 쓰기 명령은 연결 전에 차단한다.
- `backend/.env.{local,development,production}.example`, 무비밀 `backend/.env.production`, `.gitignore`, `backend/README.md`: 사용자 입력 및 환경 실행 안내. 기존 `.env`를 덮어쓰지 않았다.
- 설정 테스트는 가짜 환경·SQLite만 사용한다. 공용 DB 연결은 별도 명시 development 프로필에서 읽기 전용 SELECT 1/TLS 확인만 했다.
- 운영 DB 접속·쓰기·마이그레이션은 미실행. 문자열 일치 검사는 잘못 입력한 동일 호스트 값이나 DNS 별칭을 독립 검증하지 못하며, 임의 SQL 도구를 제어하지 않는다. 운영 서비스 계정의 최소 권한과 콘솔 대상 확인이 필요하다.
- 로컬 MariaDB 서비스 설정 포트 3307, data 경로에 pikipick_restore 디렉터리를 확인했으나 DB 접속·DB명 및 계정은 확인하지 않았다. 8011 기록은 세션 2·배지 7로 조회됐다.

검증: 프로필·혼합·오대상·운영 CLI/함수 차단 11건 통과, 기존 백엔드 보안·API·보상 29건 통과, 격리 서버 4건 통과. 명시 development 프로필의 공용 DB SELECT 1 및 TLS 확인 성공. `npm test -- src --reporter=dot` 159건 통과, TypeScript/Vite 빌드 성공. 기본 `npm test`는 기존 Playwright `e2e/mvp.spec.cjs`를 Vitest가 잘못 수집해 suite 1개 실패(실제 src 테스트 159건은 통과); 테스트 설정 문제는 미수정. 이력과 실제 브라우저 회귀 테스트는 별도다.
