# HOME·기관 놀이 인증 검증

## HOME 현재 구조와 위험

- 프론트의 가위바위보 recorder와 학습 recorder는 `pikipick.api.player.v1`의 UUID를 player ID로 사용한다. 서버가 생성한 사용자 인증 세션이나 게스트 capability가 아니므로 ID는 신원 증명이 아니다.
- 일반 HOME 세션은 임의 player UUID로 생성할 수 있으며 세션 조회·이벤트·보상 API는 세션별 무작위 capability token으로 보호된다. UUID를 안다는 것만으로 기존 세션을 읽을 수는 없지만, 임의 UUID 아래 새 기록을 생성해 그 사용자인 것처럼 보이게 할 수 있다. 보상과 테마 상태도 그 UUID에 귀속된다. RPS 포함 HOME 신원 인증은 미구현이다.
- 운영 production 프로필은 학습·표현 세션에서 기관 토큰을 요구하도록 보호하지만 RPS 경로는 기존 호환성 때문에 이 조건 밖에 있다. 따라서 HOME RPS는 임의 player UUID 기록 문제를 계속 가진다. 운영에서 사용자 신원 확인이 필요하면 모든 활동에 적용할 서버 발급 HOME guest capability 또는 기존 계정 세션 연결이 필요하다. 본 작업에서는 인증체계를 새로 만들거나 적용하지 않았다.
- 최소 guest 설계안: 서버가 무작위 guest token과 opaque player ID를 생성, 저장에는 token hash만 보관, 수명·폐기·기기 재접속 정책을 정의한다. 브라우저에는 HttpOnly/Secure/SameSite 쿠키 또는 짧은 capability를 전달하고 API가 토큰으로 player를 결정한다. 요청 본문의 player_id는 신뢰하지 않는다. 기기 간 복구/계정 연결은 별도 범위다. 아동 개인정보 입력은 요구하지 않는다.

## 기관 흐름 검증

`test_production_institution_issue_play_end_reissue_and_dashboard`는 production 설정 프로필의 FastAPI와 격리 SQLite에서 교사 로그인 → 아동 목록 → 기관 lease 발급 → RPS 세션 및 round 결과 → 종료 → 같은 lease 재사용 거부 → 재발급 → 새 세션 → 교사 대시보드 조회를 검증한다. 별도 production authorization 테스트는 학습·표현 세션의 토큰 없음/위조 거부, 정상 합성 토큰 세션 및 일회용 재사용 거부를 검증한다. 기존 API 테스트는 교사 권한 없는 아동의 발급, 다른 기관의 아동, 만료 lease, 세션 토큰 위조를 확인한다.

기관 handoff token은 `sessionStorage`의 `pikipick.institution-play.v1`에 저장되고 페이지 새로고침에는 유지되지만 새 브라우저 세션에는 보장되지 않는다. 발급 API는 기존 active lease를 폐기하지 않고 새 토큰을 만든다. 새 lease가 같은 아동에 발급되면 이전 active lease를 차단하는 동작은 현재 확인되지 않아 정책/구현 위험이다. 테스트는 이전 lease 재사용을 거부하는 현재 구현을 확인했다.

운영 최적화 프론트의 11개 Playwright 테스트는 별도 production-mode 번들을 대상으로 실행됐으나, 브라우저 API는 각 테스트 격리 SQLite fixture로 라우팅했다. production 프로필 인증 시나리오와 브라우저 E2E는 합성 SQLite에서 각각 검증했으며 하나의 브라우저→production-profile 서버를 실제로 연결한 테스트는 아니다. TiDB 검증은 하지 않았다.

## 다음 승인 필요 작업

HOME guest/기존 계정 인증 계약과 재접속 기간, 익명 계정 복구 가능성을 정해야 한다. 그 뒤 RPS·학습·표현 모든 세션 생성에서 서버 인증 주체로 player ID를 결정하고 세션 재접속 capability의 보관/폐기 정책을 적용한다. 기관 lease는 동일 아동 재발급 시 이전 토큰을 만료할지, active lease 병행을 허용할지 확정해야 한다. 실제 TiDB 쓰기는 별도 격리 환경과 승인 후 검증한다.
