"""Explicit, additive migrations. No DROP, TRUNCATE, DELETE or data updates."""
import argparse
import hashlib
import json
import logging
import os
import sys
from contextlib import nullcontext
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import Boolean, Column, DateTime, Integer, JSON, MetaData, String, Table, func, inspect, select, text
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.exc import SQLAlchemyError

from .database import Database, failure_category, log_failure
from .models import Activity, ActivityVersion, Base, InstitutionBase, ManagerHomeBase, TeacherBase, utcnow
from .reward_models import RewardBase, BadgeDefinition, ThemeUnlockRule
from .reward_policy import PROPOSED_THEME_REQUIREMENTS, THEMES
from .reward_rules import BADGE_RULES
from .settings import BACKEND_DIR, ConfigurationError, Settings, _same_instance, _tidb_prefix
from dotenv import dotenv_values

REVISION = "0001_initial_activities"
TEACHER_LMS_REVISION = "0002_teacher_lms"
INSTITUTION_SESSIONS_REVISION = "0003_institution_sessions"
MANAGER_HOME_ACCESS_REVISION = "0004_manager_home_access"
REWARDS_REVISION = "0005_rewards_and_theme_unlocks"
journal = Table("schema_migrations", MetaData(),
                Column("version", String(64), primary_key=True),
                Column("schema_hash", String(64), nullable=False),
                Column("applied_at", DateTime, nullable=False))

PRODUCTION_BOOTSTRAP_APPROVAL = "PIKIPICK_INITIAL_PRODUCTION_BOOTSTRAP_APPROVED"
PRODUCTION_BOOTSTRAP_TARGET = "PIKIPICK_INITIAL_PRODUCTION_BOOTSTRAP_TARGET"
PRODUCTION_BOOTSTRAP_CONFIRMATION = "PIKIPICK_INITIAL_PRODUCTION_BOOTSTRAP_CONFIRMATION"
PRODUCTION_BOOTSTRAP_RESUME = "PIKIPICK_INITIAL_PRODUCTION_BOOTSTRAP_RESUME"
_approved_bootstrap_target: str | None = None


class SchemaConflict(Exception):
    pass


def _bootstrap_target(engine: Engine) -> str:
    return f"{(engine.url.host or '').rstrip('.').lower()}:{engine.url.port or ''}/{engine.url.database or ''}/{engine.url.username or ''}"


def _production_bootstrap_is_approved(engine: Engine) -> bool:
    """Allow one explicit, empty-database bootstrap in this process only."""
    global _approved_bootstrap_target
    target = _bootstrap_target(engine)
    if _approved_bootstrap_target == target:
        return True
    existing = set(inspect(engine).get_table_names())
    known = {journal.name}
    for metadata in (Base.metadata, TeacherBase.metadata, InstitutionBase.metadata,
                     ManagerHomeBase.metadata, RewardBase.metadata):
        known.update(metadata.tables)
    seed_tables = {journal.name, 'activities', 'activity_versions',
                   'badge_definitions', 'theme_unlock_rules'}
    safe_resume = False
    if existing and os.getenv(PRODUCTION_BOOTSTRAP_RESUME) == '1' and existing <= known:
        with engine.connect() as connection:
            safe_resume = all(
                not connection.execute(text(f"SELECT 1 FROM {table} LIMIT 1")).first()
                for table in existing - seed_tables
            )
    if (os.getenv('PIKIPICK_ENV', '').strip().lower() != 'production'
            or os.getenv('DB_TARGET_ENV', '').strip().lower() != 'production'
            or os.getenv(PRODUCTION_BOOTSTRAP_APPROVAL) != '1'
            or os.getenv(PRODUCTION_BOOTSTRAP_CONFIRMATION) != 'CREATE_EMPTY_PIKIPICK_PRODUCTION_DB'
            or os.getenv(PRODUCTION_BOOTSTRAP_TARGET) != target
            or (engine.url.database or '').strip() != 'pikipick'
            or (existing and not safe_resume)):
        return False
    _approved_bootstrap_target = target
    return True


def refuse_production_mutation(engine: Engine):
    """Block this module's DDL/seeds; DB privileges remain the primary boundary."""
    profile = os.getenv('PIKIPICK_ENV', '').strip().lower()
    if (profile == 'production' or getattr(engine, '_pikipick_profile', None) == 'production'
            or os.getenv('DB_TARGET_ENV', '').strip().lower() == 'production'):
        if _production_bootstrap_is_approved(engine):
            return
        raise ConfigurationError('Production migration and seed operations are disabled')
    if profile == 'test' or getattr(engine, '_pikipick_profile', None) == 'test':
        if profile != 'test' or os.getenv('PIKIPICK_TEST_ALLOW_MIGRATIONS') != '1':
            raise ConfigurationError('Test migrations require explicit authorization')
        settings = Settings.from_env()
        if settings.profile != 'test' or (engine.url.host or '').lower() != settings.db_host.lower() or engine.url.port != settings.db_port or engine.url.database != settings.db_name or engine.url.username != settings.db_user:
            raise ConfigurationError('Test migration target does not match verified configuration')
        return
    prod_file = BACKEND_DIR / '.env.production'
    prod = dotenv_values(prod_file, interpolate=False) if prod_file.is_file() else {}
    production_hosts = {str(prod.get(k) or '').strip().rstrip('.').lower() for k in ('DB_EXPECTED_HOST', 'DB_HOST')} - {''}
    if os.getenv('DB_TARGET_ENV', '').strip().lower() == 'production':
        production_hosts.update({os.getenv(k, '').strip().rstrip('.').lower() for k in ('DB_EXPECTED_HOST', 'DB_HOST')} - {''})
    target_host = (engine.url.host or '').strip().rstrip('.').lower()
    if target_host and target_host in production_hosts:
        # Shared TiDB gateways require independently verified production and
        # configured development instance identities; unknown targets fail closed.
        prod_prefix = _tidb_prefix(prod.get('DB_USER'))
        expected = str(prod.get('DB_EXPECTED_INSTANCE_PREFIX') or '').strip()
        dev_file = BACKEND_DIR / '.env'
        dev = dotenv_values(dev_file, interpolate=False) if dev_file.is_file() else {}
        dev_host = str(dev.get('DB_HOST') or '').strip().rstrip('.').lower()
        dev_prefix = _tidb_prefix(dev.get('DB_USER'))
        target_prefix = _tidb_prefix(engine.url.username)
        if not (target_host.endswith('.tidbcloud.com') and expected and
                prod_prefix == expected and dev_host == target_host and dev_prefix and
                target_prefix == dev_prefix and dev_prefix != expected):
            raise ConfigurationError('Migration target matches configured production host or is ambiguous')
    elif target_host and any(_same_instance(target_host, engine.url.username, h, prod.get('DB_USER')) for h in production_hosts):
        raise ConfigurationError('Migration target matches configured production instance')


def schema_fingerprint(metadata=Base.metadata):
    shape = {}
    for table in metadata.sorted_tables:
        shape[table.name] = {
            "columns": [(c.name, c.type._type_affinity.__name__, getattr(c.type, "length", None), c.nullable, c.primary_key) for c in table.columns],
            "unique": sorted(tuple(c.name for c in item.columns) for item in table.constraints if item.__class__.__name__ == "UniqueConstraint"),
            "indexes": sorted((item.name, tuple(c.name for c in item.columns)) for item in table.indexes),
            "foreign_keys": sorted((c.name, fk.target_fullname) for c in table.columns for fk in c.foreign_keys),
            "checks": sorted(str(item.sqltext) for item in table.constraints if item.__class__.__name__ == "CheckConstraint"),
        }
    return hashlib.sha256(json.dumps(shape, sort_keys=True).encode()).hexdigest()


def teacher_lms_tables():
    """Return the three tables owned by revision 0002.

    TeacherBase has a small ``players`` placeholder only to resolve a foreign
    key across metadata collections.  The actual players table is owned and
    validated by Base, so it is deliberately excluded here.
    """
    return [table for table in TeacherBase.metadata.sorted_tables if table.name != "players"]


def institution_tables():
    return [table for table in InstitutionBase.metadata.sorted_tables
            if table.name not in {"players", "teacher_accounts", "play_sessions"}]


def manager_home_tables():
    return [table for table in ManagerHomeBase.metadata.sorted_tables
            if table.name not in {"players", "teacher_accounts"}]


def reward_tables():
    return [table for table in RewardBase.metadata.sorted_tables
            if table.name not in {"players", "play_sessions"}]


def inventory(engine: Engine):
    inspector = inspect(engine)
    return {table: [column["name"] for column in inspector.get_columns(table)]
            for table in inspector.get_table_names()}


def assert_compatible(engine: Engine):
    """Refuse collisions before any DDL; never rewrite an existing table."""
    inspector = inspect(engine)
    existing = set(inspector.get_table_names())
    for table in [journal, *Base.metadata.sorted_tables, *teacher_lms_tables(), *institution_tables(), *manager_home_tables(), *reward_tables()]:
        if table.name not in existing:
            continue
        columns = {c["name"]: c for c in inspector.get_columns(table.name)}
        if set(columns) != set(table.columns.keys()):
            raise SchemaConflict(f"Existing table {table.name} has a different set of columns")
        for expected in table.columns:
            actual = columns.get(expected.name)
            boolean_as_integer = isinstance(expected.type, Boolean) and actual is not None and isinstance(actual["type"], Integer)
            # MariaDB reflects its JSON alias as LONGTEXT. The CREATE TABLE
            # statement still retains the JSON validity constraint, so accept
            # that documented reflection difference only in a local restore.
            json_as_text = isinstance(expected.type, JSON) and actual is not None and type(actual["type"]).__name__ in {"LONGTEXT", "TEXT"}
            if actual is None or (actual["type"]._type_affinity is not expected.type._type_affinity and not boolean_as_integer and not json_as_text):
                raise SchemaConflict(f"Existing table {table.name} has incompatible column {expected.name}")
            if isinstance(expected.type, String) and actual["type"].length != expected.type.length:
                raise SchemaConflict(f"Existing table {table.name} has incompatible length for {expected.name}")
            if not expected.nullable and actual.get("nullable"):
                raise SchemaConflict(f"Existing table {table.name} permits NULL for {expected.name}")
        pk = set(inspector.get_pk_constraint(table.name).get("constrained_columns") or [])
        if pk != {c.name for c in table.primary_key}:
            raise SchemaConflict(f"Existing table {table.name} has an incompatible primary key")
        actual_unique = {tuple(item["column_names"]) for item in inspector.get_unique_constraints(table.name)}
        actual_unique |= {tuple(item["column_names"]) for item in inspector.get_indexes(table.name) if item.get("unique")}
        for constraint in table.constraints:
            if constraint.__class__.__name__ == "UniqueConstraint" and tuple(c.name for c in constraint.columns) not in actual_unique:
                raise SchemaConflict(f"Existing table {table.name} is missing unique constraint {constraint.name or 'unique'}")
        actual_indexes = {tuple(item["column_names"]) for item in inspector.get_indexes(table.name)}
        for index in table.indexes:
            if tuple(c.name for c in index.columns) not in actual_indexes:
                raise SchemaConflict(f"Existing table {table.name} is missing index {index.name}")
        actual_fks = {(tuple(fk["constrained_columns"]), fk["referred_table"], tuple(fk["referred_columns"]))
                      for fk in inspector.get_foreign_keys(table.name)}
        for fk in table.foreign_key_constraints:
            signature = (tuple(c.name for c in fk.columns), list(fk.elements)[0].column.table.name,
                         tuple(item.column.name for item in fk.elements))
            if signature not in actual_fks:
                raise SchemaConflict(f"Existing table {table.name} has an incompatible foreign key")
    return existing


def recorded_revisions(engine: Engine, existing: set[str]):
    if journal.name not in existing:
        return {}
    with engine.connect() as connection:
        return {row.version: row.schema_hash
                for row in connection.execute(select(journal.c.version, journal.c.schema_hash))}


def assert_revision_matches_tables(engine: Engine, existing: set[str], *, allow_existing_rewards: bool = False):
    """Stop on interrupted 0002 DDL instead of letting ``checkfirst`` hide it.

    MySQL-compatible DDL can commit each table independently. A failure might
    therefore leave only part of the LMS schema created. That state requires
    operator inspection; this migration never deletes or repairs it implicitly.
    """
    revisions = recorded_revisions(engine, existing)
    if set(revisions) - {REVISION, TEACHER_LMS_REVISION, INSTITUTION_SESSIONS_REVISION, MANAGER_HOME_ACCESS_REVISION, REWARDS_REVISION}:
        raise SchemaConflict("Unknown migration revision; do not apply older code to this database")

    teacher_hash = schema_fingerprint(TeacherBase.metadata)
    if TEACHER_LMS_REVISION in revisions and revisions[TEACHER_LMS_REVISION] != teacher_hash:
        raise SchemaConflict("Teacher LMS schema changed without a new migration revision")

    expected_lms = {table.name for table in teacher_lms_tables()}
    actual_lms = expected_lms & existing
    revision_recorded = TEACHER_LMS_REVISION in revisions
    if revision_recorded and actual_lms != expected_lms:
        missing = ", ".join(sorted(expected_lms - actual_lms))
        raise SchemaConflict(f"Teacher LMS revision is recorded but required tables are missing: {missing}")
    if not revision_recorded and actual_lms:
        found = ", ".join(sorted(actual_lms))
        raise SchemaConflict(f"Teacher LMS tables exist without revision {TEACHER_LMS_REVISION}: {found}")

    institution_hash = schema_fingerprint(InstitutionBase.metadata)
    expected_institution = {table.name for table in institution_tables()}
    actual_institution = expected_institution & existing
    institution_recorded = INSTITUTION_SESSIONS_REVISION in revisions
    if institution_recorded and revisions[INSTITUTION_SESSIONS_REVISION] != institution_hash:
        raise SchemaConflict("Institution session schema changed without a new migration revision")
    if institution_recorded and actual_institution != expected_institution:
        missing = ", ".join(sorted(expected_institution - actual_institution))
        raise SchemaConflict(f"Institution session revision is recorded but required tables are missing: {missing}")
    if not institution_recorded and actual_institution:
        found = ", ".join(sorted(actual_institution))
        raise SchemaConflict(f"Institution session tables exist without revision {INSTITUTION_SESSIONS_REVISION}: {found}")
    manager_home_hash = schema_fingerprint(ManagerHomeBase.metadata)
    expected_manager_home = {table.name for table in manager_home_tables()}
    actual_manager_home = expected_manager_home & existing
    manager_home_recorded = MANAGER_HOME_ACCESS_REVISION in revisions
    if manager_home_recorded and revisions[MANAGER_HOME_ACCESS_REVISION] != manager_home_hash:
        raise SchemaConflict("Manager HOME schema changed without a new migration revision")
    if manager_home_recorded and actual_manager_home != expected_manager_home:
        missing = ", ".join(sorted(expected_manager_home - actual_manager_home))
        raise SchemaConflict(f"Manager HOME revision is recorded but required tables are missing: {missing}")
    if not manager_home_recorded and actual_manager_home:
        found = ", ".join(sorted(actual_manager_home))
        raise SchemaConflict(f"Manager HOME tables exist without revision {MANAGER_HOME_ACCESS_REVISION}: {found}")
    reward_hash = schema_fingerprint(RewardBase.metadata)
    expected_rewards = {table.name for table in reward_tables()}
    actual_rewards = expected_rewards & existing
    rewards_recorded = REWARDS_REVISION in revisions
    if rewards_recorded and revisions[REWARDS_REVISION] != reward_hash:
        raise SchemaConflict("Reward schema changed without a new migration revision")
    if rewards_recorded and actual_rewards != expected_rewards:
        missing = ", ".join(sorted(expected_rewards - actual_rewards))
        raise SchemaConflict(f"Reward revision is recorded but required tables are missing: {missing}")
    if allow_existing_rewards and not rewards_recorded and actual_rewards and actual_rewards != expected_rewards:
        found = ", ".join(sorted(actual_rewards))
        raise SchemaConflict(f"Reward tables exist without revision {REWARDS_REVISION}: {found}")
    return revisions, teacher_hash, institution_hash, manager_home_hash, reward_hash


def apply_migrations(engine: Engine, *, include_lms: bool = False,
                     include_manager_home: bool = False,
                     include_legacy_institution: bool = False,
                     include_rewards: bool = False):
    """Apply only core tables by default.

    Optional LMS revisions require an explicit caller decision. The legacy
    institution schema is never selected merely because the LMS is selected.
    """
    refuse_production_mutation(engine)
    if include_manager_home:
        include_lms = True
    existing = assert_compatible(engine)
    revisions, teacher_hash, institution_hash, manager_home_hash, reward_hash = assert_revision_matches_tables(
        engine, existing, allow_existing_rewards=include_rewards
    )
    # checkfirst와 검증을 함께 사용해 일부만 반영된 MySQL DDL 이후에도 안전하게 다시 실행할 수 있다.
    journal.create(engine, checkfirst=True)
    fingerprint = schema_fingerprint()
    if REVISION in revisions and revisions[REVISION] != fingerprint:
        raise SchemaConflict("Schema models changed without a new migration revision")
    for table in Base.metadata.sorted_tables:
        table.create(engine, checkfirst=True)
    if include_lms:
        TeacherBase.metadata.create_all(engine, checkfirst=True)
    if include_legacy_institution:
        InstitutionBase.metadata.create_all(engine, checkfirst=True)
    if include_manager_home:
        ManagerHomeBase.metadata.create_all(engine, checkfirst=True)
    if include_rewards:
        RewardBase.metadata.create_all(engine, checkfirst=True)
    with engine.begin() as connection:
        if REVISION not in revisions:
            connection.execute(journal.insert().values(version=REVISION, schema_hash=fingerprint, applied_at=utcnow()))
        if include_lms and TEACHER_LMS_REVISION not in revisions:
            connection.execute(journal.insert().values(version=TEACHER_LMS_REVISION, schema_hash=teacher_hash, applied_at=utcnow()))
        if include_legacy_institution and INSTITUTION_SESSIONS_REVISION not in revisions:
            connection.execute(journal.insert().values(version=INSTITUTION_SESSIONS_REVISION, schema_hash=institution_hash, applied_at=utcnow()))
        if include_manager_home and MANAGER_HOME_ACCESS_REVISION not in revisions:
            connection.execute(journal.insert().values(version=MANAGER_HOME_ACCESS_REVISION, schema_hash=manager_home_hash, applied_at=utcnow()))
        if include_rewards and REWARDS_REVISION not in revisions:
            connection.execute(journal.insert().values(version=REWARDS_REVISION, schema_hash=reward_hash, applied_at=utcnow()))
    selected_tables = set(Base.metadata.tables)
    if include_lms: selected_tables |= set(TeacherBase.metadata.tables)
    if include_legacy_institution: selected_tables |= set(InstitutionBase.metadata.tables)
    if include_manager_home: selected_tables |= set(ManagerHomeBase.metadata.tables)
    if include_rewards: selected_tables |= {table.name for table in reward_tables()}
    return {"created_tables": sorted(selected_tables - existing),
            "included": {"lms": include_lms, "manager_home": include_manager_home,
                         "legacy_institution": include_legacy_institution,
                         **({"rewards": True} if include_rewards else {})}}


def seed_activities(engine: Engine):
    """Insert only absent natural keys, preserving every existing title/config."""
    refuse_production_mutation(engine)
    with engine.begin() as connection:
        activity_id = connection.execute(select(Activity.id).where(Activity.slug == "rock-paper-scissors")).scalar_one_or_none()
        if activity_id is None:
            activity_id = str(uuid5(NAMESPACE_URL, "pikipick/activity/rock-paper-scissors"))
            connection.execute(Activity.__table__.insert().values(
                id=activity_id, slug="rock-paper-scissors", title="피키와 가위바위보",
                description="이기기·지기·비기기 놀이", is_active=True, created_at=utcnow()))
        version_id = connection.execute(select(ActivityVersion.id).where(
            ActivityVersion.activity_id == activity_id, ActivityVersion.version == "1.0.0")).scalar_one_or_none()
        if version_id is None:
            connection.execute(ActivityVersion.__table__.insert().values(
                id=str(uuid5(NAMESPACE_URL, "pikipick/rock-paper-scissors/1.0.0")),
                activity_id=activity_id, version="1.0.0", is_active=True, created_at=utcnow(),
                config={"modes": ["WIN", "LOSE", "DRAW"],
                        "event_types": ["round_result", "session_ended"], "details_schema_version": 1}))


def seed_learning_activities(engine: Engine, *, activate: bool = False):
    """Add learning contracts and activate existing rows only when requested."""
    refuse_production_mutation(engine)
    contracts = {
        "muk-jji-ppa": ("묵찌빠", "ATTACK"),
        "finger-count": ("수 세기 놀이", "COUNT"),
        "number-play": ("숫자 놀이", "ADD"),
        "pattern-order": ("패턴·순서 놀이", "PATTERN"),
    }
    with engine.begin() as connection:
        for slug, (title, mode) in contracts.items():
            activity_id = connection.execute(select(Activity.id).where(Activity.slug == slug)).scalar_one_or_none()
            if activity_id is None:
                activity_id = str(uuid5(NAMESPACE_URL, f"pikipick/activity/{slug}"))
                connection.execute(Activity.__table__.insert().values(
                    id=activity_id, slug=slug, title=title, description="서버 검증 학습 놀이",
                    is_active=activate, created_at=utcnow()))
            version_id = connection.execute(select(ActivityVersion.id).where(
                ActivityVersion.activity_id == activity_id, ActivityVersion.version == "1.0.0")).scalar_one_or_none()
            if version_id is None:
                connection.execute(ActivityVersion.__table__.insert().values(
                    id=str(uuid5(NAMESPACE_URL, f"pikipick/{slug}/1.0.0")),
                    activity_id=activity_id, version="1.0.0", is_active=activate,
                    created_at=utcnow(), config={"modes": [mode],
                        "event_types": ["round_result", "session_ended"], "details_schema_version": 1}))
            elif activate:
                connection.execute(Activity.__table__.update()
                    .where(Activity.id == activity_id)
                    .values(is_active=True))
                connection.execute(ActivityVersion.__table__.update()
                    .where(ActivityVersion.id == version_id)
                    .values(is_active=True))


def seed_reward_catalog(
    engine: Engine,
    *,
    activate: bool = False,
    approve_badge_catalog: bool = False,
    approved_badge_slugs: set[str] | None = None,
    theme_requirements: dict[str, int] | None = None,
    approve_theme_policy: bool = False,
    activate_themes: bool = False,
    connection: Connection | None = None,
):
    """Seed only artwork-mapped definitions; policy changes require explicit review flags."""
    refuse_production_mutation(connection.engine if connection is not None else engine)
    from .reward_catalog_preflight import ROOT as PROJECT_ROOT, read_frontend_catalog

    if activate and (not approve_badge_catalog or approved_badge_slugs is None):
        raise ValueError("Activating badge rules requires catalogue approval and an explicit approved slug list")
    if activate_themes and (not approve_theme_policy or theme_requirements is None):
        raise ValueError("Theme activation requires approved, complete thresholds")
    if theme_requirements is not None:
        if not approve_theme_policy:
            raise ValueError("Theme threshold changes require --approve-theme-policy")
        expected_slugs = {theme.slug for theme in THEMES}
        if set(theme_requirements) != expected_slugs:
            raise ValueError("Theme thresholds must specify all five theme slugs")
        if theme_requirements.get("sprout-hill") != 4:
            raise ValueError("The approved sprout-hill threshold must be four badges")
        if any(type(value) is not int or value < 0 or value > 70 for value in theme_requirements.values()):
            raise ValueError("Theme thresholds must be integers from 0 through 70")

    artwork = read_frontend_catalog()
    rules = {rule.slug: rule for rule in BADGE_RULES}
    if len(artwork) != 70 or len({entry.slug for entry in artwork}) != 70:
        raise ValueError("The reviewed artwork catalog must contain 70 unique slugs")
    if any(entry.slug not in rules or not (PROJECT_ROOT / entry.image_path).is_file() for entry in artwork):
        raise ValueError("Artwork/rule/image mapping is incomplete; seed aborted")
    seedable_active_slugs = {
        entry.slug for entry in artwork if rules[entry.slug].active
    }
    if approved_badge_slugs is not None and not approved_badge_slugs <= seedable_active_slugs:
        raise ValueError("Approved badge slugs must be artwork-mapped and backed by active server rules")

    transaction = engine.begin() if connection is None else nullcontext(connection)
    with transaction as connection:
        for entry in artwork:
            rule = rules[entry.slug]
            expected_id = str(uuid5(NAMESPACE_URL, f"pikipick:badge:{entry.slug}"))
            candidate_active = bool(activate and entry.slug in (approved_badge_slugs or set()))
            existing = connection.execute(
                select(BadgeDefinition.__table__).where(BadgeDefinition.slug == entry.slug)
            ).mappings().one_or_none()
            if existing is None:
                connection.execute(BadgeDefinition.__table__.insert().values(
                    id=expected_id, slug=entry.slug, title=entry.name, description=None,
                    category=rule.category, criteria=rule.criteria,
                    is_active=candidate_active, created_at=utcnow()))
                continue
            if (existing["id"] != expected_id or existing["title"] != entry.name
                    or existing["category"] != rule.category or existing["criteria"] != rule.criteria):
                raise ValueError(f"Existing badge definition conflicts with reviewed seed: {entry.slug}")
            if candidate_active and not existing["is_active"]:
                connection.execute(BadgeDefinition.__table__.update()
                    .where(BadgeDefinition.id == existing["id"])
                    .values(is_active=True))

        if theme_requirements is not None:
            for order, theme in enumerate(THEMES, start=1):
                existing = connection.execute(
                    select(ThemeUnlockRule.__table__).where(ThemeUnlockRule.theme_slug == theme.slug)
                ).mappings().one_or_none()
                if existing is None:
                    connection.execute(ThemeUnlockRule.__table__.insert().values(
                        id=str(uuid5(NAMESPACE_URL, f"pikipick/theme/{theme.slug}")),
                        theme_slug=theme.slug, theme_name=theme.title, theme_order=order,
                        required_badges=theme_requirements[theme.slug],
                        is_active=activate_themes, created_at=utcnow()))
                else:
                    values = {"required_badges": theme_requirements[theme.slug]}
                    if activate_themes:
                        values["is_active"] = True
                    connection.execute(ThemeUnlockRule.__table__.update()
                        .where(ThemeUnlockRule.id == existing["id"])
                        .values(**values))


def seed_expression_activity(engine: Engine, *, activate: bool = False, connection: Connection | None = None):
    """Insert the shared creative-session contract without touching existing versions."""
    refuse_production_mutation(connection.engine if connection is not None else engine)
    config = {"modes": ["CREATE"], "event_types": [
        "creative_activity_started", "creative_work_saved",
        "creative_work_completed", "session_ended"], "details_schema_version": 1}
    transaction = engine.begin() if connection is None else nullcontext(connection)
    with transaction as connection:
        activity_id = connection.execute(select(Activity.id).where(
            Activity.slug == "imagination-expression")).scalar_one_or_none()
        if activity_id is None:
            activity_id = str(uuid5(NAMESPACE_URL, "pikipick/activity/imagination-expression"))
            connection.execute(Activity.__table__.insert().values(
                id=activity_id, slug="imagination-expression",
                title="\uC0C1\uC0C1\uD45C\uD604\uB180\uC774",
                description="\uC5EC\uC12F \uAC00\uC9C0 \uCC3D\uC791 \uD65C\uB3D9",
                is_active=activate, created_at=utcnow()))
        version = connection.execute(select(ActivityVersion.__table__).where(
            ActivityVersion.activity_id == activity_id,
            ActivityVersion.version == "1.0.0")).mappings().one_or_none()
        if version is None:
            connection.execute(ActivityVersion.__table__.insert().values(
                id=str(uuid5(NAMESPACE_URL, "pikipick/imagination-expression/1.0.0")),
                activity_id=activity_id, version="1.0.0", is_active=activate,
                created_at=utcnow(), config=config))
        elif version["config"] != config:
            raise ValueError("Existing imagination-expression event contract conflicts with seed")
        elif activate and not version["is_active"]:
            connection.execute(ActivityVersion.__table__.update()
                .where(ActivityVersion.id == version["id"]).values(is_active=True))
        if activate:
            connection.execute(Activity.__table__.update()
                .where(Activity.id == activity_id).values(is_active=True))


def reward_table_counts(engine: Engine) -> dict[str, int]:
    names = ("badge_definitions", "player_badges", "theme_unlock_rules", "player_theme_unlocks")
    with engine.connect() as connection:
        return {name: int(connection.scalar(select(func.count()).select_from(RewardBase.metadata.tables[name])) or 0)
                for name in names}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["inspect", "apply", "seed-rewards"])
    parser.add_argument("--include-lms", action="store_true", help="apply 0002 account/assignment tables")
    parser.add_argument("--include-manager-home", action="store_true", help="apply 0004 approved HOME access tables")
    parser.add_argument("--include-legacy-institution", action="store_true", help="apply legacy 0003 institution tables")
    parser.add_argument("--include-rewards", action="store_true", help="apply additive badge/theme tables; never selected implicitly")
    parser.add_argument("--include-expression", action="store_true", help="seed the shared imagination-expression activity contract")
    parser.add_argument("--activate-learning", action="store_true", help="seed absent learning activities as active after review")
    parser.add_argument("--activate-rewards", action="store_true", help="activate eligible badge definitions after explicit approval")
    parser.add_argument("--approve-badge-catalog", action="store_true", help="confirm the reviewed 70-artwork badge manifest")
    parser.add_argument("--approved-badge-slugs", help="JSON array of individually reviewed badge rule slugs to activate")
    parser.add_argument("--theme-requirements", help="JSON object of all five approved theme slug to badge-count values")
    parser.add_argument("--approve-theme-policy", action="store_true", help="confirm the complete theme threshold policy")
    parser.add_argument("--activate-themes", action="store_true", help="activate the explicitly approved theme policy")
    parser.add_argument("--activate-expression", action="store_true", help="activate the expression activity session contract")
    args = parser.parse_args()
    if (args.command in {'apply', 'seed-rewards'}
            and os.getenv('PIKIPICK_ENV', '').strip().lower() == 'production'
            and os.getenv(PRODUCTION_BOOTSTRAP_APPROVAL) != '1'):
        print('PRODUCTION_WRITE_BLOCKED: migration and seed commands are disabled')
        return 2
    # Validate every approval-dependent argument before DB connection, DDL, or writes.
    if args.activate_expression and not args.include_expression:
        parser.error("--activate-expression requires --include-expression")
    approved_badge_slugs = None
    if args.approved_badge_slugs:
        try:
            parsed_slugs = json.loads(args.approved_badge_slugs)
        except json.JSONDecodeError as error:
            parser.error(f"--approved-badge-slugs must be valid JSON: {error.msg}")
        if (not isinstance(parsed_slugs, list) or any(not isinstance(slug, str) for slug in parsed_slugs)
                or len(set(parsed_slugs)) != len(parsed_slugs)):
            parser.error("--approved-badge-slugs must be a JSON array of unique strings")
        approved_badge_slugs = set(parsed_slugs)
    if args.activate_rewards and (not args.approve_badge_catalog or approved_badge_slugs is None):
        parser.error("--activate-rewards requires --approve-badge-catalog and --approved-badge-slugs")
    if approved_badge_slugs is not None:
        from .reward_catalog_preflight import read_frontend_catalog
        seedable = {entry.slug for entry in read_frontend_catalog()
                    if entry.slug in {rule.slug for rule in BADGE_RULES if rule.active}}
        if not approved_badge_slugs <= seedable:
            parser.error("--approved-badge-slugs contains rules without an active image-mapped server condition")
    if args.theme_requirements and not args.approve_theme_policy:
        parser.error("--theme-requirements requires --approve-theme-policy")
    if args.activate_themes and (not args.approve_theme_policy or not args.theme_requirements):
        parser.error("--activate-themes requires --approve-theme-policy and --theme-requirements")
    if args.approve_theme_policy and not args.theme_requirements:
        parser.error("--approve-theme-policy requires --theme-requirements")
    thresholds = None
    if args.theme_requirements:
        try:
            thresholds = json.loads(args.theme_requirements)
        except json.JSONDecodeError as error:
            parser.error(f"--theme-requirements must be valid JSON: {error.msg}")
        expected = {theme.slug for theme in THEMES}
        if (not isinstance(thresholds, dict) or set(thresholds) != expected
                or thresholds.get("sprout-hill") != 4
                or any(type(value) is not int or value < 0 or value > 70 for value in thresholds.values())):
            parser.error("--theme-requirements must contain all five approved slugs, use sprout-hill=4, and counts 0..70")
    database = Database()
    try:
        database.check_connection()
        engine = database.require_engine()
        print("Existing tables and column names:", inventory(engine))
        if args.command == "seed-rewards":
            existing_tables = set(inspect(engine).get_table_names())
            required_tables = {"badge_definitions", "player_badges", "theme_unlock_rules", "player_theme_unlocks"}
            missing_tables = sorted(required_tables - existing_tables)
            if missing_tables:
                print("REWARD_SCHEMA_MISSING:", ",".join(missing_tables), "(no DDL was run)")
                return 2
            before = reward_table_counts(engine)
            with engine.begin() as seed_connection:
                seed_reward_catalog(engine, activate=args.activate_rewards,
                                    approve_badge_catalog=args.approve_badge_catalog,
                                    approved_badge_slugs=approved_badge_slugs,
                                    theme_requirements=thresholds,
                                    approve_theme_policy=args.approve_theme_policy,
                                    activate_themes=args.activate_themes,
                                    connection=seed_connection)
                if args.include_expression:
                    seed_expression_activity(engine, activate=args.activate_expression,
                                             connection=seed_connection)
            after = reward_table_counts(engine)
            print("REWARD_SEED_COUNTS:", json.dumps({"before": before, "after": after}, sort_keys=True))
            print("Reward seed committed in one transaction; player badge/unlock records are unchanged.")
            return 0
        if args.command == "apply":
            print(apply_migrations(engine, include_lms=args.include_lms,
                                   include_manager_home=args.include_manager_home,
                                   include_legacy_institution=args.include_legacy_institution,
                                   include_rewards=args.include_rewards))
            seed_activities(engine)
            seed_learning_activities(engine, activate=args.activate_learning)
            if args.include_rewards:
                with engine.begin() as seed_connection:
                    seed_reward_catalog(engine, activate=args.activate_rewards,
                                        approve_badge_catalog=args.approve_badge_catalog,
                                        approved_badge_slugs=approved_badge_slugs,
                                        theme_requirements=thresholds,
                                        approve_theme_policy=args.approve_theme_policy,
                                        activate_themes=args.activate_themes,
                                        connection=seed_connection)
                    if args.include_expression:
                        seed_expression_activity(engine, activate=args.activate_expression,
                                                 connection=seed_connection)
            elif args.include_expression:
                seed_expression_activity(engine, activate=args.activate_expression)
            print("Missing activity/version seeds inserted; existing data preserved.")
        return 0
    except SchemaConflict as error:
        print("SCHEMA_CONFLICT:", error)
        return 2
    except ValueError as error:
        print("SEED_REJECTED:", error)
        return 2
    except (ConfigurationError, SQLAlchemyError, OSError) as error:
        log_failure(error)
        print("DB_NOT_READY:", failure_category(error))
        return 2
    finally:
        database.close()


if __name__ == "__main__":
    sys.exit(main())
