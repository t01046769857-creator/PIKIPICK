"""Transactional candidate repository for explicit logical rounds.

The caller owns authentication, the outer transaction, and retry of commit
conflicts. Existing play events remain the only source of result values.
"""
from collections import defaultdict
from datetime import datetime
from uuid import NAMESPACE_URL, UUID, uuid5

from sqlalchemy import and_, func, inspect, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .learning_validation import GAME_RULES
from .play_orchestration import comparable_round
from .models import Activity, ActivityVersion, PlayEvent, PlaySession, PlaySessionContext
from .phase01_models import attempts, item_sessions, items, plans, revisions, rounds
from .play_policy import plan_round_limit  # Backward-compatible import for existing callers.


class Phase01Conflict(ValueError):
    pass


class PlayExecutionRepository:
    """Transactional storage operations; no operation commits the session."""

    def __init__(self, db: Session):
        self.db = db

    def lock_plan(self, plan_id, player_id, institution_id, origin):
        return self.db.execute(select(plans).where(plans.c.id == str(plan_id), plans.c.player_id == str(player_id),
            plans.c.institution_id == str(institution_id), plans.c.data_origin == origin).with_for_update()).mappings().one_or_none()

    def plan_revision(self, plan):
        return self.db.execute(select(revisions).where(revisions.c.plan_id == plan['id'],
            revisions.c.version == plan['current_version'])).mappings().one_or_none()

    def lock_item(self, item_id, version_id=None):
        query = select(items).where(items.c.id == str(item_id))
        if version_id is not None:
            query = query.where(items.c.plan_version_id == version_id)
        return self.db.execute(query.with_for_update()).mappings().one_or_none()

    def item(self, item_id):
        return self.db.execute(select(items).where(items.c.id == str(item_id))).mappings().one()

    def session_link(self, item_id, session_id):
        return self.db.execute(select(item_sessions).where(item_sessions.c.item_id == item_id,
            item_sessions.c.session_id == str(session_id))).first()

    def linked_item_id(self, session_id):
        return self.db.execute(select(item_sessions.c.item_id).where(item_sessions.c.session_id == session_id)).scalar_one_or_none()

    def prior_unfinished_item(self, item):
        return self.db.execute(select(items.c.id).where(items.c.plan_version_id == item['plan_version_id'],
            items.c.position < item['position'], items.c.status.not_in(('completed', 'cancelled')))).first()

    def active_item(self, version_id):
        return self.db.execute(select(items.c.id).where(items.c.plan_version_id == version_id,
            items.c.status == 'in_progress')).first()

    def active_session(self, item_id):
        return self.db.execute(select(PlaySession.id).join(item_sessions, item_sessions.c.session_id == PlaySession.id)
            .where(item_sessions.c.item_id == item_id, PlaySession.status == 'active')).first()

    def get_session(self, session_id):
        return self.db.get(PlaySession, str(session_id))

    def activity_version(self, version_id):
        return self.db.get(ActivityVersion, version_id)

    def activity(self, activity_id):
        return self.db.get(Activity, activity_id)

    def plan_scope_for_item(self, item_id):
        return self.db.execute(select(plans.c.institution_id, plans.c.data_origin)
            .select_from(items.join(revisions, revisions.c.id == items.c.plan_version_id)
                .join(plans, plans.c.id == revisions.c.plan_id))
            .where(items.c.id == str(item_id))).mappings().one_or_none()

    def player(self, player_id):
        from .models import Player
        return self.db.get(Player, str(player_id))

    def transition_item(self, item_id, expected_status, target, configuration=None):
        values = {'status': target, 'revision': items.c.revision + 1}
        if configuration is not None:
            values['configuration'] = configuration
        return self.db.execute(items.update().where(items.c.id == item_id, items.c.status == expected_status).values(**values)).rowcount

    def set_configuration(self, item_id, configuration):
        self.db.execute(items.update().where(items.c.id == item_id).values(configuration=configuration))

    def has_attempt_for_event(self, item_id, event_id):
        return bool(self.db.execute(select(attempts.c.id).select_from(attempts.join(rounds, attempts.c.round_id == rounds.c.id))
            .where(attempts.c.event_id == event_id, rounds.c.item_id == item_id)).first())

    def round_id(self, item_id, ordinal):
        return self.db.execute(select(rounds.c.id).where(rounds.c.item_id == item_id,
            rounds.c.ordinal == ordinal)).scalar_one_or_none()

    def attempt_count(self, round_id):
        return self.db.scalar(select(func.count()).select_from(attempts).where(attempts.c.round_id == round_id)) or 0

    def attempt_observations(self, round_id):
        return self.db.execute(select(attempts.c.attempt_no, PlayEvent.success, PlayEvent.details)
            .select_from(attempts.join(PlayEvent, PlayEvent.id == attempts.c.event_id))
            .where(attempts.c.round_id == str(round_id)).order_by(attempts.c.attempt_no)).mappings().all()

    def attempt_for_event(self, event_id):
        return self.db.execute(select(attempts).where(attempts.c.event_id == event_id)).mappings().one_or_none()

    def insert_attempt(self, attempt_id, round_id, event_id, attempt_no):
        self.db.execute(attempts.insert().values(id=attempt_id, round_id=round_id, event_id=event_id, attempt_no=attempt_no))

    def round_counts(self, item_id):
        completed = self.db.scalar(select(func.count()).select_from(rounds).where(
            rounds.c.item_id == item_id, rounds.c.state == 'completed')) or 0
        opened = bool(self.db.execute(select(rounds.c.id).where(rounds.c.item_id == item_id, rounds.c.state == 'open')).first())
        return completed, opened

    def completed_problem_window(self, *, player_id, institution_id, activity_version_id, level, data_origin):
        """Newest five valid distinct completed problems, never five raw events."""
        if data_origin != 'synthetic':
            raise ValueError('Only synthetic review records are eligible')
        player_id, institution_id, activity_version_id = map(str, (player_id, institution_id, activity_version_id))
        version = self.activity_version(activity_version_id)
        activity = self.activity(version.activity_id) if version else None
        slug = activity.slug if activity else None
        if (slug not in GAME_RULES or version.version != '1.0.0' or type(level) is not int
                or not 1 <= level <= len(GAME_RULES[slug][1])):
            return [], 'unsupported'
        # Same historical scope as independent_round_durations, retaining failed
        # first attempts, retries, support events, IDs and the final outcome.
        history = (select(PlayEvent.id.label('event_id'), PlayEvent.session_id, PlayEvent.received_at,
                          PlayEvent.event_type, PlayEvent.details, PlayEvent.round_index, PlayEvent.success,
                          PlaySession.mode, attempts.c.attempt_no, attempts.c.round_id,
                          rounds.c.ordinal, rounds.c.state)
            .select_from(PlayEvent)
            .join(PlaySession, PlaySession.id == PlayEvent.session_id)
            .join(PlaySessionContext, PlaySessionContext.session_id == PlaySession.id)
            .join(item_sessions, item_sessions.c.session_id == PlaySession.id)
            .join(items, items.c.id == item_sessions.c.item_id)
            .join(revisions, revisions.c.id == items.c.plan_version_id)
            .join(plans, plans.c.id == revisions.c.plan_id)
            .outerjoin(attempts, attempts.c.event_id == PlayEvent.id)
            .outerjoin(rounds, and_(rounds.c.id == attempts.c.round_id, rounds.c.item_id == items.c.id))
            .where(plans.c.player_id == player_id, plans.c.institution_id == institution_id,
                   plans.c.data_origin == 'synthetic', items.c.activity_version_id == activity_version_id,
                   PlaySession.player_id == player_id, PlaySession.activity_version_id == activity_version_id,
                   PlaySessionContext.environment == 'INSTITUTION', PlaySessionContext.institution_id == institution_id,
                   PlayEvent.event_type.in_(['round_result', 'support_interaction']))
            .order_by(PlayEvent.received_at.desc(), PlayEvent.id.desc()))
        supported = set()
        grouped = defaultdict(list)
        for row in self.db.execute(history):
            if row.event_type == 'support_interaction':
                if isinstance(row.details, dict):
                    identity = row.details.get('round_id')
                    if isinstance(identity, str) and row.details.get('kind') in ('hint_shown', 'answer_revealed'):
                        supported.add(identity)
            elif row.state == 'completed':
                grouped[row.round_id].append(row)
        unique = {}
        seen_ids = set()
        uncertain = False
        for round_id, rows in grouped.items():
            rows.sort(key=lambda r: r.attempt_no)
            final = rows[-1].details
            if not isinstance(final, dict) or final.get('level') != level:
                continue
            result = comparable_round(slug, level, rows, round_id in supported)
            if result is None:
                uncertain = True
                continue
            if result.problem_id in seen_ids or result.content in unique:
                continue
            seen_ids.add(result.problem_id)
            unique[result.content] = result
            if len(unique) == 5:
                break
        return list(unique.values()), 'uncertain' if uncertain else 'scoped'


    def independent_round_durations(self, *, player_id, institution_id, activity_version_id,
                                    level, data_origin):
        """Return newest independent first-try successes in the same scope.

        Attempt response duration is a whole-round duration only for an
        independently completed first attempt, because no earlier attempt or
        assistance occurred in that round. Other duration values are excluded.
        Synthetic and actual histories are never mixed.
        """
        rows = self.db.execute(select(PlayEvent.details, PlayEvent.duration_ms)
            .select_from(PlayEvent)
            .join(PlaySession, PlaySession.id == PlayEvent.session_id)
            .join(PlaySessionContext, PlaySessionContext.session_id == PlaySession.id)
            .join(attempts, attempts.c.event_id == PlayEvent.id)
            .join(rounds, rounds.c.id == attempts.c.round_id)
            .join(items, items.c.id == rounds.c.item_id)
            .join(item_sessions, and_(item_sessions.c.item_id == items.c.id,
                                      item_sessions.c.session_id == PlayEvent.session_id))
            .join(revisions, revisions.c.id == items.c.plan_version_id)
            .join(plans, plans.c.id == revisions.c.plan_id)
            .where(plans.c.player_id == str(player_id), plans.c.institution_id == str(institution_id),
                plans.c.data_origin == data_origin, items.c.activity_version_id == str(activity_version_id),
                PlaySession.player_id == str(player_id), PlaySession.activity_version_id == str(activity_version_id),
                PlaySessionContext.environment == 'INSTITUTION',
                PlaySessionContext.institution_id == str(institution_id),
                rounds.c.state == 'completed', attempts.c.attempt_no == 1,
                PlayEvent.event_type == 'round_result', PlayEvent.success.is_(True),
                PlayEvent.duration_ms.is_not(None), PlayEvent.duration_ms > 0)
            # Filter the JSON-backed attempt metadata after loading the scoped
            # SQL rows. A fixed candidate cap here can hide older matching
            # history whenever unrelated levels or assisted results dominate
            # the newest 500 events, producing a false cold start.
            .order_by(PlayEvent.received_at.desc())).mappings().all()
        values = []
        for row in rows:
            details = row['details'] if isinstance(row['details'], dict) else {}
            if (details.get('attempt_index') == 1 and details.get('used_hint') is False
                    and details.get('level') == level):
                duration = row['duration_ms']
                if type(duration) is int and duration > 0:
                    values.append(duration)
        return values[:10]

    def has_plan_schema(self):
        return inspect(self.db.connection()).has_table('phase01_item_sessions')


def _uuid(value: str) -> str:
    try:
        return str(UUID(value))
    except (ValueError, TypeError, AttributeError):
        raise Phase01Conflict('Invalid identifier') from None


def _item_for_player(db: Session, item_id: str, player_id: str):
    row = db.execute(select(items, plans.c.institution_id.label('plan_institution_id')).join(revisions, items.c.plan_version_id == revisions.c.id).join(
        plans, revisions.c.plan_id == plans.c.id).where(items.c.id == _uuid(item_id),
        plans.c.player_id == _uuid(player_id), plans.c.current_version == revisions.c.version)
        .with_for_update()).mappings().one_or_none()
    if row is None:
        raise Phase01Conflict('Plan item is unavailable')
    return row


def link_session(db: Session, *, player_id: str, item_id: str, session_id: str, institution_id: str) -> str:
    session_id, institution_id = _uuid(session_id), _uuid(institution_id)
    item = _item_for_player(db, item_id, player_id)
    session = db.get(PlaySession, session_id)
    context = db.get(PlaySessionContext, session_id)
    if (item['status'] != 'in_progress' or session is None or session.player_id != _uuid(player_id)
            or session.activity_version_id != item['activity_version_id'] or context is None
            or context.environment != 'INSTITUTION' or context.institution_id != institution_id
            or item['plan_institution_id'] != institution_id):
        raise Phase01Conflict('Session does not match the assigned activity and institution')
    previous = db.execute(select(item_sessions).where(item_sessions.c.session_id == session_id)).mappings().one_or_none()
    if previous:
        if previous['item_id'] == item['id']:
            return session_id
        raise Phase01Conflict('Session is linked to another item')
    if session.status != 'active':
        raise Phase01Conflict('A new link requires an active session')
    try:
        with db.begin_nested():
            db.execute(item_sessions.insert().values(item_id=item['id'], session_id=session_id))
    except IntegrityError:
        raise Phase01Conflict('Session is already linked') from None
    return session_id


def create_round(db: Session, *, item_id: str, player_id: str, round_id: str,
                 ordinal: int, created_at: datetime) -> str:
    round_id = _uuid(round_id)
    item = _item_for_player(db, item_id, player_id)
    if type(ordinal) is not int or ordinal < 1:
        raise Phase01Conflict('Round cannot be created')
    previous = db.execute(select(rounds).where(rounds.c.id == round_id)).mappings().one_or_none()
    if previous:
        if previous['item_id'] == item['id'] and previous['ordinal'] == ordinal:
            return round_id
        raise Phase01Conflict('Round identifier conflicts')
    if item['status'] != 'in_progress':
        raise Phase01Conflict('Round cannot be created')
    last = db.scalar(select(func.max(rounds.c.ordinal)).where(rounds.c.item_id == item['id'])) or 0
    open_round = db.execute(select(rounds.c.id).where(rounds.c.item_id == item['id'],
        rounds.c.state == 'open')).first()
    if ordinal != last + 1 or open_round:
        raise Phase01Conflict('Complete the previous round before starting the next')
    try:
        with db.begin_nested():
            db.execute(rounds.insert().values(id=round_id, item_id=item['id'], ordinal=ordinal,
                state='open', created_at=created_at))
    except IntegrityError:
        raise Phase01Conflict('Round identifier or ordinal already exists') from None
    return round_id


def link_attempt(db: Session, *, player_id: str, round_id: str, attempt_id: str,
                 event_id: str, attempt_no: int) -> str:
    round_id, attempt_id, event_id = _uuid(round_id), _uuid(attempt_id), _uuid(event_id)
    if type(attempt_no) is not int or attempt_no < 1:
        raise Phase01Conflict('Invalid attempt number')
    round_row = db.execute(select(rounds).where(rounds.c.id == round_id)).mappings().one_or_none()
    if round_row is None:
        raise Phase01Conflict('Round is unavailable')
    item = _item_for_player(db, round_row['item_id'], player_id)
    # Re-read after acquiring the item lock: completion and attempts must
    # serialize on the same row in databases that support row-level locking.
    round_row = db.execute(select(rounds).where(rounds.c.id == round_id).with_for_update()).mappings().one()
    existing = db.execute(select(attempts).where(attempts.c.id == attempt_id)).mappings().one_or_none()
    if existing:
        if (existing['round_id'], existing['event_id'], existing['attempt_no']) == (round_id, event_id, attempt_no):
            return attempt_id
        raise Phase01Conflict('Attempt identifier conflicts')
    if item['status'] != 'in_progress' or round_row['state'] != 'open':
        raise Phase01Conflict('Round is not open')
    event = db.get(PlayEvent, event_id)
    session = db.get(PlaySession, event.session_id) if event else None
    linked = db.execute(select(item_sessions.c.session_id).where(item_sessions.c.item_id == item['id'],
        item_sessions.c.session_id == event.session_id)).first() if event else None
    if (event is None or event.event_type != 'round_result' or session is None or linked is None
            or session.player_id != _uuid(player_id) or session.activity_version_id != item['activity_version_id']):
        raise Phase01Conflict('Event is not a result from an associated child session')
    last = db.scalar(select(func.max(attempts.c.attempt_no)).where(attempts.c.round_id == round_id)) or 0
    if attempt_no != last + 1:
        raise Phase01Conflict('Attempt number must follow the previous attempt')
    try:
        with db.begin_nested():
            db.execute(attempts.insert().values(id=attempt_id, round_id=round_id, event_id=event_id, attempt_no=attempt_no))
    except IntegrityError:
        raise Phase01Conflict('Attempt number or event is already linked') from None
    return attempt_id


def round_evidence(db: Session, *, player_id: str, round_id: str) -> dict:
    row = db.execute(select(rounds).where(rounds.c.id == _uuid(round_id))).mappings().one_or_none()
    if row is None:
        raise Phase01Conflict('Round is unavailable')
    _item_for_player(db, row['item_id'], player_id)
    row = db.execute(select(rounds).where(rounds.c.id == row['id']).with_for_update()).mappings().one()
    values = db.execute(select(PlayEvent.success).join(attempts, attempts.c.event_id == PlayEvent.id)
        .where(attempts.c.round_id == row['id']).order_by(attempts.c.attempt_no)).scalars().all()
    return {'round_id': row['id'], 'attempt_count': len(values),
            'first_result': values[0] if values else None, 'last_result': values[-1] if values else None,
            'state': row['state']}


def complete_round(db: Session, *, player_id: str, round_id: str) -> bool:
    evidence = round_evidence(db, player_id=player_id, round_id=round_id)
    if evidence['state'] == 'completed':
        return False
    if evidence['state'] != 'open' or not evidence['attempt_count']:
        raise Phase01Conflict('Round cannot be completed without a recorded attempt')
    result = db.execute(rounds.update().where(rounds.c.id == _uuid(round_id), rounds.c.state == 'open')
                        .values(state='completed'))
    if result.rowcount != 1:
        raise Phase01Conflict('Round state changed; retry the transaction')
    return True
