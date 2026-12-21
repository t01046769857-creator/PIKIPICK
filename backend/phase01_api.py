"""Versioned daily-plan API using the common Phase 01 tables and existing auth.

No tables are created here. Callers must explicitly migrate a verified target.
The original isolated review API remains available to existing review servers.
"""
from datetime import date, timezone
from typing import Literal
from uuid import UUID, uuid4, uuid5, NAMESPACE_URL

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field, JsonValue, model_validator
from sqlalchemy import func, inspect, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .models import (Activity, ActivityVersion, EnrolledChild, InstitutionPlayLease, PlayEvent, Player,
                     PlaySession, PlaySessionContext, utcnow)
from .daily_guidance import guidance_level, participation_local_date
from .deardot_adapter import ObservedAttempt, ObservationProjection, project_observations
from .migrate import PHASE01_REVISION, SchemaConflict, assert_revision_matches_tables
from .phase01_models import (allowed_activities, attempts, guidance, item_sessions, items, participation,
                             metadata as phase01_metadata, plans, revisions, rounds, tutorials)
from .phase01_repository import Phase01Conflict, link_session


class ActivitySpec(BaseModel):
    model_config = ConfigDict(extra='forbid')
    activity_version_id: UUID
    configuration: dict[str, JsonValue] = Field(default_factory=dict, max_length=32)

    @model_validator(mode='after')
    def valid_round_limit(self):
        mode = self.configuration.get('adjustment_mode')
        if mode is not None and mode not in ('manual', 'auto'):
            raise ValueError('adjustment_mode must be manual or auto')
        if mode == 'auto' and 'round_limit' in self.configuration:
            raise ValueError('An automatic plan cannot contain a teacher-set round limit')
        if 'round_limit' in self.configuration:
            value = self.configuration['round_limit']
            if type(value) is not int or not 1 <= value <= 1000:
                raise ValueError('round_limit must be an integer between 1 and 1000')
        if 'time_policy_version' in self.configuration:
            if self.configuration.get('time_policy_version') != '2.0.1':
                raise ValueError('Unsupported daily time policy version')
            budget = self.configuration.get('activity_budget_minutes')
            target = self.configuration.get('daily_target_minutes')
            cap = self.configuration.get('daily_hard_limit_minutes')
            semantics = self.configuration.get('daily_time_semantics')
            if type(budget) is not int or budget < 1:
                raise ValueError('activity_budget_minutes must be a positive integer')
            if type(target) is not int or not 10 <= target <= 15:
                raise ValueError('daily_target_minutes must be between 10 and 15')
            # Legacy plans may still carry this field. It is descriptive legacy
            # metadata only; elapsed time never ends play or marks it complete.
            if cap is not None and (type(cap) is not int or cap != 15):
                raise ValueError('legacy daily_hard_limit_minutes must be 15 when present')
            if semantics is not None and semantics != 'recommended_target':
                raise ValueError('daily_time_semantics must be recommended_target')
            estimated = self.configuration.get('estimated_duration_ms')
            if estimated is not None and (type(estimated) is not int or estimated < 0):
                raise ValueError('estimated_duration_ms must be null or a non-negative integer')
            if self.configuration.get('include_tutorial_time') is not True:
                raise ValueError('Tutorial time must be included')
        return self


class PlanRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    plan_id: UUID
    local_date: date
    activities: list[ActivitySpec] = Field(min_length=1, max_length=20)
    allowed_activity_version_ids: list[UUID] = Field(max_length=20)
    max_child_added: int = Field(ge=0, le=20, strict=True)

    @model_validator(mode='after')
    def unique_allowed(self):
        if len(set(self.allowed_activity_version_ids)) != len(self.allowed_activity_version_ids):
            raise ValueError('Allowed activity versions must be unique')
        configured = [item for item in self.activities if 'time_policy_version' in item.configuration]
        if configured:
            if len(configured) != len(self.activities) or len(self.activities) != 2:
                raise ValueError('A timed baseline plan must define exactly two consistently configured activities')
            targets = {item.configuration['daily_target_minutes'] for item in configured}
            if len(targets) != 1:
                raise ValueError('All activities in a timed plan must share one daily target')
            if sum(item.configuration['activity_budget_minutes'] for item in configured) != next(iter(targets)):
                raise ValueError('Activity time budgets must sum to the daily target')
        return self


class PlanRevisionRequest(PlanRequest):
    expected_version: int = Field(ge=1, strict=True)


class ChoiceRequest(ActivitySpec):
    item_id: UUID


class SessionLinkRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    session_id: UUID


class RoundRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    round_id: UUID
    ordinal: int = Field(ge=1, strict=True)


class AttemptRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    attempt_id: UUID
    event_id: UUID
    attempt_no: int = Field(ge=1, strict=True)


class GuidanceRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    client_event_id: UUID
    feature: str = Field(min_length=1, max_length=64, pattern=r'^[a-z0-9][a-z0-9_-]*$')
    version: str = Field(min_length=1, max_length=32, pattern=r'^[A-Za-z0-9][A-Za-z0-9._-]*$')
    kind: Literal['shown', 'help_requested', 'independent', 'tutorial_completed']


class SupportInteractionRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    client_event_id: UUID
    kind: Literal['hint_shown', 'hint_closed', 'answer_revealed',
                  'time_help_emphasis', 'time_help_prompt']
    # Cumulative foreground time measured with performance.now(), checkpointed
    # only at meaningful interactions. It is not a server wall-clock duration.
    active_elapsed_ms: int | None = Field(default=None, ge=0, le=2147483647, strict=True)


class SupportInteractionReceipt(BaseModel):
    client_event_id: UUID
    sequence: int
    round_id: UUID
    recorded: Literal[True] = True


class RoundProgress(BaseModel):
    confirmed: int = Field(ge=1)
    completed: int = Field(ge=0)
    remaining: int = Field(ge=0)


class ItemView(ActivitySpec):
    model_config = ConfigDict(extra='ignore')
    id: UUID
    position: int
    origin: Literal['teacher_planned', 'child_added', 'free_play']
    status: Literal['pending', 'in_progress', 'completed', 'paused', 'cancelled']
    revision: int
    round_progress: RoundProgress | None = None


class PlanView(BaseModel):
    id: UUID
    player_id: UUID
    institution_id: UUID
    local_date: date
    version: int
    data_origin: Literal['actual', 'synthetic']
    max_child_added: int
    allowed_activity_version_ids: list[UUID]
    items: list[ItemView]


class PlanReadiness(BaseModel):
    ready: bool
    missing_tables: list[str]
    migration_recorded: bool


class RoundView(BaseModel):
    round_id: UUID
    attempt_count: int
    first_result: bool | None
    last_result: bool | None
    state: Literal['open', 'completed', 'cancelled']


class GuidanceView(BaseModel):
    player_id: UUID
    feature: str
    version: str
    participation_days: int
    tutorial_completed: bool
    guidance_level: Literal['full', 'partial', 'independent', 'on_demand']
    timezone: Literal['Asia/Seoul'] = 'Asia/Seoul'


class ErrorView(BaseModel):
    detail: str
    code: str | None = None


class ParticipationView(BaseModel):
    player_id: UUID
    local_date: date
    timezone: Literal['Asia/Seoul'] = 'Asia/Seoul'


class GuidanceReceipt(BaseModel):
    id: UUID
    recorded: Literal[True] = True


def create_router(get_db, authorize_teacher, authorize_institution_child, active_institution_lease, hash_token, data_origin):
    router = APIRouter(prefix='/api/v1/daily', tags=['daily-play-v1'],
        responses={status: {'model': ErrorView} for status in (401, 403, 404, 409, 503)})

    def teacher_scope(db, player_id, authorization):
        teacher = authorize_teacher(db, authorization)
        enrolled = authorize_institution_child(db, teacher, player_id)
        return teacher, enrolled.institution_id

    @router.get('/readiness', response_model=PlanReadiness)
    def readiness(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        """Expose whether the additive plan schema is fully applied; never mutate it."""
        authorize_teacher(db, authorization)
        engine = db.get_bind()
        existing = set(inspect(engine).get_table_names())
        missing = sorted(set(phase01_metadata.tables) - existing)
        revision_recorded = False
        if not missing and 'schema_migrations' in existing:
            try:
                revisions, *_ = assert_revision_matches_tables(engine, existing)
                revision_recorded = PHASE01_REVISION in revisions
            except SchemaConflict:
                revision_recorded = False
        return {'ready': not missing and revision_recorded,
                'missing_tables': missing,
                'migration_recorded': revision_recorded}

    def participant_scope(db, player_id, authorization, institution_token):
        if institution_token:
            try:
                lease = active_institution_lease(db, institution_token)
            except HTTPException as error:
                if error.status_code != 401:
                    raise
                # Creating a play session claims its lease. Permit that same
                # unexpired token only while the bound session remains active.
                lease = db.scalar(select(InstitutionPlayLease).where(
                    InstitutionPlayLease.token_hash == hash_token(institution_token),
                    InstitutionPlayLease.status == 'claimed', InstitutionPlayLease.expires_at > utcnow()))
                bound = None if lease is None else db.execute(select(PlaySession.id).join(
                    PlaySessionContext, PlaySessionContext.session_id == PlaySession.id).where(
                    PlaySessionContext.institution_lease_id == lease.id, PlaySession.status == 'active')).first()
                if lease is None or bound is None:
                    raise HTTPException(401, 'A valid institution play token is required') from None
            enrolled = db.get(EnrolledChild, lease.child_id)
            if (lease.player_id != str(player_id) or enrolled is None or not enrolled.is_active
                    or enrolled.player_id != str(player_id) or enrolled.institution_id != lease.institution_id):
                raise HTTPException(403, 'Institution play access is unavailable')
            return lease.institution_id
        return teacher_scope(db, player_id, authorization)[1]

    def locked_plan(db, player_id, plan_id, institution_id):
        row = db.execute(select(plans).where(plans.c.id == str(plan_id),
            plans.c.player_id == str(player_id), plans.c.institution_id == institution_id,
            plans.c.data_origin == data_origin)
            .with_for_update()).mappings().one_or_none()
        if row is None:
            raise HTTPException(404, 'Plan not found')
        return row

    def current_item(db, plan, item_id):
        version = current_revision(db, plan)
        row = db.execute(select(items).where(items.c.id == str(item_id),
            items.c.plan_version_id == version['id']).with_for_update()).mappings().one_or_none()
        if row is None:
            raise HTTPException(404, 'Plan item not found')
        return row

    def public_configuration(value):
        if not isinstance(value, dict):
            return value
        return {key: item for key, item in value.items() if key not in {
            '_institution_handoff', '_institution_handoff_grant'}}

    def item_view(row):
        value = dict(row)
        value['configuration'] = public_configuration(value.get('configuration'))
        return ItemView(**value)

    def owned_round(db, item, round_id):
        row = db.execute(select(rounds).where(rounds.c.id == str(round_id),
            rounds.c.item_id == item['id'])).mappings().one_or_none()
        if row is None:
            raise HTTPException(404, 'Round not found')
        return row

    def conflict(action):
        try:
            return action()
        except Phase01Conflict as error:
            raise HTTPException(409, str(error)) from None

    def current_revision(db, plan):
        row = db.execute(select(revisions).where(revisions.c.plan_id == plan['id'],
            revisions.c.version == plan['current_version'])).mappings().one_or_none()
        if row is None:
            raise HTTPException(409, 'Plan revision is unavailable')
        return row

    def validate_versions(db, specs, allowed):
        ids = {str(spec.activity_version_id) for spec in specs} | {str(value) for value in allowed}
        available = set(db.scalars(select(ActivityVersion.id).join(Activity).where(
            ActivityVersion.id.in_(ids), ActivityVersion.is_active.is_(True), Activity.is_active.is_(True))))
        if ids != available:
            raise HTTPException(409, 'An activity version is unavailable')
        for spec in specs:
            if spec.configuration.keys() & {'review_decision', 'review_recommendation', 'review_observations',
                                             'first_problem', 'current_problem', 'decision_history'}:
                raise HTTPException(422, 'Execution decisions are server-owned')
            if 'synthetic_difficulty' not in spec.configuration:
                continue
            if data_origin != 'synthetic' or isinstance(spec, ChoiceRequest):
                raise HTTPException(403, 'Only teacher-planned synthetic review can select this policy')
            from .review_orchestration import validate_five_plan
            version = db.get(ActivityVersion, str(spec.activity_version_id))
            activity = db.get(Activity, version.activity_id)
            try:
                validate_five_plan(spec.configuration, activity.slug, version.version)
            except ValueError as error:
                raise HTTPException(422, str(error)) from None

    def write_revision(db, plan_id, version, payload):
        version_id = str(uuid4())
        db.execute(revisions.insert().values(id=version_id, plan_id=plan_id, version=version,
            max_child_added=payload.max_child_added, created_at=utcnow()))
        for activity_id in payload.allowed_activity_version_ids:
            db.execute(allowed_activities.insert().values(plan_version_id=version_id,
                activity_version_id=str(activity_id)))
        for position, spec in enumerate(payload.activities):
            db.execute(items.insert().values(id=str(uuid4()), plan_version_id=version_id,
                activity_version_id=str(spec.activity_version_id), position=position,
                origin='teacher_planned', configuration=spec.configuration, status='pending', revision=1))
        return version_id

    def view(db, plan):
        from .play_execution_service import read_planned_round_progress
        version = current_revision(db, plan)
        allowed = db.scalars(select(allowed_activities.c.activity_version_id).where(
            allowed_activities.c.plan_version_id == version['id']).order_by(allowed_activities.c.activity_version_id)).all()
        rows = db.execute(select(items).where(items.c.plan_version_id == version['id'])
                          .order_by(items.c.position)).mappings().all()
        return PlanView(id=plan['id'], player_id=plan['player_id'], institution_id=plan['institution_id'],
            local_date=plan['local_date'], version=plan['current_version'], data_origin=plan['data_origin'],
            max_child_added=version['max_child_added'], allowed_activity_version_ids=allowed,
            items=[{**dict(row), 'configuration': public_configuration(row['configuration']),
                    'round_progress': conflict(lambda: read_planned_round_progress(db, row))}
                   for row in rows])

    @router.post('/children/{player_id}/plans', response_model=PlanView, status_code=201)
    def create_plan(player_id: UUID, payload: PlanRequest, authorization: str | None = Header(default=None),
                    db: Session = Depends(get_db)):
        teacher, institution_id = teacher_scope(db, player_id, authorization)
        validate_versions(db, payload.activities, payload.allowed_activity_version_ids)
        previous = db.execute(select(plans).where(plans.c.id == str(payload.plan_id))).mappings().one_or_none()
        if previous:
            original = db.execute(select(revisions).where(revisions.c.plan_id == previous['id'],
                revisions.c.version == 1)).mappings().one_or_none()
            original_items = [] if original is None else db.execute(select(items).where(
                items.c.plan_version_id == original['id'], items.c.origin == 'teacher_planned')
                .order_by(items.c.position)).mappings().all()
            original_allowed = set() if original is None else set(db.scalars(select(
                allowed_activities.c.activity_version_id).where(allowed_activities.c.plan_version_id == original['id'])))
            same_items = [(row['activity_version_id'], row['configuration']) for row in original_items] == [
                (str(spec.activity_version_id), spec.configuration) for spec in payload.activities]
            if (original is not None and previous['player_id'] == str(player_id)
                    and previous['teacher_id'] == teacher.id and previous['institution_id'] == institution_id
                    and previous['local_date'] == payload.local_date and previous['data_origin'] == data_origin
                    and original['max_child_added'] == payload.max_child_added and same_items
                    and original_allowed == {str(value) for value in payload.allowed_activity_version_ids}):
                return view(db, previous)
            raise HTTPException(409, 'Plan identifier already exists')
        db.execute(plans.insert().values(id=str(payload.plan_id), player_id=str(player_id),
            teacher_id=teacher.id, institution_id=institution_id, data_origin=data_origin,
            local_date=payload.local_date, current_version=1, created_at=utcnow()))
        write_revision(db, str(payload.plan_id), 1, payload)
        db.commit()
        return view(db, locked_plan(db, player_id, payload.plan_id, institution_id))

    @router.get('/children/{player_id}/plans/{local_date}', response_model=PlanView)
    def read_plan(player_id: UUID, local_date: date, authorization: str | None = Header(default=None),
                  x_institution_play_token: str | None = Header(default=None), db: Session = Depends(get_db)):
        institution_id = participant_scope(db, player_id, authorization, x_institution_play_token)
        plan = db.execute(select(plans).where(plans.c.player_id == str(player_id),
            plans.c.local_date == local_date, plans.c.institution_id == institution_id,
            plans.c.data_origin == data_origin)).mappings().one_or_none()
        if plan is None:
            raise HTTPException(404, 'Plan not found')
        return view(db, plan)

    @router.put('/children/{player_id}/plans/{plan_id}', response_model=PlanView)
    def revise_plan(player_id: UUID, plan_id: UUID, payload: PlanRevisionRequest,
                    authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        _, institution_id = teacher_scope(db, player_id, authorization)
        plan = locked_plan(db, player_id, plan_id, institution_id)
        if (str(payload.plan_id) != plan['id'] or payload.local_date != plan['local_date']
                or payload.expected_version != plan['current_version']):
            raise HTTPException(409, 'Plan version or identity changed')
        previous = current_revision(db, plan)
        rows = db.execute(select(items).where(items.c.plan_version_id == previous['id'])).mappings().all()
        if any(row['status'] not in ('pending', 'cancelled') or
               (row['origin'] == 'child_added' and row['status'] != 'cancelled') for row in rows):
            raise HTTPException(409, 'A started or selected plan cannot be revised')
        validate_versions(db, payload.activities, payload.allowed_activity_version_ids)
        next_version = plan['current_version'] + 1
        write_revision(db, plan['id'], next_version, payload)
        result = db.execute(plans.update().where(plans.c.id == plan['id'],
            plans.c.current_version == payload.expected_version).values(current_version=next_version))
        if result.rowcount != 1:
            raise HTTPException(409, 'Plan version changed')
        db.commit()
        return view(db, locked_plan(db, player_id, plan_id, institution_id))

    @router.post('/children/{player_id}/plans/{plan_id}/choices', response_model=ItemView)
    def add_choice(player_id: UUID, plan_id: UUID, payload: ChoiceRequest,
                   authorization: str | None = Header(default=None),
                   x_institution_play_token: str | None = Header(default=None), db: Session = Depends(get_db)):
        institution_id = participant_scope(db, player_id, authorization, x_institution_play_token)
        plan = locked_plan(db, player_id, plan_id, institution_id)
        version = current_revision(db, plan)
        permitted = db.execute(select(allowed_activities).where(allowed_activities.c.plan_version_id == version['id'],
            allowed_activities.c.activity_version_id == str(payload.activity_version_id))).first()
        if not permitted:
            raise HTTPException(403, 'Activity is not allowed')
        validate_versions(db, [payload], [])
        existing = db.execute(select(items).where(items.c.id == str(payload.item_id))).mappings().one_or_none()
        if existing:
            if (existing['plan_version_id'] == version['id'] and existing['origin'] == 'child_added'
                    and existing['activity_version_id'] == str(payload.activity_version_id)
                    and existing['configuration'] == payload.configuration):
                return item_view(existing)
            raise HTTPException(409, 'Choice identifier conflicts')
        count = db.scalar(select(func.count()).select_from(items).where(items.c.plan_version_id == version['id'],
            items.c.origin == 'child_added', items.c.status != 'cancelled')) or 0
        if count >= version['max_child_added']:
            raise HTTPException(409, 'Additional choice limit reached')
        last = db.scalar(select(func.max(items.c.position)).where(items.c.plan_version_id == version['id']))
        db.execute(items.insert().values(id=str(payload.item_id), plan_version_id=version['id'],
            activity_version_id=str(payload.activity_version_id), position=(last if last is not None else -1) + 1,
            origin='child_added', configuration=payload.configuration, status='pending', revision=1))
        db.commit()
        return item_view(db.execute(select(items).where(items.c.id == str(payload.item_id))).mappings().one())

    @router.post('/children/{player_id}/plans/{plan_id}/choices/{item_id}/cancel', response_model=ItemView)
    def cancel_choice(player_id: UUID, plan_id: UUID, item_id: UUID,
                      authorization: str | None = Header(default=None),
                      x_institution_play_token: str | None = Header(default=None), db: Session = Depends(get_db)):
        institution_id = participant_scope(db, player_id, authorization, x_institution_play_token)
        plan = locked_plan(db, player_id, plan_id, institution_id)
        version = current_revision(db, plan)
        row = db.execute(select(items).where(items.c.id == str(item_id), items.c.plan_version_id == version['id'],
            items.c.origin == 'child_added')).mappings().one_or_none()
        if row is None:
            raise HTTPException(404, 'Choice not found')
        if row['status'] not in ('pending', 'cancelled'):
            raise HTTPException(409, 'Only pending choices can be cancelled')
        if row['status'] == 'pending':
            db.execute(items.update().where(items.c.id == str(item_id), items.c.status == 'pending')
                       .values(status='cancelled', revision=items.c.revision + 1))
            db.commit()
            row = db.execute(select(items).where(items.c.id == str(item_id))).mappings().one()
        return item_view(row)

    @router.post('/children/{player_id}/plans/{plan_id}/items/{item_id}/start', response_model=ItemView)
    def start_item(player_id: UUID, plan_id: UUID, item_id: UUID, payload: SessionLinkRequest,
                   authorization: str | None = Header(default=None),
                   x_institution_play_token: str | None = Header(default=None), db: Session = Depends(get_db)):
        institution_id = participant_scope(db, player_id, authorization, x_institution_play_token)
        from .play_execution_service import start_planned_item
        row = conflict(lambda: start_planned_item(db, player_id=player_id, institution_id=institution_id,
            plan_id=plan_id, item_id=item_id, session_id=payload.session_id, data_origin=data_origin))
        db.commit()
        return item_view(row)

    @router.post('/children/{player_id}/plans/{plan_id}/items/{item_id}/transition/{transition}', response_model=ItemView)
    def finish_item(player_id: UUID, plan_id: UUID, item_id: UUID, transition: Literal['pause', 'complete'],
                    authorization: str | None = Header(default=None),
                    x_institution_play_token: str | None = Header(default=None), db: Session = Depends(get_db)):
        institution_id = participant_scope(db, player_id, authorization, x_institution_play_token)
        # Preserve the existing 404 response for an inaccessible plan or item.
        plan = locked_plan(db, player_id, plan_id, institution_id)
        current_item(db, plan, item_id)
        from .play_execution_service import transition_planned_item
        row = conflict(lambda: transition_planned_item(db, player_id=player_id, institution_id=institution_id,
            plan_id=plan_id, item_id=item_id, transition=transition, data_origin=data_origin))
        return item_view(row)

    @router.post('/children/{player_id}/plans/{plan_id}/items/{item_id}/rounds', response_model=RoundView)
    def start_round(player_id: UUID, plan_id: UUID, item_id: UUID, payload: RoundRequest,
                    authorization: str | None = Header(default=None),
                    x_institution_play_token: str | None = Header(default=None), db: Session = Depends(get_db)):
        institution_id = participant_scope(db, player_id, authorization, x_institution_play_token)
        plan = locked_plan(db, player_id, plan_id, institution_id)
        current_item(db, plan, item_id)
        from .play_execution_service import start_planned_round
        return conflict(lambda: start_planned_round(db, player_id=player_id, institution_id=institution_id,
            plan_id=plan_id, item_id=item_id, round_id=payload.round_id, ordinal=payload.ordinal,
            data_origin=data_origin))

    @router.post('/children/{player_id}/plans/{plan_id}/items/{item_id}/rounds/{round_id}/attempts', response_model=RoundView)
    def record_attempt(player_id: UUID, plan_id: UUID, item_id: UUID, round_id: UUID, payload: AttemptRequest,
                       authorization: str | None = Header(default=None),
                       x_institution_play_token: str | None = Header(default=None), db: Session = Depends(get_db)):
        institution_id = participant_scope(db, player_id, authorization, x_institution_play_token)
        plan = locked_plan(db, player_id, plan_id, institution_id)
        item = current_item(db, plan, item_id)
        owned_round(db, item, round_id)
        from .play_execution_service import record_planned_attempt
        return conflict(lambda: record_planned_attempt(db, player_id=player_id, institution_id=institution_id,
            plan_id=plan_id, item_id=item_id, round_id=round_id, attempt_id=payload.attempt_id,
            event_id=payload.event_id, attempt_no=payload.attempt_no, data_origin=data_origin))

    @router.post('/children/{player_id}/plans/{plan_id}/items/{item_id}/rounds/{round_id}/complete', response_model=RoundView)
    def finish_round(player_id: UUID, plan_id: UUID, item_id: UUID, round_id: UUID,
                     authorization: str | None = Header(default=None),
                     x_institution_play_token: str | None = Header(default=None), db: Session = Depends(get_db)):
        institution_id = participant_scope(db, player_id, authorization, x_institution_play_token)
        plan = locked_plan(db, player_id, plan_id, institution_id)
        item = current_item(db, plan, item_id)
        owned_round(db, item, round_id)
        from .play_execution_service import finish_planned_round
        return conflict(lambda: finish_planned_round(db, player_id=player_id, institution_id=institution_id,
            plan_id=plan_id, item_id=item_id, round_id=round_id, data_origin=data_origin))

    @router.post('/children/{player_id}/plans/{plan_id}/items/{item_id}/rounds/{round_id}/support',
                 response_model=SupportInteractionReceipt)
    def record_support(player_id: UUID, plan_id: UUID, item_id: UUID, round_id: UUID,
                       payload: SupportInteractionRequest,
                       x_institution_play_token: str | None = Header(default=None), db: Session = Depends(get_db)):
        if not x_institution_play_token:
            raise HTTPException(401, 'A valid institution play token is required')
        institution_id = participant_scope(db, player_id, None, x_institution_play_token)
        from .play_execution_service import record_planned_support
        try:
            return record_planned_support(db, player_id=player_id, institution_id=institution_id,
                plan_id=plan_id, item_id=item_id, round_id=round_id, data_origin=data_origin,
                institution_token_hash=hash_token(x_institution_play_token),
                client_event_id=payload.client_event_id, kind=payload.kind,
                active_elapsed_ms=payload.active_elapsed_ms)
        except Phase01Conflict as error:
            db.rollback()
            raise HTTPException(409, str(error)) from None
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, 'Support interaction conflicts with an existing session event') from None

    @router.post('/children/{player_id}/participation/{event_id}', response_model=ParticipationView)
    def record_participation(player_id: UUID, event_id: UUID, authorization: str | None = Header(default=None),
                             x_institution_play_token: str | None = Header(default=None), db: Session = Depends(get_db)):
        institution_id = participant_scope(db, player_id, authorization, x_institution_play_token)
        event = db.get(PlayEvent, str(event_id))
        session = db.get(PlaySession, event.session_id) if event else None
        context = db.get(PlaySessionContext, event.session_id) if event else None
        version = db.get(ActivityVersion, session.activity_version_id) if session else None
        policy = version.config.get('participation_evidence_events') if version and isinstance(version.config, dict) else None
        if (event is None or session is None or version is None
                or not isinstance(policy, list) or event.event_type not in policy
                or event.event_type in {'session_ended', 'creative_activity_started'}
                or session.player_id != str(player_id) or session.activity_version_id != version.id or context is None
                or context.environment != 'INSTITUTION' or context.institution_id != institution_id):
            raise HTTPException(404, 'Eligible play event not found')
        # Activity Version declares valid participation events. The event must
        # belong to an authorized plan item, but it need not be a scored round
        # or attempt (for example, a saved creative work).
        evidence = db.execute(select(items.c.id).select_from(item_sessions.join(
            items, items.c.id == item_sessions.c.item_id).join(
            revisions, revisions.c.id == items.c.plan_version_id).join(
            plans, plans.c.id == revisions.c.plan_id)).where(
                item_sessions.c.session_id == session.id,
                items.c.activity_version_id == version.id,
                items.c.status.in_(('in_progress', 'paused', 'completed')),
                plans.c.player_id == str(player_id), plans.c.institution_id == institution_id,
                plans.c.data_origin == data_origin)).first()
        if evidence is None:
            raise HTTPException(409, 'A valid plan item and participation event are required')
        day = participation_local_date(event.received_at)
        previous = db.execute(select(participation).where(participation.c.player_id == str(player_id),
            participation.c.institution_id == institution_id, participation.c.local_date == day)).mappings().one_or_none()
        if previous and previous['data_origin'] != data_origin:
            raise HTTPException(409, 'Participation source conflicts')
        if previous is None:
            db.execute(participation.insert().values(player_id=str(player_id), institution_id=institution_id,
                local_date=day, source_event_id=str(event_id), data_origin=data_origin))
            db.commit()
        return {'player_id': str(player_id), 'local_date': day.isoformat(), 'timezone': 'Asia/Seoul'}

    @router.get('/children/{player_id}/plans/{plan_id}/items/{item_id}/rounds/{round_id}/observation',
                response_model=ObservationProjection)
    def observation(player_id: UUID, plan_id: UUID, item_id: UUID, round_id: UUID,
                    authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        _, institution_id = teacher_scope(db, player_id, authorization)
        plan = locked_plan(db, player_id, plan_id, institution_id)
        item = current_item(db, plan, item_id)
        owned_round(db, item, round_id)
        activity = db.execute(select(Activity.slug, ActivityVersion.version).join(ActivityVersion)
            .where(ActivityVersion.id == item['activity_version_id'])).one()
        rows = db.execute(select(attempts.c.id, attempts.c.attempt_no, PlayEvent).join(
            PlayEvent, PlayEvent.id == attempts.c.event_id).where(attempts.c.round_id == str(round_id))
            .order_by(attempts.c.attempt_no)).all()
        observed = []
        for row in rows:
            details = row.PlayEvent.details if isinstance(row.PlayEvent.details, dict) else {}
            help_stage = details.get('help_stage')
            used_hint = details.get('used_hint')
            help_used = (True if used_hint is True or help_stage in ('hint', 'answer_revealed') else
                         False if used_hint is False else None)
            observed.append(ObservedAttempt(attempt_id=row.id, attempt_no=row.attempt_no,
                event_id=row.PlayEvent.id,
                occurred_at=row.PlayEvent.occurred_at.replace(tzinfo=timezone.utc),
                success=row.PlayEvent.success, help_used=help_used))
        return project_observations(activity_slug=activity.slug, activity_version=activity.version,
            origin=item['origin'], lifecycle=item['status'], data_origin=plan['data_origin'],
            attempts=observed, logical_round_id=round_id)

    @router.post('/children/{player_id}/guidance/events', response_model=GuidanceReceipt)
    def record_guidance(player_id: UUID, payload: GuidanceRequest, authorization: str | None = Header(default=None),
                        x_institution_play_token: str | None = Header(default=None), db: Session = Depends(get_db)):
        institution_id = participant_scope(db, player_id, authorization, x_institution_play_token)
        previous = db.execute(select(guidance).where(guidance.c.id == str(payload.client_event_id))).mappings().one_or_none()
        if previous:
            if (previous['player_id'], previous['institution_id'], previous['data_origin'], previous['feature'],
                    previous['version'], previous['kind']) != (str(player_id), institution_id, data_origin,
                    payload.feature, payload.version, payload.kind):
                raise HTTPException(409, 'Guidance event identifier conflicts')
            return {'id': str(payload.client_event_id), 'recorded': True}
        now = utcnow()
        db.execute(guidance.insert().values(id=str(payload.client_event_id), player_id=str(player_id),
            institution_id=institution_id, data_origin=data_origin, feature=payload.feature,
            version=payload.version, kind=payload.kind, occurred_at=now))
        if payload.kind == 'tutorial_completed':
            previous_tutorial = db.execute(select(tutorials).where(tutorials.c.player_id == str(player_id),
                tutorials.c.institution_id == institution_id, tutorials.c.feature == payload.feature,
                tutorials.c.version == payload.version)).mappings().one_or_none()
            if previous_tutorial and previous_tutorial['data_origin'] != data_origin:
                raise HTTPException(409, 'Tutorial source conflicts')
            if previous_tutorial is None:
                db.execute(tutorials.insert().values(player_id=str(player_id), institution_id=institution_id,
                    data_origin=data_origin, feature=payload.feature, version=payload.version, completed_at=now))
        db.commit()
        return {'id': str(payload.client_event_id), 'recorded': True}

    @router.get('/children/{player_id}/guidance/{feature}/{version}', response_model=GuidanceView)
    def read_guidance(player_id: UUID, feature: str, version: str, authorization: str | None = Header(default=None),
                      x_institution_play_token: str | None = Header(default=None), db: Session = Depends(get_db)):
        institution_id = participant_scope(db, player_id, authorization, x_institution_play_token)
        count = db.scalar(select(func.count()).select_from(participation).where(
            participation.c.player_id == str(player_id), participation.c.institution_id == institution_id,
            participation.c.data_origin == data_origin)) or 0
        completed = db.execute(select(tutorials.c.player_id).where(tutorials.c.player_id == str(player_id),
            tutorials.c.institution_id == institution_id, tutorials.c.data_origin == data_origin,
            tutorials.c.feature == feature, tutorials.c.version == version)).first() is not None
        return GuidanceView(player_id=player_id, feature=feature, version=version, participation_days=count,
            tutorial_completed=completed, guidance_level=guidance_level(count, completed))

    return router
