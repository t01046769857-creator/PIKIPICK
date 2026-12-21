"""Experimental daily-play schema, applicable only to disposable in-memory SQLite.

This is not a production migration. Existing metadata and migration fingerprints
are untouched. The normal production migration guard remains in force.
"""
from sqlalchemy import (CheckConstraint, Column, Date, DateTime, ForeignKey, Integer,
                        JSON, MetaData, String, Table, UniqueConstraint)
from sqlalchemy.engine import Engine

metadata = MetaData()
Table('players', metadata, Column('id', String(36), primary_key=True))
Table('teacher_accounts', metadata, Column('id', String(36), primary_key=True))
Table('activity_versions', metadata, Column('id', String(36), primary_key=True))
Table('play_sessions', metadata, Column('id', String(36), primary_key=True))

plans = Table('daily_play_plans', metadata,
    Column('id', String(36), primary_key=True),
    Column('player_id', String(36), ForeignKey('players.id'), nullable=False),
    Column('teacher_id', String(36), ForeignKey('teacher_accounts.id'), nullable=False),
    Column('local_date', Date, nullable=False),
    Column('allowed_activity_version_ids', JSON, nullable=False),
    Column('max_child_added', Integer, nullable=False),
    Column('version', Integer, nullable=False, default=1),
    Column('created_at', DateTime, nullable=False),
    UniqueConstraint('player_id', 'local_date', name='uq_daily_plan_child_date'),
    CheckConstraint('max_child_added >= 0 AND version > 0', name='ck_daily_plan_max_added'))

items = Table('daily_play_items', metadata,
    Column('id', String(36), primary_key=True),
    Column('plan_id', String(36), ForeignKey('daily_play_plans.id'), nullable=False),
    Column('plan_version', Integer, nullable=False, default=1),
    Column('activity_version_id', String(36), ForeignKey('activity_versions.id'), nullable=False),
    Column('position', Integer, nullable=False),
    Column('origin', String(20), nullable=False),
    Column('level', Integer, nullable=False),
    Column('review_rounds', Integer, nullable=False),
    Column('status', String(20), nullable=False),
    Column('session_id', String(36), ForeignKey('play_sessions.id'), nullable=True),
    UniqueConstraint('plan_id', 'plan_version', 'position', name='uq_daily_plan_item_position'),
    CheckConstraint("origin IN ('teacher_planned', 'child_added', 'free_play')", name='ck_daily_item_origin'),
    CheckConstraint("status IN ('pending', 'in_progress', 'completed', 'paused', 'cancelled')", name='ck_daily_item_status'),
    CheckConstraint('position >= 0 AND plan_version > 0 AND level > 0 AND review_rounds > 0', name='ck_daily_item_review_values'))

# An item can span multiple existing sessions after a pause. Never overwrite the
# earlier association or duplicate the underlying play/session records.
item_sessions = Table('daily_item_sessions', metadata,
    Column('item_id', String(36), ForeignKey('daily_play_items.id'), primary_key=True),
    Column('session_id', String(36), ForeignKey('play_sessions.id'), primary_key=True),
    UniqueConstraint('session_id', name='uq_daily_item_session'))

participation_days = Table('daily_participation_days', metadata,
    Column('player_id', String(36), ForeignKey('players.id'), primary_key=True),
    Column('local_date', Date, primary_key=True),
    Column('source_session_id', String(36), ForeignKey('play_sessions.id'), nullable=False))

tutorial_progress = Table('daily_tutorial_progress', metadata,
    Column('player_id', String(36), ForeignKey('players.id'), primary_key=True),
    Column('feature', String(64), primary_key=True),
    Column('version', String(32), primary_key=True),
    Column('completed_at', DateTime, nullable=False))

guidance_events = Table('daily_guidance_events', metadata,
    Column('id', String(36), primary_key=True),
    Column('player_id', String(36), ForeignKey('players.id'), nullable=False),
    Column('feature', String(64), nullable=False),
    Column('version', String(32), nullable=False),
    Column('kind', String(20), nullable=False),
    Column('occurred_at', DateTime, nullable=False),
    CheckConstraint("kind IN ('shown', 'help_requested', 'independent', 'tutorial_completed')", name='ck_daily_guidance_kind'))

EXPERIMENTAL_TABLES = (plans, items, item_sessions, participation_days, tutorial_progress, guidance_events)


def apply_isolated_daily_schema(engine: Engine) -> None:
    """Explicit test-only DDL; refuse files, network DBs and production engines."""
    if (engine.dialect.name != 'sqlite' or engine.url.database not in (None, '', ':memory:')
            or getattr(engine, '_pikipick_profile', None) == 'production'):
        raise ValueError('Daily-play experiment requires in-memory SQLite')
    metadata.create_all(engine, tables=list(EXPERIMENTAL_TABLES), checkfirst=True)
