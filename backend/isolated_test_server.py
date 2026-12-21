"""Disposable local API fixture. Never points at a configured or on-disk database."""
import argparse
import asyncio
import os
from datetime import timedelta
from uuid import uuid4

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.pool import StaticPool


def reject_external_engine(dialect, _record, args, _params):
    # do_connect fires before the DBAPI can open a socket or a file.
    if dialect.name != "sqlite" or not args or args[0] != ":memory:":
        raise RuntimeError("Isolated server accepts only an in-memory SQLite connection")


class SerializeSQLiteRequests:
    """Protect StaticPool's single connection through full response cleanup."""
    def __init__(self, app):
        self.app = app
        self.lock = asyncio.Lock()

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            await self.app(scope, receive, send)
            return
        async with self.lock:
            await self.app(scope, receive, send)


REVIEW_TEACHER_EMAIL = "teacher.fixture@example.invalid"
REVIEW_TEACHER_PASSWORD = "safe-test-password"
REVIEW_PROFILES = (
    {"key": "fresh", "label": "처음부터 시작", "description": "놀이 기록과 보상이 없는 신규 검수 아동.",
     "player_id": "20000000-0000-4000-8000-000000000001"},
    {"key": "unlocked", "label": "전체 테마 해금", "description": "실제 보상 엔진에 합성 이벤트를 통과시킨 검수 아동. 실제 아동 기록이 아닙니다.",
     "player_id": "20000000-0000-4000-8000-000000000002"},
)


def _seed_review_relationships(database):
    """Create disposable assigned-child fixtures; all play and reads still use normal APIs."""
    from backend.main import hash_password
    from backend.models import (EnrolledChild, Institution, Player, TeacherAccount, TeacherChildAssignment,
                                TeacherInstitutionMembership, utcnow)

    now = utcnow()
    with database.session_factory() as db:
        teacher = TeacherAccount(email=REVIEW_TEACHER_EMAIL,
                                 password_hash=hash_password(REVIEW_TEACHER_PASSWORD))
        institution = Institution(name="PIKIPICK isolated review institution")
        db.add_all([teacher, institution])
        db.flush()
        db.add(TeacherInstitutionMembership(
            teacher_id=teacher.id, institution_id=institution.id))
        for index, profile in enumerate(REVIEW_PROFILES):
            player = Player(id=profile["player_id"], age_band=5)
            db.add(player)
            db.flush()
            db.add_all([
                EnrolledChild(institution_id=institution.id, player_id=player.id),
                TeacherChildAssignment(
                    teacher_id=teacher.id, player_id=player.id,
                    created_at=now + timedelta(seconds=index)),
            ])
        db.commit()


def _seed_reward_review_profile(app):
    """Earn the unlock fixture through validated service APIs, never reward-table inserts."""
    from contextlib import nullcontext
    from fastapi.testclient import TestClient
    from backend.learning_validation import GAME_RULES, expected_answer

    profile = next(item for item in REVIEW_PROFILES if item["key"] == "unlocked")
    player_id = profile["player_id"]
    with nullcontext(TestClient(app)) as client:
        login = client.post("/api/teacher/auth/login", json={
            "email": REVIEW_TEACHER_EMAIL, "password": REVIEW_TEACHER_PASSWORD})
        if login.status_code != 200:
            raise RuntimeError("Could not authenticate reward review fixture")
        teacher_auth = {"Authorization": f"Bearer {login.json()['access_token']}"}

        def start(slug: str, mode: str):
            lease = client.post(f"/api/teacher/children/{player_id}/institution-play",
                                json={}, headers=teacher_auth)
            if lease.status_code != 200:
                raise RuntimeError("Could not issue reward fixture play lease")
            token = uuid4().hex + uuid4().hex
            response = client.post("/api/sessions", json={
                "activity_slug": slug, "activity_version": "1.0.0",
                "client_session_id": str(uuid4()), "player_id": player_id,
                "session_token": token, "mode": mode,
                "institution_play_token": lease.json()["institution_play_token"],
            })
            if response.status_code != 201:
                raise RuntimeError(f"Could not create reward fixture session: {response.text}")
            return response.json()

        def send(session, sequence: int, kind: str, *, success=None, details=None):
            payload = {"client_event_id": str(uuid4()), "sequence": sequence,
                       "event_type": kind, "occurred_at": "2026-12-14T00:00:00Z",
                       "details": details or {}}
            if success is not None:
                payload.update(round_index=sequence, success=success)
            response = client.post(f"/api/sessions/{session['id']}/events", json=payload,
                                   headers={"Authorization": f"Bearer {session['session_token']}"})
            if response.status_code != 201:
                raise RuntimeError(f"Reward fixture event was rejected: {response.text}")
            return response.json()

        modes = {"muk-jji-ppa": "ATTACK", "finger-count": "COUNT",
                 "number-play": "ADD", "pattern-order": "PATTERN"}
        prefixes = {"muk-jji-ppa": "muk", "finger-count": "count",
                    "number-play": "number", "pattern-order": "pattern"}
        for slug, mode in modes.items():
            first = start(slug, mode)
            first_sequence = 1
            answer, options = expected_answer(slug, 1, 99)
            rule_id = GAME_RULES[slug][1][0]
            common = {"problem_id": f"{prefixes[slug]}-1-99", "level": 1, "rule_id": rule_id,
                      "used_hint": False, "touch_events": 0}
            send(first, first_sequence, "round_result", success=False,
                 details={**common, "selected_answer": next(value for value in options if value != answer),
                          "attempt_index": 1})
            first_sequence += 1
            send(first, first_sequence, "round_result", success=True,
                 details={**common, "selected_answer": answer, "attempt_index": 2})
            first_sequence += 1
            for level, rule_id in enumerate(GAME_RULES[slug][1], start=1):
                for index in range(3):
                    answer, _ = expected_answer(slug, level, index)
                    send(first, first_sequence, "round_result", success=True, details={
                        "problem_id": f"{prefixes[slug]}-{level}-{index}", "level": level,
                        "rule_id": rule_id, "used_hint": False, "touch_events": 0,
                        "selected_answer": answer, "attempt_index": first_sequence})
                    first_sequence += 1
            send(first, first_sequence, "session_ended")

            second = start(slug, mode)
            answer, _ = expected_answer(slug, 1, 99)
            send(second, 1, "round_result", success=True, details={
                **common, "selected_answer": answer, "attempt_index": 1})
            send(second, 2, "session_ended")
            third = start(slug, mode)
            send(third, 1, "session_ended")

        for mode, rounds_for_mode in {
            "WIN": (("ROCK", "ROCK", False), ("ROCK", "SCISSORS", True),
                    ("SCISSORS", "PAPER", True), ("PAPER", "ROCK", True)),
            "LOSE": (("ROCK", "PAPER", True), ("SCISSORS", "ROCK", True),
                     ("PAPER", "SCISSORS", True)),
            "DRAW": (("PAPER", "PAPER", True), ("ROCK", "ROCK", True)),
        }.items():
            session = start("rock-paper-scissors", mode)
            for sequence, (player_gesture, opponent, success) in enumerate(rounds_for_mode, start=1):
                send(session, sequence, "round_result", success=success, details={
                    "mode": mode, "player": player_gesture, "opponent": opponent})
            send(session, len(rounds_for_mode) + 1, "session_ended")

        expression = start("imagination-expression", "CREATE")
        for sequence, activity_id in enumerate(("number-paint", "magic-garden", "block-workshop"), start=1):
            send(expression, sequence, "creative_activity_started", details={"activity_id": activity_id})
        send(expression, 4, "creative_work_saved", details={
            "activity_id": "number-paint", "work_id": "review-fixture-work",
            "revision": 1, "status": "draft", "content_count": 1})
        send(expression, 5, "session_ended")

        result = client.get(f"/api/sessions/{expression['id']}/rewards",
                            headers={"Authorization": f"Bearer {expression['session_token']}"})
        if result.status_code != 200 or result.json().get("earned_badge_count") != 70:
            raise RuntimeError("Reward fixture did not earn all 70 active badges via service APIs")
        unlocked = [theme for theme in result.json()["themes"] if theme["unlocked"]]
        if len(unlocked) != 5 or [theme["required_badges"] for theme in result.json()["themes"]] != [4, 8, 11, 21, 34]:
            raise RuntimeError("Reward fixture theme thresholds do not match the approved 4/8/11/21/34 policy")
    client.close()


def build_app(reward_scenario=False, production_profile=False, teacher_scenario=False,
              external_books=False, local_rag=False, review_scenario=False, daily_review=False,
              phase01_review=False):
    if daily_review and not review_scenario:
        raise RuntimeError('Daily review requires assigned-child review fixtures')
    if phase01_review and (not review_scenario or daily_review):
        raise RuntimeError('Phase 01 review requires assigned-child fixtures and cannot mount the legacy daily API')
    if review_scenario and teacher_scenario:
        raise RuntimeError("Review mode uses startup assignments, not the teacher fixture endpoint")
    requested = os.environ.get("PIKIPICK_TEST_DATABASE_URL", "sqlite://")
    if requested != "sqlite://":
        raise RuntimeError("Unexpected test database target; only sqlite:// is allowed")
    # Guard every SQLAlchemy engine in this process before importing the app.
    if not event.contains(Engine, "do_connect", reject_external_engine):
        event.listen(Engine, "do_connect", reject_external_engine)
    # Prevent implicit .env loading and external service credentials in this process.
    from backend import settings
    settings.load_dotenv = lambda *args, **kwargs: False
    from backend.database import Database
    from backend.migrate import (apply_migrations, seed_activities, seed_learning_activities,
                                 seed_expression_activity, seed_reward_catalog)
    from backend.reward_catalog_preflight import read_frontend_catalog
    from backend.reward_rules import active_badge_rules
    from backend.main import create_app
    from fastapi import Request

    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    @event.listens_for(engine, "connect")
    def sqlite_foreign_keys(connection, _record):
        connection.execute("PRAGMA foreign_keys=ON")

    apply_migrations(engine, include_lms=True, include_manager_home=True,
                     include_legacy_institution=True, include_rewards=True,
                     include_phase01=phase01_review)
    seed_activities(engine)
    seed_learning_activities(engine, activate=True)
    seed_expression_activity(engine, activate=True)
    if reward_scenario:
        eligible = {rule.slug for rule in active_badge_rules()}
        approved = {entry.slug for entry in read_frontend_catalog() if entry.slug in eligible}
        # Synthetic fixture only, not an approval of production policy.
        seed_reward_catalog(engine, activate=True, approve_badge_catalog=True,
            approved_badge_slugs=approved, theme_requirements={"sprout-hill": 4,
            "magic-spring": 8, "rainbow-bridge": 11, "cloud-garden": 21,
            "starlight-palace": 34}, approve_theme_policy=True, activate_themes=True)
    else:
        seed_reward_catalog(engine)
    runtime_settings = settings.Settings(
        profile="production" if production_profile else "development",
        guest_auth_secret="isolated-production-profile-secret-0123456789",
        data_origin="synthetic",
        data4library_api_key=os.environ.get("DATA4LIBRARY_API_KEY", "") if external_books else "",
        cors_origins=('http://localhost:5181', 'http://127.0.0.1:5181',
                      'http://localhost:5182', 'http://127.0.0.1:5182', 'http://localhost:5173', 'http://127.0.0.1:5173'),
    )
    database = Database(settings=runtime_settings, engine=engine)
    app = create_app(database)
    if review_scenario:
        _seed_review_relationships(database)
    if daily_review:
        from backend.daily_play_isolated_api import mount_daily_review
        mount_daily_review(app, database)

    @app.get('/__isolated_identity')
    def isolated_identity():
        if database.require_engine().url.database not in (None, '', ':memory:'):
            raise RuntimeError('Isolation target changed')
        return {'mode': 'isolated-memory-v1', 'database': 'sqlite-memory',
                'reward_scenario': reward_scenario,
                'teacher_scenario': teacher_scenario, 'external_books': external_books,
                'local_rag': local_rag, 'review_scenario': review_scenario, 'daily_review': daily_review,
                'phase01_review': phase01_review,
                'profile': 'production' if production_profile else 'development'}

    @app.get('/api/__isolated/review/profiles')
    def isolated_review_profiles(request: Request):
        if not review_scenario:
            from fastapi import HTTPException
            raise HTTPException(404, 'review profiles disabled')
        from sqlalchemy import func, select
        from backend.main import authorize_child_access, authorize_institution_child, authorize_teacher
        from backend.models import Player
        from backend.reward_models import PlayerBadge, PlayerThemeUnlock, ThemeUnlockRule
        authorization = request.headers.get("authorization")
        with database.session_factory() as db:
            teacher = authorize_teacher(db, authorization)
            profiles = []
            for profile in REVIEW_PROFILES:
                player_id = profile["player_id"]
                authorize_child_access(db, teacher, player_id)
                authorize_institution_child(db, teacher, player_id)
                player = db.get(Player, player_id)
                badge_count = db.scalar(select(func.count()).select_from(PlayerBadge).where(
                    PlayerBadge.player_id == player_id)) or 0
                unlocked_themes = db.scalars(select(ThemeUnlockRule.theme_slug).join(
                    PlayerThemeUnlock,
                    PlayerThemeUnlock.theme_rule_id == ThemeUnlockRule.id,
                ).where(PlayerThemeUnlock.player_id == player_id).order_by(
                    ThemeUnlockRule.theme_slug)).all()
                displayed_profile = dict(profile)
                if profile["key"] == "unlocked" and not reward_scenario:
                    displayed_profile.update(
                        label="보상 검수 준비 필요",
                        description="보상 시나리오가 비활성화되어 지급된 보상 기록이 없습니다. 전체 해금 검수 환경이 아닙니다.",
                    )
                profiles.append({
                    **displayed_profile,
                    "age_band": player.age_band,
                    "badge_count": badge_count,
                    "unlocked_themes": unlocked_themes,
                    "unlocked_theme_count": len(unlocked_themes),
                })
            return {"profiles": profiles}

    @app.post('/api/__isolated/teacher-fixture')
    def teacher_fixture(payload: dict):
        """Create only the disposable teacher relationship used by browser tests."""
        if not teacher_scenario:
            from fastapi import HTTPException
            raise HTTPException(404, 'teacher fixture disabled')
        from backend.main import hash_password
        from backend.models import (EnrolledChild, HomeRecordAccessGrant, Institution,
                                    Player, TeacherAccount, TeacherChildAssignment,
                                    TeacherInstitutionMembership, utcnow)
        from sqlalchemy import select

        player_id = str(payload.get('player_id') or '').strip()
        with database.session_factory() as db:
            player = db.get(Player, player_id)
            if player is None:
                from fastapi import HTTPException
                raise HTTPException(404, 'fixture player not found')
            teacher = db.scalar(select(TeacherAccount).where(
                TeacherAccount.email == 'teacher.fixture@example.invalid'))
            if teacher is None:
                teacher = TeacherAccount(email='teacher.fixture@example.invalid',
                                         password_hash=hash_password('safe-test-password'))
                db.add(teacher)
                db.flush()
            institution = db.scalar(select(Institution).where(
                Institution.name == 'Isolated Teacher Institution'))
            if institution is None:
                institution = Institution(name='Isolated Teacher Institution')
                db.add(institution)
                db.flush()
            if db.scalar(select(TeacherChildAssignment).where(
                TeacherChildAssignment.teacher_id == teacher.id,
                TeacherChildAssignment.player_id == player.id)) is None:
                db.add(TeacherChildAssignment(teacher_id=teacher.id, player_id=player.id))
            if db.scalar(select(TeacherInstitutionMembership).where(
                TeacherInstitutionMembership.teacher_id == teacher.id,
                TeacherInstitutionMembership.institution_id == institution.id)) is None:
                db.add(TeacherInstitutionMembership(teacher_id=teacher.id, institution_id=institution.id))
            if db.scalar(select(EnrolledChild).where(EnrolledChild.player_id == player.id)) is None:
                db.add(EnrolledChild(institution_id=institution.id, player_id=player.id))
            grant = db.scalar(select(HomeRecordAccessGrant).where(
                HomeRecordAccessGrant.manager_id == teacher.id,
                HomeRecordAccessGrant.player_id == player.id,
                HomeRecordAccessGrant.scope == 'HOME_PLAY_HISTORY'))
            if grant is None:
                db.add(HomeRecordAccessGrant(manager_id=teacher.id, player_id=player.id,
                    approval_reference=f'isolated-{player.id}',
                    approved_at=utcnow() - timedelta(seconds=1)))
            db.commit()
        return {'email': 'teacher.fixture@example.invalid', 'player_id': player_id,
                'institution': 'Isolated Teacher Institution'}

    @app.get('/api/__isolated/records')
    def isolated_records():
        from sqlalchemy import select
        from backend.models import Activity, ActivityVersion, PlaySession, PlayEvent
        from backend.reward_models import BadgeDefinition, PlayerBadge, PlayerThemeUnlock, ThemeUnlockRule
        with database.session_factory() as db:
            rows = db.execute(select(PlaySession, Activity.slug).join(
                ActivityVersion, PlaySession.activity_version_id == ActivityVersion.id).join(
                Activity, ActivityVersion.activity_id == Activity.id)
                .order_by(PlaySession.started_at.desc()).limit(100)).all()
            sessions = []
            for session, slug in rows:
                events = db.scalars(select(PlayEvent).where(PlayEvent.session_id == session.id)
                                    .order_by(PlayEvent.sequence).limit(500)).all()
                sessions.append({'id': session.id, 'player_id': session.player_id, 'activity': slug, 'mode': session.mode,
                    'status': session.status, 'started_at': session.started_at.isoformat(),
                    'events': [{'sequence': e.sequence, 'type': e.event_type,
                        'round': e.round_index, 'success': e.success, 'details': e.details} for e in events]})
            player_ids = {session['player_id'] for session in sessions}
            badges = db.scalars(select(BadgeDefinition.slug).join(PlayerBadge,
                PlayerBadge.badge_id == BadgeDefinition.id).where(PlayerBadge.player_id.in_(player_ids))).all() if player_ids else []
            themes = db.scalars(select(ThemeUnlockRule.theme_slug).join(PlayerThemeUnlock,
                PlayerThemeUnlock.theme_rule_id == ThemeUnlockRule.id).where(PlayerThemeUnlock.player_id.in_(player_ids))).all() if player_ids else []
            return {'environment': 'synthetic-sqlite-memory', 'player_id': None,
                    'sessions': sessions, 'badges': badges, 'unlocked_themes': themes}

    @app.middleware("http")
    async def local_test_only(request, call_next):
        # Optional local review integrations are read-only; keep indexing blocked.
        path = request.url.path
        if path.startswith("/api/books") and not external_books:
            from fastapi.responses import JSONResponse
            return JSONResponse(status_code=403, content={"detail": "disabled in isolated test"})
        if path.startswith("/api/rag") and (not local_rag or path == "/api/rag/index"):
            from fastapi.responses import JSONResponse
            return JSONResponse(status_code=403, content={"detail": "disabled in isolated test"})
        return await call_next(request)
    app.add_middleware(SerializeSQLiteRequests)
    if review_scenario and reward_scenario:
        _seed_reward_review_profile(app)
    return app


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--reward-scenario", action="store_true", help="activate synthetic policy fixture only")
    parser.add_argument("--teacher-scenario", action="store_true", help="enable disposable teacher relationship fixture")
    parser.add_argument("--review-scenario", action="store_true",
                        help="seed two disposable assigned children for the authenticated review launcher")
    parser.add_argument("--daily-review", action="store_true", help="enable experimental daily plan schema and teacher API")
    parser.add_argument("--phase01-review", action="store_true",
                        help="enable the formal daily API and 0006 tables in this disposable in-memory SQLite fixture")
    parser.add_argument("--external-books", action="store_true",
                        help="pass DATA4LIBRARY_API_KEY explicitly to the isolated book API client")
    parser.add_argument("--local-rag", action="store_true",
                        help="enable read-only local RAG search without enabling indexing")
    parser.add_argument("--production-profile", action="store_true",
                        help="apply production authentication rules to this in-memory SQLite fixture")
    parser.add_argument("--port", type=int, choices=(8011, 8012, 8013, 8014, 8015), default=8011,
                        help="8011/8012 keep existing review servers; 8013+ are separate Phase 01 fixtures")
    args = parser.parse_args()
    if args.phase01_review and args.port not in (8013, 8014, 8015):
        parser.error("--phase01-review uses a separate disposable Phase 01 test server")
    import uvicorn
    print(f"ISOLATED TEST: in-memory SQLite, profile={'production' if args.production_profile else 'development'}, 127.0.0.1:{args.port}; data is lost on exit", flush=True)
    uvicorn.run(build_app(args.reward_scenario, args.production_profile,
                          args.teacher_scenario, args.external_books, args.local_rag,
                          args.review_scenario, args.daily_review, args.phase01_review),
                host="127.0.0.1", port=args.port, workers=1)


if __name__ == "__main__":
    main()
