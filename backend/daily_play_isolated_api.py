"""Authenticated teacher plan experiment, mounted only on disposable SQLite."""
from datetime import date
from typing import Literal
from uuid import UUID, uuid4

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from .daily_play_schema import plans, items, item_sessions, participation_days, tutorial_progress, guidance_events, apply_isolated_daily_schema
from .daily_guidance import guidance_level, participation_local_date
from .database import Database
from .main import authorize_institution_child, authorize_teacher
from .models import Activity, ActivityVersion, PlayEvent, PlaySession, PlaySessionContext, utcnow


class ReviewItem(BaseModel):
    model_config = ConfigDict(extra='forbid')
    activity: Literal['rock-paper-scissors', 'finger-count']
    level: int = Field(ge=1, le=4, strict=True)
    review_rounds: int = Field(ge=1, le=50, strict=True)

    @model_validator(mode='after')
    def valid_review_level(self):
        if self.activity == 'rock-paper-scissors' and self.level != 1:
            raise ValueError('Rock-paper-scissors has no selectable difficulty')
        return self


class ReviewPlanCreate(BaseModel):
    model_config = ConfigDict(extra='forbid')
    local_date: date
    activities: list[ReviewItem] = Field(min_length=1, max_length=10)
    allowed_activities: list[Literal['rock-paper-scissors', 'finger-count']] = Field(max_length=2)
    max_child_added: int = Field(ge=0, le=10, strict=True)

    @model_validator(mode='after')
    def distinct_allowed(self):
        if len(set(self.allowed_activities)) != len(self.allowed_activities):
            raise ValueError('Allowed activities must be unique')
        return self


class ReviewChildChoice(ReviewItem):
    client_item_id: UUID


class ReviewPlanRevision(ReviewPlanCreate):
    expected_version: int = Field(ge=1, strict=True)


class PlanItemOutput(BaseModel):
    id: UUID
    activity_version_id: UUID
    slug: str
    position: int
    origin: Literal['teacher_planned', 'child_added', 'free_play']
    level: int
    review_rounds: int
    status: Literal['pending', 'in_progress', 'completed', 'paused', 'cancelled']
    session_id: UUID | None


class PlanOutput(BaseModel):
    id: UUID
    player_id: UUID
    local_date: date
    version: int
    allowed_activity_version_ids: list[UUID]
    max_child_added: int
    items: list[PlanItemOutput]


class GuidanceEvidence(BaseModel):
    model_config = ConfigDict(extra='forbid')
    feature: str = Field(min_length=1, max_length=64, pattern=r'^[a-z0-9][a-z0-9_-]*$')
    version: str = Field(min_length=1, max_length=32, pattern=r'^[A-Za-z0-9][A-Za-z0-9._-]*$')
    kind: Literal['shown', 'help_requested', 'independent', 'tutorial_completed']
    client_event_id: UUID


class StartItem(BaseModel):
    model_config = ConfigDict(extra='forbid')
    session_id: UUID


def mount_daily_review(app: FastAPI, database: Database) -> None:
    engine = database.require_engine()
    apply_isolated_daily_schema(engine)

    @app.post('/api/__isolated/daily/children/{player_id}/plans', status_code=201)
    def create_plan(player_id: UUID, payload: ReviewPlanCreate, authorization: str | None = Header(default=None)):
        with database.session_factory() as db:
            teacher = authorize_teacher(db, authorization)
            authorize_institution_child(db, teacher, player_id)
            requested = {entry.activity for entry in payload.activities} | set(payload.allowed_activities)
            pairs = db.execute(select(Activity.slug, ActivityVersion.id).join(
                ActivityVersion, ActivityVersion.activity_id == Activity.id).where(
                Activity.slug.in_(requested), Activity.is_active.is_(True),
                ActivityVersion.is_active.is_(True), ActivityVersion.version == '1.0.0')).all()
            version_ids = dict(pairs)
            if set(version_ids) != requested:
                raise HTTPException(409, 'An activity is unavailable for review')
            plan_id = str(uuid4())
            try:
                db.execute(plans.insert().values(id=plan_id, player_id=str(player_id), teacher_id=teacher.id,
                    local_date=payload.local_date, allowed_activity_version_ids=[version_ids[x] for x in payload.allowed_activities],
                    max_child_added=payload.max_child_added, created_at=utcnow()))
                for position, entry in enumerate(payload.activities):
                    db.execute(items.insert().values(id=str(uuid4()), plan_id=plan_id,
                        activity_version_id=version_ids[entry.activity], position=position,
                        origin='teacher_planned', level=entry.level, review_rounds=entry.review_rounds,
                        status='pending', session_id=None))
                db.commit()
            except IntegrityError:
                db.rollback()
                raise HTTPException(409, 'A plan already exists for this child and date') from None
            return {'id': plan_id, 'player_id': str(player_id), 'local_date': payload.local_date.isoformat(),
                    'item_count': len(payload.activities), 'environment': 'isolated_review'}

    @app.get('/api/__isolated/daily/children/{player_id}/plans/{local_date}', response_model=PlanOutput)
    def read_plan(player_id: UUID, local_date: date, authorization: str | None = Header(default=None)):
        with database.session_factory() as db:
            teacher = authorize_teacher(db, authorization)
            authorize_institution_child(db, teacher, player_id)
            plan = db.execute(select(plans).where(plans.c.player_id == str(player_id),
                plans.c.local_date == local_date)).mappings().one_or_none()
            if plan is None:
                raise HTTPException(404, 'No plan for this date')
            rows = db.execute(select(items, Activity.slug).join(
                ActivityVersion, items.c.activity_version_id == ActivityVersion.id).join(
                Activity, ActivityVersion.activity_id == Activity.id).where(
                items.c.plan_id == plan['id'], items.c.plan_version == plan['version']).order_by(items.c.position)).mappings().all()
            return {'id': plan['id'], 'player_id': plan['player_id'], 'local_date': plan['local_date'].isoformat(),
                    'version': plan['version'],
                    'allowed_activity_version_ids': plan['allowed_activity_version_ids'],
                    'max_child_added': plan['max_child_added'],
                    'items': [{key: row[key] for key in ('id', 'activity_version_id', 'slug', 'position',
                        'origin', 'level', 'review_rounds', 'status', 'session_id')} for row in rows]}

    @app.put('/api/__isolated/daily/children/{player_id}/plans/{plan_id}')
    def revise_plan(player_id: UUID, plan_id: UUID, payload: ReviewPlanRevision, authorization: str | None = Header(default=None)):
        with database.session_factory() as db:
            teacher = authorize_teacher(db, authorization)
            authorize_institution_child(db, teacher, player_id)
            plan = db.execute(select(plans).where(plans.c.id == str(plan_id), plans.c.player_id == str(player_id))).mappings().one_or_none()
            if plan is None:
                raise HTTPException(404, 'Plan not found')
            if plan['version'] != payload.expected_version or plan['local_date'] != payload.local_date:
                raise HTTPException(409, 'Plan version or date does not match')
            locked = db.execute(select(items.c.id).where(items.c.plan_id == str(plan_id),
                items.c.plan_version == plan['version'], items.c.status.in_(['in_progress', 'paused', 'completed']))).first()
            if locked:
                raise HTTPException(409, 'Started plans cannot be revised')
            child_choice = db.execute(select(items.c.id).where(items.c.plan_id == str(plan_id),
                items.c.plan_version == plan['version'], items.c.origin == 'child_added', items.c.status != 'cancelled')).first()
            if child_choice:
                raise HTTPException(409, 'Plans with child choices cannot be revised')
            requested = {entry.activity for entry in payload.activities} | set(payload.allowed_activities)
            version_ids = dict(db.execute(select(Activity.slug, ActivityVersion.id).join(
                ActivityVersion, ActivityVersion.activity_id == Activity.id).where(Activity.slug.in_(requested),
                Activity.is_active.is_(True), ActivityVersion.is_active.is_(True), ActivityVersion.version == '1.0.0')).all())
            if set(version_ids) != requested:
                raise HTTPException(409, 'An activity is unavailable for review')
            next_version = plan['version'] + 1
            changed = db.execute(plans.update().where(plans.c.id == str(plan_id), plans.c.version == payload.expected_version).values(
                version=next_version, max_child_added=payload.max_child_added,
                allowed_activity_version_ids=[version_ids[x] for x in payload.allowed_activities]))
            if changed.rowcount != 1:
                db.rollback()
                raise HTTPException(409, 'Plan version changed')
            for position, entry in enumerate(payload.activities):
                db.execute(items.insert().values(id=str(uuid4()), plan_id=str(plan_id), plan_version=next_version,
                    activity_version_id=version_ids[entry.activity], position=position, origin='teacher_planned',
                    level=entry.level, review_rounds=entry.review_rounds, status='pending', session_id=None))
            db.commit()
            return {'id': str(plan_id), 'version': next_version, 'player_id': str(player_id)}

    @app.post('/api/__isolated/daily/children/{player_id}/plans/{plan_id}/choices', status_code=201)
    def add_choice(player_id: UUID, plan_id: UUID, payload: ReviewChildChoice, authorization: str | None = Header(default=None)):
        with database.session_factory() as db:
            teacher = authorize_teacher(db, authorization)
            authorize_institution_child(db, teacher, player_id)
            plan = db.execute(select(plans).where(plans.c.id == str(plan_id), plans.c.player_id == str(player_id))).mappings().one_or_none()
            if plan is None:
                raise HTTPException(404, 'Plan not found')
            version_id = db.scalar(select(ActivityVersion.id).join(Activity, ActivityVersion.activity_id == Activity.id).where(
                Activity.slug == payload.activity, Activity.is_active.is_(True), ActivityVersion.version == '1.0.0', ActivityVersion.is_active.is_(True)))
            if not version_id or version_id not in plan['allowed_activity_version_ids']:
                raise HTTPException(403, 'Activity is not permitted in this plan')
            existing = db.execute(select(items).where(items.c.id == str(payload.client_item_id))).mappings().one_or_none()
            if existing:
                if (existing['plan_id'] == str(plan_id) and existing['plan_version'] == plan['version'] and existing['origin'] == 'child_added'
                        and existing['activity_version_id'] == version_id and existing['level'] == payload.level
                        and existing['review_rounds'] == payload.review_rounds):
                    return {'id': existing['id'], 'status': existing['status']}
                raise HTTPException(409, 'Choice identifier conflicts')
            active = db.scalar(select(func.count()).select_from(items).where(
                items.c.plan_id == str(plan_id), items.c.plan_version == plan['version'], items.c.origin == 'child_added', items.c.status != 'cancelled')) or 0
            if active >= plan['max_child_added']:
                raise HTTPException(409, 'Additional choice limit reached')
            last_position = db.scalar(select(func.max(items.c.position)).where(items.c.plan_id == str(plan_id), items.c.plan_version == plan['version']))
            db.execute(items.insert().values(id=str(payload.client_item_id), plan_id=str(plan_id),
                plan_version=plan['version'],
                activity_version_id=version_id, position=(last_position if last_position is not None else -1) + 1,
                origin='child_added', level=payload.level, review_rounds=payload.review_rounds,
                status='pending', session_id=None))
            db.commit()
            return {'id': str(payload.client_item_id), 'status': 'pending'}

    @app.post('/api/__isolated/daily/children/{player_id}/plans/{plan_id}/choices/{item_id}/cancel')
    def cancel_choice(player_id: UUID, plan_id: UUID, item_id: UUID, authorization: str | None = Header(default=None)):
        with database.session_factory() as db:
            teacher = authorize_teacher(db, authorization)
            authorize_institution_child(db, teacher, player_id)
            plan = db.execute(select(plans.c.id, plans.c.version).where(plans.c.id == str(plan_id), plans.c.player_id == str(player_id))).mappings().one_or_none()
            if plan is None:
                raise HTTPException(404, 'Plan not found')
            choice = db.execute(select(items).where(items.c.id == str(item_id), items.c.plan_id == str(plan_id),
                items.c.plan_version == plan['version'], items.c.origin == 'child_added')).mappings().one_or_none()
            if choice is None:
                raise HTTPException(404, 'Choice not found')
            if choice['status'] == 'cancelled':
                return {'id': str(item_id), 'status': 'cancelled'}
            if choice['status'] != 'pending':
                raise HTTPException(409, 'Only pending choices can be cancelled')
            db.execute(items.update().where(items.c.id == str(item_id), items.c.status == 'pending').values(status='cancelled'))
            db.commit()
            return {'id': str(item_id), 'status': 'cancelled'}

    @app.post('/api/__isolated/daily/children/{player_id}/participation/{session_id}')
    def record_participation(player_id: UUID, session_id: UUID, authorization: str | None = Header(default=None)):
        with database.session_factory() as db:
            teacher = authorize_teacher(db, authorization)
            enrolled = authorize_institution_child(db, teacher, player_id)
            session = db.get(PlaySession, str(session_id))
            context = db.get(PlaySessionContext, str(session_id))
            if (session is None or session.player_id != str(player_id) or context is None
                    or context.environment != 'INSTITUTION' or context.institution_id != enrolled.institution_id):
                raise HTTPException(404, 'Eligible session not found')
            events = db.scalars(select(PlayEvent).where(PlayEvent.session_id == str(session_id),
                PlayEvent.event_type == 'round_result').order_by(PlayEvent.received_at, PlayEvent.id)).all()
            if not events:
                raise HTTPException(409, 'A recorded play attempt is required')
            # Client-reported event time is not trustworthy for participation days.
            days = sorted({participation_local_date(event.received_at) for event in events})
            try:
                for day in days:
                    previous = db.execute(select(participation_days).where(participation_days.c.player_id == str(player_id),
                        participation_days.c.local_date == day)).first()
                    if previous is None:
                        db.execute(participation_days.insert().values(player_id=str(player_id), local_date=day,
                            source_session_id=str(session_id)))
                db.commit()
            except IntegrityError:
                db.rollback()
                raise HTTPException(409, 'Participation changed; retry the request') from None
            return {'player_id': str(player_id), 'local_date': days[0].isoformat(),
                    'local_dates': [day.isoformat() for day in days], 'timezone': 'Asia/Seoul'}

    @app.post('/api/__isolated/daily/children/{player_id}/plans/{plan_id}/items/{item_id}/start')
    def start_item(player_id: UUID, plan_id: UUID, item_id: UUID, payload: StartItem, authorization: str | None = Header(default=None)):
        with database.session_factory() as db:
            teacher = authorize_teacher(db, authorization)
            enrolled = authorize_institution_child(db, teacher, player_id)
            plan = db.execute(select(plans).where(plans.c.id == str(plan_id), plans.c.player_id == str(player_id))).mappings().one_or_none()
            if plan is None:
                raise HTTPException(404, 'Plan not found')
            item = db.execute(select(items).where(items.c.id == str(item_id), items.c.plan_id == str(plan_id),
                items.c.plan_version == plan['version'])).mappings().one_or_none()
            if item is None:
                raise HTTPException(404, 'Plan item not found')
            if item['status'] == 'in_progress' and item['session_id'] == str(payload.session_id):
                return {'id': str(item_id), 'status': 'in_progress'}
            if item['status'] not in ('pending', 'paused'):
                raise HTTPException(409, 'Item is not available to start')
            previous = db.execute(select(items.c.id).where(items.c.plan_id == str(plan_id), items.c.plan_version == plan['version'],
                items.c.position < item['position'], items.c.status.not_in(('completed', 'cancelled')))).first()
            active = db.execute(select(items.c.id).where(items.c.plan_id == str(plan_id),
                items.c.plan_version == plan['version'], items.c.status == 'in_progress')).first()
            if previous or active:
                raise HTTPException(409, 'Finish the current or previous activity first')
            session = db.get(PlaySession, str(payload.session_id))
            context = db.get(PlaySessionContext, str(payload.session_id))
            if (session is None or session.player_id != str(player_id) or session.activity_version_id != item['activity_version_id']
                    or session.status != 'active' or context is None or context.environment != 'INSTITUTION'
                    or context.institution_id != enrolled.institution_id):
                raise HTTPException(403, 'Session does not match the assigned child and activity')
            try:
                db.execute(item_sessions.insert().values(item_id=str(item_id), session_id=str(payload.session_id)))
                db.execute(items.update().where(items.c.id == str(item_id)).values(status='in_progress', session_id=str(payload.session_id)))
                db.commit()
            except IntegrityError:
                db.rollback()
                raise HTTPException(409, 'Session is already linked') from None
            return {'id': str(item_id), 'status': 'in_progress'}

    @app.post('/api/__isolated/daily/children/{player_id}/plans/{plan_id}/items/{item_id}/finish')
    def finish_item(player_id: UUID, plan_id: UUID, item_id: UUID, authorization: str | None = Header(default=None)):
        with database.session_factory() as db:
            teacher = authorize_teacher(db, authorization)
            authorize_institution_child(db, teacher, player_id)
            plan = db.execute(select(plans).where(plans.c.id == str(plan_id), plans.c.player_id == str(player_id))).mappings().one_or_none()
            if plan is None:
                raise HTTPException(404, 'Plan not found')
            item = db.execute(select(items).where(items.c.id == str(item_id), items.c.plan_id == str(plan_id),
                items.c.plan_version == plan['version'])).mappings().one_or_none()
            if item is None:
                raise HTTPException(404, 'Plan item not found')
            if item['status'] in ('completed', 'paused'):
                return {'id': str(item_id), 'status': item['status']}
            if item['status'] != 'in_progress':
                raise HTTPException(409, 'Item has not started')
            current = db.get(PlaySession, item['session_id'])
            if current is None or current.status == 'active':
                raise HTTPException(409, 'End the active play session first')
            session_ids = select(item_sessions.c.session_id).where(item_sessions.c.item_id == str(item_id))
            # Round indices restart in a new session; count the session+round pair, not attempts.
            round_pairs = db.execute(select(PlayEvent.session_id, PlayEvent.round_index).where(
                PlayEvent.session_id.in_(session_ids), PlayEvent.event_type == 'round_result',
                PlayEvent.round_index.is_not(None)).distinct()).all()
            status = 'completed' if len(round_pairs) >= item['review_rounds'] else 'paused'
            db.execute(items.update().where(items.c.id == str(item_id)).values(status=status, session_id=None))
            db.commit()
            return {'id': str(item_id), 'status': status, 'completed_rounds': len(round_pairs)}

    @app.post('/api/__isolated/daily/children/{player_id}/guidance/events')
    def record_guidance(player_id: UUID, payload: GuidanceEvidence, authorization: str | None = Header(default=None)):
        with database.session_factory() as db:
            teacher = authorize_teacher(db, authorization)
            authorize_institution_child(db, teacher, player_id)
            previous = db.execute(select(guidance_events).where(guidance_events.c.id == str(payload.client_event_id))).mappings().one_or_none()
            if previous is not None:
                if (previous['player_id'], previous['feature'], previous['version'], previous['kind']) != (
                        str(player_id), payload.feature, payload.version, payload.kind):
                    raise HTTPException(409, 'Guidance event identifier conflicts')
                return {'id': str(payload.client_event_id), 'recorded': True}
            db.execute(guidance_events.insert().values(id=str(payload.client_event_id), player_id=str(player_id),
                feature=payload.feature, version=payload.version, kind=payload.kind, occurred_at=utcnow()))
            if payload.kind == 'tutorial_completed':
                completed = db.execute(select(tutorial_progress.c.player_id).where(tutorial_progress.c.player_id == str(player_id),
                    tutorial_progress.c.feature == payload.feature, tutorial_progress.c.version == payload.version)).first()
                if completed is None:
                    db.execute(tutorial_progress.insert().values(player_id=str(player_id), feature=payload.feature,
                        version=payload.version, completed_at=utcnow()))
            db.commit()
            return {'id': str(payload.client_event_id), 'recorded': True}

    @app.get('/api/__isolated/daily/children/{player_id}/guidance/{feature}/{version}')
    def read_guidance(player_id: UUID, feature: str, version: str, authorization: str | None = Header(default=None)):
        with database.session_factory() as db:
            teacher = authorize_teacher(db, authorization)
            authorize_institution_child(db, teacher, player_id)
            count = db.scalar(select(func.count()).select_from(participation_days).where(
                participation_days.c.player_id == str(player_id))) or 0
            completed = db.execute(select(tutorial_progress.c.player_id).where(tutorial_progress.c.player_id == str(player_id),
                tutorial_progress.c.feature == feature, tutorial_progress.c.version == version)).first() is not None
            return {'player_id': str(player_id), 'feature': feature, 'version': version,
                    'participation_days': count, 'tutorial_completed': completed,
                    'guidance_level': guidance_level(count, completed), 'timezone': 'Asia/Seoul'}
