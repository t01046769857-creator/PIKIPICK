"""Additive Phase 01 candidate metadata; existing migration fingerprints stay stable."""
from sqlalchemy import (CheckConstraint, Column, Date, DateTime, ForeignKey, Index,
                        Integer, JSON, MetaData, String, Table, UniqueConstraint)

metadata = MetaData()
for name in ('players', 'teacher_accounts', 'institutions', 'activity_versions', 'play_sessions', 'play_events'):
    Table(name, metadata, Column('id', String(36), primary_key=True))

plans = Table('phase01_plans', metadata,
    Column('id', String(36), primary_key=True),
    Column('player_id', String(36), ForeignKey('players.id'), nullable=False),
    Column('teacher_id', String(36), ForeignKey('teacher_accounts.id'), nullable=False),
    Column('institution_id', String(36), ForeignKey('institutions.id'), nullable=False),
    Column('data_origin', String(12), nullable=False),
    Column('local_date', Date, nullable=False), Column('current_version', Integer, nullable=False),
    Column('created_at', DateTime, nullable=False),
    UniqueConstraint('player_id', 'local_date', name='uq_phase01_child_date'),
    CheckConstraint('current_version > 0', name='ck_phase01_plan_version'),
    CheckConstraint("data_origin IN ('actual','synthetic')", name='ck_phase01_plan_origin'))
Index('ix_phase01_plan_institution_date', plans.c.institution_id, plans.c.local_date)

revisions = Table('phase01_plan_versions', metadata,
    Column('id', String(36), primary_key=True),
    Column('plan_id', String(36), ForeignKey('phase01_plans.id'), nullable=False),
    Column('version', Integer, nullable=False),
    Column('max_child_added', Integer, nullable=False), Column('created_at', DateTime, nullable=False),
    UniqueConstraint('plan_id', 'version', name='uq_phase01_plan_revision'),
    CheckConstraint('version > 0 AND max_child_added >= 0', name='ck_phase01_revision_values'))

allowed_activities = Table('phase01_allowed_activities', metadata,
    Column('plan_version_id', String(36), ForeignKey('phase01_plan_versions.id'), primary_key=True),
    Column('activity_version_id', String(36), ForeignKey('activity_versions.id'), primary_key=True))

items = Table('phase01_plan_items', metadata,
    Column('id', String(36), primary_key=True),
    Column('plan_version_id', String(36), ForeignKey('phase01_plan_versions.id'), nullable=False),
    Column('activity_version_id', String(36), ForeignKey('activity_versions.id'), nullable=False),
    Column('position', Integer, nullable=False), Column('origin', String(20), nullable=False),
    Column('configuration', JSON, nullable=False), Column('status', String(20), nullable=False),
    Column('revision', Integer, nullable=False),
    UniqueConstraint('plan_version_id', 'position', name='uq_phase01_item_position'),
    CheckConstraint("origin IN ('teacher_planned','child_added','free_play')", name='ck_phase01_item_origin'),
    CheckConstraint("status IN ('pending','in_progress','completed','paused','cancelled')", name='ck_phase01_item_state'),
    CheckConstraint('position >= 0 AND revision > 0', name='ck_phase01_item_values'))

item_sessions = Table('phase01_item_sessions', metadata,
    Column('item_id', String(36), ForeignKey('phase01_plan_items.id'), primary_key=True),
    Column('session_id', String(36), ForeignKey('play_sessions.id'), primary_key=True),
    UniqueConstraint('session_id', name='uq_phase01_session_item'))

rounds = Table('phase01_logical_rounds', metadata,
    Column('id', String(36), primary_key=True),
    Column('item_id', String(36), ForeignKey('phase01_plan_items.id'), nullable=False),
    Column('ordinal', Integer, nullable=False), Column('state', String(16), nullable=False),
    Column('created_at', DateTime, nullable=False),
    UniqueConstraint('item_id', 'ordinal', name='uq_phase01_item_round'),
    CheckConstraint("ordinal > 0 AND state IN ('open','completed','cancelled')", name='ck_phase01_round_state'))

attempts = Table('phase01_round_attempts', metadata,
    Column('id', String(36), primary_key=True),
    Column('round_id', String(36), ForeignKey('phase01_logical_rounds.id'), nullable=False),
    Column('event_id', String(36), ForeignKey('play_events.id'), nullable=False),
    Column('attempt_no', Integer, nullable=False),
    UniqueConstraint('round_id', 'attempt_no', name='uq_phase01_round_attempt'),
    UniqueConstraint('event_id', name='uq_phase01_attempt_event'),
    CheckConstraint('attempt_no > 0', name='ck_phase01_attempt_no'))

participation = Table('phase01_participation_days', metadata,
    Column('player_id', String(36), ForeignKey('players.id'), primary_key=True),
    Column('institution_id', String(36), ForeignKey('institutions.id'), primary_key=True),
    Column('local_date', Date, primary_key=True),
    Column('data_origin', String(12), nullable=False),
    CheckConstraint("data_origin IN ('actual','synthetic')", name='ck_phase01_participation_origin'),
    Column('source_event_id', String(36), ForeignKey('play_events.id'), nullable=False))

tutorials = Table('phase01_tutorial_progress', metadata,
    Column('player_id', String(36), ForeignKey('players.id'), primary_key=True),
    Column('institution_id', String(36), ForeignKey('institutions.id'), primary_key=True),
    Column('feature', String(64), primary_key=True), Column('version', String(32), primary_key=True),
    Column('data_origin', String(12), nullable=False),
    CheckConstraint("data_origin IN ('actual','synthetic')", name='ck_phase01_tutorial_origin'),
    Column('completed_at', DateTime, nullable=False))

guidance = Table('phase01_guidance_events', metadata,
    Column('id', String(36), primary_key=True),
    Column('player_id', String(36), ForeignKey('players.id'), nullable=False),
    Column('institution_id', String(36), ForeignKey('institutions.id'), nullable=False),
    Column('data_origin', String(12), nullable=False),
    Column('feature', String(64), nullable=False), Column('version', String(32), nullable=False),
    Column('kind', String(24), nullable=False), Column('occurred_at', DateTime, nullable=False),
    CheckConstraint("kind IN ('shown','help_requested','independent','tutorial_completed')", name='ck_phase01_guidance_kind'),
    CheckConstraint("data_origin IN ('actual','synthetic')", name='ck_phase01_guidance_origin'))
Index('ix_phase01_guidance_player', guidance.c.institution_id, guidance.c.player_id, guidance.c.feature, guidance.c.version)

TABLES = (plans, revisions, allowed_activities, items, item_sessions, rounds, attempts, participation, tutorials, guidance)
