"""Disposable local API fixture. Never points at a configured or on-disk database."""
import argparse
import asyncio
import os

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


def build_app(reward_scenario=False, production_profile=False):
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

    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    @event.listens_for(engine, "connect")
    def sqlite_foreign_keys(connection, _record):
        connection.execute("PRAGMA foreign_keys=ON")

    apply_migrations(engine, include_lms=True, include_manager_home=True,
                     include_legacy_institution=True, include_rewards=True)
    seed_activities(engine)
    seed_learning_activities(engine, activate=True)
    seed_expression_activity(engine, activate=True)
    if reward_scenario:
        eligible = {rule.slug for rule in active_badge_rules()}
        approved = {entry.slug for entry in read_frontend_catalog() if entry.slug in eligible}
        # Synthetic fixture only, not an approval of production policy.
        seed_reward_catalog(engine, activate=True, approve_badge_catalog=True,
            approved_badge_slugs=approved, theme_requirements={"sprout-hill": 4,
            "magic-spring": 10, "rainbow-bridge": 20, "cloud-garden": 30,
            "starlight-palace": 40}, approve_theme_policy=True, activate_themes=True)
    else:
        seed_reward_catalog(engine)
    runtime_settings = settings.Settings(
        profile="production" if production_profile else "development",
        guest_auth_secret="isolated-production-profile-secret-0123456789",
        cors_origins=('http://localhost:5182', 'http://localhost:5173', 'http://127.0.0.1:5173'),
    )
    database = Database(settings=runtime_settings, engine=engine)
    app = create_app(database)

    @app.get('/__isolated_identity')
    def isolated_identity():
        if database.require_engine().url.database not in (None, '', ':memory:'):
            raise RuntimeError('Isolation target changed')
        return {'mode': 'isolated-memory-v1', 'database': 'sqlite-memory',
                'reward_scenario': reward_scenario,
                'profile': 'production' if production_profile else 'development'}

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
        # Avoid external RAG/book providers from this test entry point.
        if request.url.path.startswith(("/api/books", "/api/rag")):
            from fastapi.responses import JSONResponse
            return JSONResponse(status_code=403, content={"detail": "disabled in isolated test"})
        return await call_next(request)
    app.add_middleware(SerializeSQLiteRequests)
    return app


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--reward-scenario", action="store_true", help="activate synthetic policy fixture only")
    parser.add_argument("--production-profile", action="store_true",
                        help="apply production authentication rules to this in-memory SQLite fixture")
    parser.add_argument("--port", type=int, choices=(8011, 8012), default=8011,
                        help="8012 is reserved for disposable automated tests")
    args = parser.parse_args()
    import uvicorn
    print(f"ISOLATED TEST: in-memory SQLite, profile={'production' if args.production_profile else 'development'}, 127.0.0.1:{args.port}; data is lost on exit", flush=True)
    uvicorn.run(build_app(args.reward_scenario, args.production_profile), host="127.0.0.1", port=args.port, workers=1)


if __name__ == "__main__":
    main()
