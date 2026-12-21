"""Persistent, file-backed local review service; never targets configured DBs."""
from __future__ import annotations

import argparse
import asyncio
import os
import secrets
from pathlib import Path
from uuid import UUID

from sqlalchemy import create_engine, event, inspect, select, func
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from fastapi import Depends, HTTPException, Request

from .settings import BACKEND_DIR, ConfigurationError, Settings

REVIEW_DB = (BACKEND_DIR / 'runtime' / 'phase01-review.sqlite3').resolve()
REVIEW_TEACHER_EMAIL = 'teacher.fixture@example.invalid'
REVIEW_TEACHER_PASSWORD = 'safe-test-password'
REVIEW_INSTITUTION_NAME = 'PIKIPICK persistent isolated review institution'
REVIEW_CHILDREN = (
    {'key': 'fresh', 'label': '신규 체험 아동', 'description': '새 기록과 새 보상 흐름을 검수하는 합성 아동.',
     'id': '20000000-0000-4000-8000-000000000001', 'age_band': 5},
    {'key': 'unlocked', 'label': '보상 장면 검수 아동', 'description': '합성 놀이 이벤트를 보상 서비스에 통과시켜 해금된 검수 아동. 실제 사용자 기록이 아닙니다.',
     'id': '20000000-0000-4000-8000-000000000002', 'age_band': 5},
    {'key': 'handoff', 'label': '연속 놀이 인계 검수 아동', 'description': '오늘 생성한 격리 합성 계획에서 첫 놀이 완료와 다음 놀이 권한 인계를 확인합니다.',
     'id': '20000000-0000-4000-8000-000000000003', 'age_band': 5},
    {'key': 'contract-repro', 'label': '최초 문제 계약 오류 기록', 'description': '첫 브라우저 검수에서 시작 응답 계약 오류를 재현한 보존용 합성 기록.',
     'id': '20000000-0000-4000-8000-000000000004', 'age_band': 5},
    {'key': 'help-policy-repro', 'label': '도움 정책 오류 재현 기록', 'description': '수동 목표 모드에서 합성 도움 상태가 갱신되지 않던 실행을 보존한 기록.',
     'id': '20000000-0000-4000-8000-000000000005', 'age_band': 5},
    {'key': 'stabilization-repro', 'label': '도움 흐름 검수 기록 보존', 'description': '도움 단계와 두 놀이가 실제 완료된 검수 실행 기록.',
     'id': '20000000-0000-4000-8000-000000000006', 'age_band': 5},
    {'key': 'stabilization-final', 'label': '최종 맞춤 도움 흐름 검수 아동', 'description': '도움 단계와 두 놀이 순차 완료를 다시 재현하는 새 합성 검수 아동.',
     'id': '20000000-0000-4000-8000-000000000007', 'age_band': 5},
    {'key': 'stabilization-interaction', 'label': '도움 피드백 상호작용 검수 아동', 'description': '오답 피드백과 동일 문제 재시도를 실제 화면에서 확인하는 신규 합성 검수 아동.',
     'id': '20000000-0000-4000-8000-000000000008', 'age_band': 5},
    {'key': 'support-persistence', 'label': '도움 기록 복원 검수 아동', 'description': '계획 놀이 중 도움 기록 저장, 새로고침 복원 및 교사 기록 반영을 검증하는 합성 검수 아동.',
     'id': '20000000-0000-4000-8000-000000000009', 'age_band': 5},
    {'key': 'support-persistence-final', 'label': '도움 기록 최종 복원 검수 아동', 'description': '새 계획에서 도움 기록 저장, 새로고침 복원 및 교사 기록 반영을 확인하는 합성 검수 아동.',
     'id': '20000000-0000-4000-8000-000000000010', 'age_band': 5},
    {'key': 'five-distinct', 'label': '난이도 전환 검수 아동', 'description': '여러 세션의 고유 문제와 다음 단계 적용을 확인하는 합성 아동.',
     'id': '20000000-0000-4000-8000-000000000011', 'age_band': 5},
    {'key': 'five-distinct-retry', 'label': '난이도 전환 재검수 아동', 'description': '새로고침 복원까지 반복 검증하는 합성 아동.',
      'id': '20000000-0000-4000-8000-000000000012', 'age_band': 5},
)


class SerializeReviewRequests:
    """Serialize requests against the single local SQLite connection pool."""
    def __init__(self, app):
        self.app = app
        self.lock = asyncio.Lock()

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            await self.app(scope, receive, send)
            return
        async with self.lock:
            await self.app(scope, receive, send)


def _assert_local_environment() -> None:
    profile = os.getenv('PIKIPICK_ENV', '').strip().lower()
    target = os.getenv('DB_TARGET_ENV', '').strip().lower()
    if profile in {'production', 'test'} or target in {'production', 'test'}:
        raise ConfigurationError('Persistent review server refuses production or remote test profiles')
    if os.getenv('PIKIPICK_TEST_DATABASE_URL', '').strip() not in ('', 'sqlite://'):
        raise ConfigurationError('Persistent review server refuses externally configured database URLs')


def _safe_engine() -> Engine:
    expected = (BACKEND_DIR / 'runtime' / 'phase01-review.sqlite3').resolve()
    if REVIEW_DB != expected or REVIEW_DB.parent != (BACKEND_DIR / 'runtime').resolve():
        raise ConfigurationError('Review database path is not the approved workspace-local target')
    REVIEW_DB.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        f"sqlite:///{REVIEW_DB.as_posix()}",
        connect_args={'check_same_thread': False, 'timeout': 5},
        pool_size=5, max_overflow=0, pool_pre_ping=True,
    )

    def allow_only_review_file(dialect, _record, args, _params):
        if dialect.name != 'sqlite' or not args:
            raise RuntimeError('Persistent review accepts only its exact local SQLite file')
        try:
            actual = Path(args[0]).resolve()
        except (OSError, TypeError):
            raise RuntimeError('Persistent review database target could not be verified') from None
        if actual != expected:
            raise RuntimeError('Persistent review database target changed')

    event.listen(engine, 'do_connect', allow_only_review_file)

    @event.listens_for(engine, 'connect')
    def configure_sqlite(connection, _record):
        connection.execute('PRAGMA foreign_keys=ON')
        connection.execute('PRAGMA busy_timeout=5000')
        connection.execute('PRAGMA synchronous=FULL')

    with engine.connect() as connection:
        mode = str(connection.exec_driver_sql('PRAGMA journal_mode=WAL').scalar_one()).lower()
        if mode != 'wal':
            engine.dispose()
            raise ConfigurationError('Persistent review database could not enable WAL recovery mode')
    engine._pikipick_data_origin = 'synthetic'
    engine._pikipick_profile = 'isolated-file-review'
    return engine


def _seed_relationships(database) -> None:
    from .main import hash_password
    from .models import (Classroom, EnrolledChild, Institution, Player, TeacherAccount,
                         TeacherChildAssignment, TeacherInstitutionMembership, utcnow)

    with database.session_factory() as db:
        teacher = db.scalar(select(TeacherAccount).where(TeacherAccount.email == REVIEW_TEACHER_EMAIL))
        if teacher is None:
            teacher = TeacherAccount(email=REVIEW_TEACHER_EMAIL,
                                     password_hash=hash_password(REVIEW_TEACHER_PASSWORD))
            db.add(teacher)
            db.flush()
        institution = db.scalar(select(Institution).where(Institution.name == REVIEW_INSTITUTION_NAME))
        if institution is None:
            institution = Institution(name=REVIEW_INSTITUTION_NAME)
            db.add(institution)
            db.flush()
        classroom = db.scalar(select(Classroom).where(
            Classroom.institution_id == institution.id, Classroom.code == 'REVIEW'))
        if classroom is None:
            classroom = Classroom(institution_id=institution.id, code='REVIEW')
            db.add(classroom)
            db.flush()
        if db.scalar(select(TeacherInstitutionMembership.id).where(
                TeacherInstitutionMembership.teacher_id == teacher.id,
                TeacherInstitutionMembership.institution_id == institution.id)) is None:
            db.add(TeacherInstitutionMembership(teacher_id=teacher.id, institution_id=institution.id))
        for child in REVIEW_CHILDREN:
            player = db.get(Player, child['id'])
            if player is None:
                player = Player(id=child['id'], age_band=child['age_band'])
                db.add(player)
                db.flush()
            enrolled = db.scalar(select(EnrolledChild).where(EnrolledChild.player_id == child['id']))
            if enrolled is None:
                enrolled = EnrolledChild(institution_id=institution.id, classroom_id=classroom.id,
                                         player_id=child['id'])
                db.add(enrolled)
                db.flush()
            if db.scalar(select(TeacherChildAssignment.id).where(
                    TeacherChildAssignment.teacher_id == teacher.id,
                    TeacherChildAssignment.player_id == child['id'])) is None:
                db.add(TeacherChildAssignment(teacher_id=teacher.id, player_id=child['id'], created_at=utcnow()))
        db.commit()


def build_app():
    _assert_local_environment()
    # This process builds an explicit local profile and never reads either .env file.
    from . import settings as settings_module
    settings_module.load_dotenv = lambda *args, **kwargs: False
    from .database import Database
    from .main import authorize_child_access, authorize_institution_child, authorize_teacher, create_app
    from .migrate import (apply_migrations, seed_activities, seed_expression_activity,
                         seed_learning_activities, seed_reward_catalog)
    from .models import Player
    from .reward_catalog_preflight import read_frontend_catalog
    from .reward_rules import active_badge_rules
    from .reward_models import BadgeDefinition, PlayerBadge, PlayerThemeUnlock, ThemeUnlockRule
    engine = _safe_engine()
    try:
        # Seed catalogs only when creating a new review store. Re-running seed
        # upserts on every restart could overwrite a reviewer-edited local
        # catalog even though learner records were preserved.
        bootstrap_review_store = not inspect(engine).get_table_names()
        apply_migrations(engine, include_lms=True, include_manager_home=True,
                         include_legacy_institution=True, include_rewards=True,
                         include_phase01=True)
        rules = {rule.slug for rule in active_badge_rules()}
        catalog = {entry.slug for entry in read_frontend_catalog()}
        approved = rules & catalog
        approved_thresholds = {
            'sprout-hill': 4,
            'magic-spring': 8,
            'rainbow-bridge': 11,
            'cloud-garden': 21,
            'starlight-palace': 34,
        }
        if bootstrap_review_store:
            seed_activities(engine)
            seed_learning_activities(engine, activate=True)
            seed_expression_activity(engine, activate=True)
            seed_reward_catalog(
                engine, activate=True, approve_badge_catalog=True,
                approved_badge_slugs=approved,
                theme_requirements=approved_thresholds,
                approve_theme_policy=True, activate_themes=True,
            )
        else:
            with engine.connect() as connection:
                active_badges = set(connection.execute(
                    select(BadgeDefinition.slug)
                    .where(BadgeDefinition.is_active.is_(True))
                ).scalars().all())
                active_themes = dict(connection.execute(
                    select(ThemeUnlockRule.theme_slug, ThemeUnlockRule.required_badges)
                    .where(ThemeUnlockRule.is_active.is_(True))
                ).all())
            if active_badges != approved or active_themes != approved_thresholds:
                raise ConfigurationError(
                    'Persistent review catalog differs from the approved 70-badge/theme policy; '
                    'startup will not rewrite existing review data'
                )
        runtime_settings = Settings(
            profile='local', guest_auth_secret=secrets.token_urlsafe(48),
            rag_index_enabled=False, data4library_api_key='', llm_api_key='',
            embedding_api_key='',
            cors_origins=('http://127.0.0.1:5186', 'http://localhost:5186'),
        )
        database = Database(settings=runtime_settings, engine=engine)
        _seed_relationships(database)
        app = create_app(database)

        @app.get('/__isolated_identity')
        def isolated_identity():
            current = database.require_engine()
            if (current.dialect.name != 'sqlite'
                    or Path(current.url.database or '').resolve() != REVIEW_DB):
                raise HTTPException(503, 'Review database identity check failed')
            return {'mode': 'isolated-file-v1', 'database': 'sqlite-file',
                    'data_origin': 'synthetic', 'phase01_review': True,
                    'reward_scenario': True, 'review_scenario': True,
                    'storage': 'persistent-local-file'}

        def review_db():
            with database.session_factory() as db:
                yield db

        @app.get('/api/__isolated/review/profiles')
        def review_profiles(request: Request, db: Session = Depends(review_db)):
            teacher = authorize_teacher(db, request.headers.get('authorization'))
            profiles = []
            for fixture in REVIEW_CHILDREN:
                player_id = UUID(fixture['id'])
                authorize_child_access(db, teacher, player_id)
                authorize_institution_child(db, teacher, player_id)
                player = db.get(Player, fixture['id'])
                badge_count = db.scalar(select(func.count()).select_from(PlayerBadge).where(
                    PlayerBadge.player_id == fixture['id'])) or 0
                unlocked_themes = db.scalars(select(ThemeUnlockRule.theme_slug).join(
                    PlayerThemeUnlock,
                    PlayerThemeUnlock.theme_rule_id == ThemeUnlockRule.id,
                ).where(PlayerThemeUnlock.player_id == fixture['id']).order_by(
                    ThemeUnlockRule.theme_order)).all()
                profiles.append({
                    **fixture,
                    'player_id': fixture['id'],
                    'age_band': None if player is None else player.age_band,
                    'badge_count': badge_count,
                    'unlocked_themes': unlocked_themes,
                    'unlocked_theme_count': len(unlocked_themes),
                    'data_origin': 'synthetic',
                })
            return {'profiles': profiles}

        @app.middleware('http')
        async def disable_external_integrations(request: Request, call_next):
            path = request.url.path
            if path.startswith('/api/books') or path.startswith('/api/rag'):
                from fastapi.responses import JSONResponse
                return JSONResponse(status_code=403, content={'detail': 'External integrations are disabled in isolated review'})
            return await call_next(request)

        app.add_middleware(SerializeReviewRequests)
        badge_count = 0
        with database.session_factory() as db:
            child_id = REVIEW_CHILDREN[1]['id']
            badge_count = db.scalar(select(func.count()).select_from(PlayerBadge).where(
                PlayerBadge.player_id == child_id)) or 0
        if bootstrap_review_store and badge_count < 70:
            from .isolated_test_server import _seed_reward_review_profile
            _seed_reward_review_profile(app)
        return app
    except Exception:
        engine.dispose()
        raise


def main() -> None:
    parser = argparse.ArgumentParser(description='Persistent file-backed PIKIPICK local review server')
    parser.add_argument('--port', type=int, choices=(8016,), default=8016)
    args = parser.parse_args()
    import uvicorn
    print('LOCAL REVIEW: synthetic records in persistent workspace SQLite, 127.0.0.1:8016', flush=True)
    uvicorn.run(build_app(), host='127.0.0.1', port=args.port, workers=1)


if __name__ == '__main__':
    main()
