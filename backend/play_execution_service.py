"""Plan execution transitions; the caller owns the outer transaction."""
from datetime import datetime, timezone
import hashlib
import hmac
import secrets
from uuid import NAMESPACE_URL, UUID, uuid5

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.dialects.mysql import insert as mysql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from .models import (Activity, ActivityVersion, EnrolledChild, Institution, InstitutionPlayLease,
                     PlayEvent, PlaySession, PlaySessionContext, Player, TeacherChildAssignment,
                     TeacherInstitutionMembership, utcnow)
from .phase01_models import items, item_sessions, participation, plans, revisions, rounds
from .phase01_repository import (Phase01Conflict, PlayExecutionRepository, complete_round,
                                 create_round, link_attempt, link_session, round_evidence)
from .learning_validation import GAME_RULES
from .play_orchestration import FIVE_VERSION, decide_five
from .review_orchestration import POLICIES, validate_five_plan
from .play_policy import (PERSONAL_TIME_POLICY_VERSION, personal_time_baseline_ms,
                          effective_activity_config, plan_round_limit, should_suggest_answer_reveal,
                          validate_review_level)


def _freeze_personal_time_context(repo, problem, *, player_id, institution_id,
                                 activity_version_id, level, data_origin):
    """Attach a synthetic-only, sample-qualified baseline to a confirmed round."""
    if data_origin != 'synthetic':
        return problem
    samples = repo.independent_round_durations(player_id=player_id, institution_id=institution_id,
        activity_version_id=activity_version_id, level=level, data_origin=data_origin)
    result = dict(problem)
    result['time_policy_version'] = PERSONAL_TIME_POLICY_VERSION
    result['personal_time_sample_count'] = len(samples)
    result['personal_time_baseline_ms'] = personal_time_baseline_ms(samples)
    return result


class InstitutionLeaseInactive(Phase01Conflict):
    """The institution execution capability is expired or already consumed."""


def start_planned_item(db, *, player_id, institution_id, plan_id, item_id, session_id, data_origin,
                       institution_lease_id=None, institution_token_hash=None):
    """Link an existing or newly flushed session without committing it."""
    repo = PlayExecutionRepository(db)
    plan = repo.lock_plan(plan_id, player_id, institution_id, data_origin)
    if plan is None:
        raise Phase01Conflict('Plan not found')
    version_row = repo.plan_revision(plan)
    if version_row is None:
        raise Phase01Conflict('Plan revision is unavailable')
    item = repo.lock_item(item_id, version_row['id'])
    if item is None:
        raise Phase01Conflict('Plan item not found')
    linked = repo.session_link(item['id'], session_id)
    if linked and item['status'] == 'in_progress':
        session = repo.get_session(session_id)
        if session is not None and session.status == 'active':
            return dict(item)
        raise Phase01Conflict('Linked session has ended')
    if item['status'] not in ('pending', 'paused'):
        raise Phase01Conflict('Item is not available to start')
    previous = repo.prior_unfinished_item(item)
    active_item = repo.active_item(item['plan_version_id'])
    active_session = repo.active_session(item['id'])
    if previous or active_item or active_session:
        raise Phase01Conflict('Finish the current or previous activity first')
    configuration = dict(item['configuration'])
    grant = configuration.get('_institution_handoff_grant')
    scoped_grant = None
    for candidate_id, candidate_config in db.execute(select(items.c.id, items.c.configuration)).all():
        candidate_config = candidate_config if isinstance(candidate_config, dict) else {}
        candidate_grant = candidate_config.get('_institution_handoff_grant')
        if isinstance(candidate_grant, dict) and candidate_grant.get('lease_id') == institution_lease_id:
            scoped_grant = (candidate_id, candidate_grant)
            break
    if scoped_grant is not None and scoped_grant[0] != str(item_id):
        raise Phase01Conflict('Handoff lease is scoped to another plan item')
    if grant is not None and scoped_grant is None:
        raise Phase01Conflict('Handoff lease does not match its persisted grant')
    if grant is not None:
        expected = {'lease_id': institution_lease_id, 'token_hash': institution_token_hash,
            'plan_id': str(plan_id), 'plan_version': plan['current_version'], 'item_id': str(item_id),
            'activity_version_id': item['activity_version_id'], 'data_origin': data_origin}
        expected.pop('token_hash')
        if (not isinstance(grant, dict) or any(grant.get(key) != value for key, value in expected.items())
                or institution_token_hash is None):
            raise Phase01Conflict('Handoff lease is not authorized for this plan item')
    version = repo.activity_version(item['activity_version_id'])
    activity = repo.activity(version.activity_id) if version else None
    version_configuration = effective_activity_config(activity.slug if activity else '',
        version.config if version and isinstance(version.config, dict) else {})
    capabilities = version_configuration.get('capabilities')
    capabilities = capabilities if isinstance(capabilities, dict) else {}
    # Older review plans stored an explicit teacher-entered round_limit before
    # adjustment_mode was part of the request contract. Since auto plans are
    # forbidden from carrying round_limit, recover that persisted intent only
    # for teacher-planned, round-capable items with no competing policy marker.
    if (item['status'] == 'pending' and item.get('origin') == 'teacher_planned'
            and 'adjustment_mode' not in configuration
            and type(configuration.get('round_limit')) is int
            and plan_round_limit(configuration) is not None
            and capabilities.get('rounds') is True
            and 'review_decision' not in configuration
            and 'synthetic_difficulty' not in configuration):
        configuration['adjustment_mode'] = 'manual'
    if 'synthetic_difficulty' in configuration:
        if data_origin != 'synthetic' or item['origin'] != 'teacher_planned' or not activity:
            raise Phase01Conflict('Only a synthetic teacher plan can select this policy')
        try:
            validate_five_plan(configuration, activity.slug, version.version)
        except ValueError as error:
            raise Phase01Conflict(str(error)) from None
    if configuration.get('adjustment_mode') == 'auto' and item['status'] == 'pending':
        if data_origin != 'synthetic':
            raise Phase01Conflict('Automatic activity policy is only available for synthetic review')
        from .review_orchestration import initial_review_decision
        player = repo.player(player_id)
        try:
            configuration['review_decision'] = initial_review_decision(activity.slug if activity else '', player.age_band if player else None)
        except ValueError as error:
            raise Phase01Conflict(str(error)) from None
    if (item['status'] == 'pending' and configuration.get('adjustment_mode') in ('manual', 'auto')
            and activity and activity.slug in ('muk-jji-ppa', 'finger-count', 'number-play', 'pattern-order')):
        if plan_round_limit(configuration) is None:
            raise Phase01Conflict('A confirmed activity round limit is required')
        # The quantity is already fixed by the teacher or the original
        # cold-start decision. Pin the difficulty version independently.
        if 'synthetic_difficulty' in configuration:
            configuration['review_decision'] = {
                **configuration.get('review_decision', {}),
                'purpose': 'synthetic_review', 'policy_version': FIVE_VERSION,
                'initial_level': 1, 'round_limit': plan_round_limit(configuration),
                'quantity_policy': configuration.get('review_decision', {}).get('policy_version', 'teacher-manual'),
            }
        decision = configuration.get('review_decision') or {}
        first_problem = {'round_id': str(uuid5(NAMESPACE_URL, f"pikipick:plan-item:{item['id']}:round:1")),
            'round_ordinal': 1, 'level': decision.get('initial_level', 1) if isinstance(decision, dict) else 1,
            'problem_index': 0, 'activity_version_id': item['activity_version_id'],
            'decision_id': str(uuid5(NAMESPACE_URL, f"pikipick:plan-item:{item['id']}:decision:initial")),
            'policy_version': decision.get('policy_version', 'teacher-manual') if isinstance(decision, dict) else 'teacher-manual',
            'applied': False,
            'help_state': {'consecutive_valid_errors': 0, 'actual_hint_shown': False,
                'post_hint_valid_errors': 0, 'hint_emphasis_due': False,
                'answer_revealed': False, 'answer_reveal_suggested': False}}
        configuration['first_problem'] = _freeze_personal_time_context(repo, first_problem,
            player_id=player_id, institution_id=institution_id,
            activity_version_id=item['activity_version_id'], level=first_problem['level'], data_origin=data_origin)
    changed = repo.transition_item(item['id'], item['status'], 'in_progress', configuration)
    if changed != 1:
        raise Phase01Conflict('Item state changed')
    link_session(db, player_id=str(player_id), item_id=str(item_id), session_id=str(session_id), institution_id=str(institution_id))
    first = configuration.get('first_problem')
    if item['status'] == 'pending' and isinstance(first, dict):
        create_round(db, item_id=str(item_id), player_id=str(player_id), round_id=first['round_id'],
            ordinal=1, created_at=utcnow())
    return dict(repo.item(item['id']))


def validate_institution_lease_scope(db, *, lease_id, token_hash, planned, plan_id,
                                    item_id, activity_version_id, data_origin):
    """Enforce persisted handoff grants before creating any session row."""
    if not PlayExecutionRepository(db).has_plan_schema():
        return
    scoped = None
    for candidate_id, candidate_config in db.execute(select(items.c.id, items.c.configuration)).all():
        candidate_config = candidate_config if isinstance(candidate_config, dict) else {}
        grant = candidate_config.get('_institution_handoff_grant')
        if isinstance(grant, dict) and grant.get('lease_id') == str(lease_id):
            scoped = (str(candidate_id), grant)
            break
    if scoped is None:
        return
    candidate_id, grant = scoped
    expected = {'plan_id': str(plan_id) if plan_id else None,
        'item_id': str(item_id) if item_id else None,
        'activity_version_id': str(activity_version_id) if activity_version_id else None,
        'data_origin': data_origin}
    if (not planned or candidate_id != str(item_id)
            or any(grant.get(key) != value for key, value in expected.items())
            or not token_hash):
        raise Phase01Conflict('Handoff lease is restricted to its approved plan item')


def recover_session_start(db, *, payload, data_origin, hash_token):
    """Resolve an idempotent session-start retry before mutable work begins."""
    existing = db.scalar(select(PlaySession).where(
        PlaySession.client_session_id == str(payload.client_session_id)))
    if existing is None:
        return None
    if not payload.session_token or not hmac.compare_digest(existing.token_hash, hash_token(payload.session_token)):
        raise Phase01Conflict('Client session id already exists')
    version = db.get(ActivityVersion, existing.activity_version_id)
    activity = db.get(Activity, version.activity_id) if version else None
    stored_details = dict(existing.details) if isinstance(existing.details, dict) else {}
    stored_origin = stored_details.pop('data_origin', None)
    request_details = dict(payload.details) if isinstance(payload.details, dict) else {}
    # The source is server-owned. Ignore a client-supplied value on both the
    # create and idempotent-recovery paths, but never replay a newly tagged
    # session under a different trusted server origin.
    request_details.pop('data_origin', None)
    if activity is None or (payload.mode != existing.mode or payload.activity_slug != activity.slug
        or request_details != stored_details or stored_origin not in (None, data_origin)
        or payload.activity_version is not None and payload.activity_version != version.version
        or payload.player_id is not None and str(payload.player_id) != existing.player_id):
        raise Phase01Conflict('Session retry payload differs from the original')
    planned = payload.plan_id is not None or payload.plan_item_id is not None
    if planned:
        from .phase01_models import items as plan_items, item_sessions as plan_item_sessions, plans, revisions
        context = db.get(PlaySessionContext, existing.id)
        lease = db.get(InstitutionPlayLease, context.institution_lease_id) if context else None
        linked = db.execute(select(plan_item_sessions.c.item_id).join(plan_items,
            plan_items.c.id == plan_item_sessions.c.item_id).join(revisions,
            revisions.c.id == plan_items.c.plan_version_id).join(plans, plans.c.id == revisions.c.plan_id)
            .where(plan_item_sessions.c.session_id == existing.id, plan_items.c.id == str(payload.plan_item_id),
                plans.c.id == str(payload.plan_id), plans.c.player_id == existing.player_id,
                plans.c.data_origin == data_origin)).first()
        if (not lease or lease.status != 'claimed' or lease.expires_at <= utcnow()
                or not payload.institution_play_token
                or not hmac.compare_digest(lease.token_hash, hash_token(payload.institution_play_token)) or not linked):
            raise Phase01Conflict('Planned session retry does not match an active linked session')
        item = db.execute(select(plan_items).where(plan_items.c.id == str(payload.plan_item_id))).mappings().one()
        return {'session': existing, 'session_token': payload.session_token,
                'configuration': item['configuration'], 'recovered': True}
    return {'session': existing, 'session_token': payload.session_token,
            'configuration': None, 'recovered': True}


def persist_new_session_start(db, *, payload, player, activity_version, lease, legacy_schema,
                              data_origin, hash_token):
    """Create session, claim its capability and link its planned item atomically."""
    try:
        if player is None:
            player = Player(**({'id': str(payload.player_id)} if payload.player_id else {}), age_band=payload.age_band)
            db.add(player)
            db.flush()
        token = payload.session_token or secrets.token_urlsafe(32)
        session_details = dict(payload.details) if isinstance(payload.details, dict) else {}
        # Provenance is selected from trusted server configuration, not from
        # request JSON. Existing JSON storage avoids a schema change and lets
        # event provenance be derived through the owning session.
        session_details.pop('data_origin', None)
        session_details['data_origin'] = data_origin
        session = PlaySession(client_session_id=str(payload.client_session_id), player_id=player.id,
            activity_version_id=activity_version.id, token_hash=hash_token(token), mode=payload.mode, details=session_details)
        db.add(session)
        db.flush()
        if lease:
            lease.status = 'claimed'
            db.add(PlaySessionContext(session_id=session.id, environment='INSTITUTION',
                institution_id=lease.institution_id, institution_lease_id=lease.id))
        elif legacy_schema:
            db.add(PlaySessionContext(session_id=session.id, environment='HOME'))
        planned_item = None
        planned = payload.plan_id is not None or payload.plan_item_id is not None
        if planned:
            if lease is None:
                raise Phase01Conflict('A planned institution lease is required')
            planned_item = start_planned_item(db, player_id=player.id, institution_id=lease.institution_id,
                plan_id=payload.plan_id, item_id=payload.plan_item_id, session_id=session.id, data_origin=data_origin,
                institution_lease_id=lease.id, institution_token_hash=lease.token_hash)
        db.commit()
        return {'session': session, 'session_token': token,
                'configuration': planned_item['configuration'] if planned_item else None, 'recovered': False}
    except Exception:
        db.rollback()
        raise


def handoff_planned_session(db: Session, *, session_id: str, institution_token_hash: str,
                            request_id: str, next_lease_token_hash: str, next_lease_token: str,
                            data_origin: str, now: datetime | None = None) -> dict:
    """Atomically end a completed planned session and grant only its next item.

    The caller authenticates the session capability. The request token is
    supplied by the client only so an identical retry can recover the same
    lease; only its hash is persisted.
    """
    now = now or utcnow()
    repo = PlayExecutionRepository(db)
    session = db.execute(select(PlaySession).where(PlaySession.id == str(session_id)).with_for_update()).scalar_one_or_none()
    context = db.get(PlaySessionContext, str(session_id))
    if session is None or context is None or context.environment != 'INSTITUTION' or not context.institution_lease_id:
        raise Phase01Conflict('An institution planned session is required')
    lease = db.execute(select(InstitutionPlayLease).where(
        InstitutionPlayLease.id == context.institution_lease_id).with_for_update()).scalar_one_or_none()
    if lease is None or lease.player_id != session.player_id or lease.institution_id != context.institution_id:
        raise Phase01Conflict('Institution session context is invalid')
    if lease.token_hash != institution_token_hash:
        raise Phase01Conflict('Institution capability does not match the session')
    if lease.expires_at <= now:
        raise Phase01Conflict('Current institution capability has expired')

    enrolled = db.get(EnrolledChild, lease.child_id)
    institution = db.get(Institution, lease.institution_id)
    assignment = db.execute(select(TeacherChildAssignment.id).where(
        TeacherChildAssignment.teacher_id == lease.teacher_id,
        TeacherChildAssignment.player_id == lease.player_id,
        TeacherChildAssignment.is_active.is_(True))).first()
    membership = db.execute(select(TeacherInstitutionMembership.id).where(
        TeacherInstitutionMembership.teacher_id == lease.teacher_id,
        TeacherInstitutionMembership.institution_id == lease.institution_id,
        TeacherInstitutionMembership.is_active.is_(True))).first()
    if (enrolled is None or not enrolled.is_active or enrolled.player_id != lease.player_id
            or enrolled.institution_id != lease.institution_id or institution is None or not institution.is_active
            or assignment is None or membership is None):
        raise Phase01Conflict('Institution assignment is no longer authorized')

    item_id = repo.linked_item_id(session.id)
    if item_id is None:
        raise Phase01Conflict('Session is not linked to a planned item')
    item = repo.lock_item(item_id)
    if item is None:
        raise Phase01Conflict('Plan item is unavailable')
    revision = db.execute(select(revisions).where(revisions.c.id == item['plan_version_id']).with_for_update()).mappings().one_or_none()
    plan = db.execute(select(plans).where(plans.c.id == revision['plan_id']).with_for_update()).mappings().one_or_none() if revision else None
    if (plan is None or plan['player_id'] != session.player_id or plan['institution_id'] != lease.institution_id
            or plan['data_origin'] != data_origin or plan['current_version'] != revision['version']):
        raise Phase01Conflict('Plan scope is unavailable or changed')
    current_item = db.execute(select(items).where(items.c.id == item_id,
        items.c.plan_version_id == revision['id']).with_for_update()).mappings().one_or_none()
    if current_item is None:
        raise Phase01Conflict('Plan item is not in the current plan version')

    # An already committed request is recoverable only with the same request
    # identity and same client-held CSPRNG token candidate.
    existing_handoff = current_item['configuration'].get('_institution_handoff') if isinstance(current_item['configuration'], dict) else None
    if existing_handoff is not None:
        fingerprint = hashlib.sha256(next_lease_token_hash.encode('ascii')).hexdigest()
        if (not isinstance(existing_handoff, dict) or existing_handoff.get('request_id') != str(request_id)
                or existing_handoff.get('token_fingerprint') != fingerprint):
            raise Phase01Conflict('A different handoff is already recorded for this session')
        target_id = existing_handoff.get('next_item_id')
        if target_id is None:
            return {'completed': True, 'next_item': None, 'institution_play_token': None,
                    'expires_at': None, 'recovered': True}
        target = db.execute(select(items).where(items.c.id == target_id,
            items.c.plan_version_id == revision['id'])).mappings().one_or_none()
        grant = target['configuration'].get('_institution_handoff_grant') if target and isinstance(target['configuration'], dict) else None
        if not isinstance(grant, dict) or grant.get('request_id') != str(request_id):
            raise Phase01Conflict('Recorded handoff grant is unavailable')
        next_lease = db.get(InstitutionPlayLease, grant.get('lease_id'))
        if (next_lease is None or next_lease.token_hash != next_lease_token_hash
                or next_lease.expires_at <= now or next_lease.status not in ('active', 'claimed')):
            raise Phase01Conflict('Recorded handoff capability is unavailable')
        version = db.get(ActivityVersion, target['activity_version_id'])
        activity = repo.activity(version.activity_id) if version else None
        return {'completed': True, 'next_item': {'id': target['id'], 'activity_version_id': target['activity_version_id'],
            'activity_slug': activity.slug if activity else None, 'title': activity.title if activity else None},
            'institution_play_token': next_lease_token, 'expires_at': next_lease.expires_at.replace(tzinfo=timezone.utc).isoformat(),
            'recovered': True}

    if lease.status != 'claimed' or lease.expires_at <= now or session.status != 'active':
        raise Phase01Conflict('Current institution session is no longer active')
    if current_item['status'] != 'completed' or session.activity_version_id != current_item['activity_version_id']:
        raise Phase01Conflict('Current activity is not officially completed')
    version = db.get(ActivityVersion, current_item['activity_version_id'])
    activity = repo.activity(version.activity_id) if version else None
    version_config = effective_activity_config(activity.slug if activity else '',
        version.config if version and isinstance(version.config, dict) else {})
    capabilities = version_config.get('capabilities')
    capabilities = capabilities if isinstance(capabilities, dict) else {}
    if capabilities.get('rounds') is True:
        target_count = plan_round_limit(current_item['configuration'])
        completed, opened = repo.round_counts(item_id)
        if target_count is None or completed != target_count or opened:
            raise Phase01Conflict('Current activity completion evidence is incomplete')
    else:
        valid_completion = db.execute(select(PlayEvent.id).where(PlayEvent.session_id == session.id,
            PlayEvent.event_type.in_(('activity_completed', 'creative_work_completed'))).limit(1)).first()
        if valid_completion is None:
            raise Phase01Conflict('Current activity has no recorded completion evidence')
    linked_sessions = db.execute(select(PlaySession.id).join(PlaySessionContext,
        PlaySessionContext.session_id == PlaySession.id).where(
            PlaySessionContext.institution_lease_id == lease.id, PlaySession.id == session.id)).first()
    if linked_sessions is None:
        raise Phase01Conflict('Session is not bound to this institution lease')

    later = db.execute(select(items).where(items.c.plan_version_id == revision['id'],
        items.c.position > current_item['position']).order_by(items.c.position).with_for_update()).mappings().all()
    unfinished_before_next = db.execute(select(items.c.id).where(items.c.plan_version_id == revision['id'],
        items.c.position < current_item['position'], items.c.status.not_in(('completed', 'cancelled')))).first()
    if unfinished_before_next:
        raise Phase01Conflict('An earlier plan item is unfinished')
    target = next((row for row in later if row['status'] in ('pending', 'paused')), None)
    if any(row['status'] == 'in_progress' for row in later):
        raise Phase01Conflict('A later plan item is already active')
    if target is not None:
        if target['status'] in ('completed', 'cancelled', 'paused'):
            raise Phase01Conflict('Next plan item is not available')
        if any(row['status'] == 'pending' for row in later if row['position'] < target['position']):
            raise Phase01Conflict('Plan order does not allow this item yet')

    # A new lease never extends the original authorization window.
    expires_at = lease.expires_at
    if expires_at <= now:
        raise Phase01Conflict('Current institution capability has expired')
    next_lease_id = str(uuid5(NAMESPACE_URL, f'pikipick:handoff:{request_id}')) if target else None
    source_configuration = dict(current_item['configuration'])
    source_configuration['_institution_handoff'] = {'request_id': str(request_id),
        'token_fingerprint': hashlib.sha256(next_lease_token_hash.encode('ascii')).hexdigest(),
        'next_item_id': target['id'] if target else None,
        'next_lease_id': next_lease_id, 'expires_at': expires_at.replace(tzinfo=timezone.utc).isoformat()}
    updated = db.execute(items.update().where(items.c.id == current_item['id'], items.c.revision == current_item['revision'])
        .values(configuration=source_configuration, revision=items.c.revision + 1)).rowcount
    if updated != 1:
        raise Phase01Conflict('Plan item changed during handoff')

    if target is not None:
        existing_grant = target['configuration'].get('_institution_handoff_grant') if isinstance(target['configuration'], dict) else None
        if existing_grant is not None:
            raise Phase01Conflict('Next item already has an institution handoff grant')
        next_lease = InstitutionPlayLease(id=next_lease_id, institution_id=lease.institution_id,
            teacher_id=lease.teacher_id, child_id=lease.child_id, player_id=lease.player_id,
            token_hash=next_lease_token_hash, status='active', expires_at=expires_at)
        db.add(next_lease)
        target_configuration = dict(target['configuration'])
        target_configuration['_institution_handoff_grant'] = {'request_id': str(request_id),
            'lease_id': next_lease_id,
            'plan_id': plan['id'], 'plan_version': plan['current_version'], 'item_id': target['id'],
            'activity_version_id': target['activity_version_id'], 'data_origin': data_origin,
            'source_session_id': session.id, 'source_item_id': current_item['id'],
            'expires_at': expires_at.replace(tzinfo=timezone.utc).isoformat()}
        updated = db.execute(items.update().where(items.c.id == target['id'], items.c.revision == target['revision'])
            .values(configuration=target_configuration, revision=items.c.revision + 1)).rowcount
        if updated != 1:
            raise Phase01Conflict('Next plan item changed during handoff')

    # Preserve the established end-event contract, while keeping lease closure,
    # scope grant, and event in this same handoff transaction.
    sequence = (db.scalar(select(func.max(PlayEvent.sequence)).where(PlayEvent.session_id == session.id)) or 0) + 1
    end_id = str(uuid5(NAMESPACE_URL, f'pikipick:handoff-end:{request_id}'))
    end_event = db.scalar(select(PlayEvent).where(PlayEvent.session_id == session.id,
        PlayEvent.client_event_id == end_id))
    if end_event is None:
        end_event = PlayEvent(id=str(uuid5(NAMESPACE_URL, f'pikipick:event:{end_id}')),
            session_id=session.id, client_event_id=end_id, sequence=sequence, event_type='session_ended',
            occurred_at=now, details={'handoff_request_id': str(request_id)})
        db.add(end_event)
    session.status = 'completed'
    session.ended_at = now
    lease.status = 'ended'
    lease.ended_at = now
    from .reward_service import reconcile_rewards
    sync_play_event_to_plan(db, session=session, event=end_event)
    reconcile_rewards(db, session.player_id, session.id)
    db.flush()
    db.commit()
    if target is None:
        return {'completed': True, 'next_item': None, 'institution_play_token': None,
                'expires_at': None, 'recovered': False}
    version = db.get(ActivityVersion, target['activity_version_id'])
    activity = repo.activity(version.activity_id) if version else None
    return {'completed': True, 'next_item': {'id': target['id'], 'activity_version_id': target['activity_version_id'],
        'activity_slug': activity.slug if activity else None, 'title': activity.title if activity else None},
        'institution_play_token': next_lease_token, 'expires_at': expires_at.replace(tzinfo=timezone.utc).isoformat(),
        'recovered': False}


def transition_planned_item(db, *, player_id, institution_id, plan_id, item_id, transition, data_origin):
    """Pause or complete an item using its recorded rounds and one transaction."""
    repo = PlayExecutionRepository(db)
    try:
        plan = repo.lock_plan(plan_id, player_id, institution_id, data_origin)
        if plan is None:
            raise Phase01Conflict('Plan not found')
        revision = repo.plan_revision(plan)
        item = repo.lock_item(item_id, revision['id']) if revision else None
        if item is None:
            raise Phase01Conflict('Plan item not found')
        target = 'paused' if transition == 'pause' else 'completed'
        if item['status'] == target:
            return dict(item)
        if item['status'] != 'in_progress':
            raise Phase01Conflict('Item has not started')
        if repo.active_session(item['id']):
            raise Phase01Conflict('End the active session first')
        if transition == 'complete':
            required = plan_round_limit(item['configuration'])
            if required is None:
                raise Phase01Conflict('Explicit round limit is required for completion')
            completed, opened = repo.round_counts(item['id'])
            if completed < required or opened:
                raise Phase01Conflict('Required logical rounds are not complete')
        if repo.transition_item(item['id'], 'in_progress', target) != 1:
            raise Phase01Conflict('Plan item state changed')
        result = dict(repo.item(item['id']))
        db.commit()
        return result
    except Exception:
        db.rollback()
        raise


def _locked_round_context(db, *, player_id, institution_id, plan_id, item_id, data_origin):
    repo = PlayExecutionRepository(db)
    plan = repo.lock_plan(plan_id, player_id, institution_id, data_origin)
    revision = repo.plan_revision(plan) if plan is not None else None
    item = repo.lock_item(item_id, revision['id']) if revision is not None else None
    if item is None:
        raise Phase01Conflict('Plan item is unavailable')
    return repo, plan, item


def start_planned_round(db, *, player_id, institution_id, plan_id, item_id, round_id, ordinal, data_origin):
    """Own round eligibility, idempotency and commit for the legacy detail API."""
    try:
        repo, _plan, item = _locked_round_context(db, player_id=player_id, institution_id=institution_id,
            plan_id=plan_id, item_id=item_id, data_origin=data_origin)
        limit = plan_round_limit(item['configuration'])
        if type(limit) is int and ordinal > limit:
            raise Phase01Conflict('Round exceeds the configured limit')
        active = db.execute(select(PlaySession.id).join(item_sessions, item_sessions.c.session_id == PlaySession.id)
            .where(item_sessions.c.item_id == item['id'], PlaySession.status == 'active')).first()
        previous = repo.round_id(item['id'], ordinal)
        if not active and previous is None:
            raise Phase01Conflict('An active linked session is required')
        create_round(db, item_id=str(item_id), player_id=str(player_id), round_id=str(round_id),
                     ordinal=ordinal, created_at=utcnow())
        result = round_evidence(db, player_id=str(player_id), round_id=str(round_id))
        db.commit()
        return result
    except Exception:
        db.rollback()
        raise


def record_planned_attempt(db, *, player_id, institution_id, plan_id, item_id, round_id,
                           attempt_id, event_id, attempt_no, data_origin):
    """Own attempt eligibility, event association and transaction boundary."""
    try:
        repo, _plan, item = _locked_round_context(db, player_id=player_id, institution_id=institution_id,
            plan_id=plan_id, item_id=item_id, data_origin=data_origin)
        round_row = db.execute(select(rounds).where(rounds.c.id == str(round_id),
            rounds.c.item_id == item['id']).with_for_update()).first()
        if round_row is None:
            raise Phase01Conflict('Round is unavailable')
        link_attempt(db, player_id=str(player_id), round_id=str(round_id), attempt_id=str(attempt_id),
                     event_id=str(event_id), attempt_no=attempt_no)
        result = round_evidence(db, player_id=str(player_id), round_id=str(round_id))
        db.commit()
        return result
    except Exception:
        db.rollback()
        raise


def finish_planned_round(db, *, player_id, institution_id, plan_id, item_id, round_id, data_origin):
    """Own round completion eligibility and its single commit/rollback boundary."""
    try:
        _repo, _plan, item = _locked_round_context(db, player_id=player_id, institution_id=institution_id,
            plan_id=plan_id, item_id=item_id, data_origin=data_origin)
        round_row = db.execute(select(rounds).where(rounds.c.id == str(round_id),
            rounds.c.item_id == item['id']).with_for_update()).mappings().one_or_none()
        if round_row is None:
            raise Phase01Conflict('Round is unavailable')
        if item['status'] != 'in_progress' and round_row['state'] != 'completed':
            raise Phase01Conflict('Item is not in progress')
        complete_round(db, player_id=str(player_id), round_id=str(round_id))
        result = round_evidence(db, player_id=str(player_id), round_id=str(round_id))
        db.commit()
        return result
    except Exception:
        db.rollback()
        raise


def record_planned_support(db, *, player_id, institution_id, plan_id, item_id, round_id,
                           data_origin, institution_token_hash, client_event_id, kind,
                           active_elapsed_ms=None):
    """Persist an actual child support interaction against its confirmed round.

    The event and current help projection share one transaction. Timed prompts
    are deliberately limited to the existing synthetic review policy; ordinary
    child requested support is recorded for either data origin.
    """
    repo = PlayExecutionRepository(db)
    try:
        plan = repo.lock_plan(plan_id, player_id, institution_id, data_origin)
        revision = repo.plan_revision(plan) if plan is not None else None
        item = repo.lock_item(item_id, revision['id']) if revision is not None else None
        if item is None:
            raise Phase01Conflict('Plan item is unavailable')
        links = db.scalars(select(PlaySession).join(item_sessions,
            item_sessions.c.session_id == PlaySession.id).where(
                item_sessions.c.item_id == item['id'], PlaySession.status == 'active')
            .order_by(PlaySession.started_at).with_for_update()).all()
        if len(links) != 1:
            raise Phase01Conflict('Exactly one active planned session is required')
        session = links[0]
        context = db.get(PlaySessionContext, session.id)
        lease = db.get(InstitutionPlayLease, context.institution_lease_id) if context else None
        now = utcnow()
        if (context is None or context.environment != 'INSTITUTION' or context.institution_id != str(institution_id)
                or lease is None or lease.player_id != str(player_id) or lease.institution_id != str(institution_id)
                or lease.status != 'claimed' or lease.expires_at <= now
                or not hmac.compare_digest(lease.token_hash, institution_token_hash)):
            raise Phase01Conflict('An active child play capability is required')
        if item['status'] != 'in_progress' or session.activity_version_id != item['activity_version_id']:
            raise Phase01Conflict('Planned activity is not in progress')

        existing = db.scalar(select(PlayEvent).where(PlayEvent.session_id == session.id,
            PlayEvent.client_event_id == str(client_event_id)))
        expected_details = {'kind': kind, 'round_id': str(round_id)}
        if active_elapsed_ms is not None:
            expected_details.update(active_elapsed_ms=active_elapsed_ms,
                time_quality='client_monotonic_foreground')
        if existing is not None:
            if (existing.event_type != 'support_interaction' or existing.round_index is None
                    or existing.details != expected_details):
                raise Phase01Conflict('Support event identifier conflicts with existing data')
            return {'client_event_id': str(client_event_id), 'sequence': existing.sequence,
                    'round_id': str(round_id), 'recorded': True}

        round_row = db.execute(select(rounds).where(rounds.c.id == str(round_id),
            rounds.c.item_id == item['id']).with_for_update()).mappings().one_or_none()
        if round_row is None or round_row['state'] != 'open':
            raise Phase01Conflict('Support can only be recorded for the current open round')
        configuration = item['configuration'] if isinstance(item['configuration'], dict) else {}
        key = 'current_problem'
        current = configuration.get(key)
        if not isinstance(current, dict) and round_row['ordinal'] == 1:
            key, current = 'first_problem', configuration.get('first_problem')
        if (not isinstance(current, dict) or current.get('round_id') != str(round_id)
                or current.get('round_ordinal') != round_row['ordinal']):
            raise Phase01Conflict('Support does not match the server-confirmed problem')

        help_state = current.get('help_state')
        help_state = dict(help_state) if isinstance(help_state, dict) else {}
        defaults = {'help_requested': False, 'actual_hint_shown': False, 'hint_open': False,
            'answer_revealed': False, 'hint_emphasis_due': False, 'help_review_due': False,
            'answer_reveal_suggested': False, 'consecutive_valid_errors': 0,
            'post_hint_valid_errors': 0, 'active_elapsed_ms': None, 'time_quality': 'unavailable'}
        for field, value in defaults.items():
            help_state.setdefault(field, value)
        previous_elapsed = help_state.get('active_elapsed_ms')
        if active_elapsed_ms is not None:
            if (type(active_elapsed_ms) is not int or active_elapsed_ms < 0
                    or type(previous_elapsed) is int and active_elapsed_ms < previous_elapsed):
                raise Phase01Conflict('Active time checkpoint is invalid or stale')
            help_state['active_elapsed_ms'] = active_elapsed_ms
            help_state['time_quality'] = 'client_monotonic_foreground'

        if kind == 'hint_shown':
            help_state['help_requested'] = True
            help_state['actual_hint_shown'] = True
            help_state['hint_open'] = True
            help_state['hint_emphasis_due'] = False
            help_state['help_review_due'] = False
        elif kind == 'hint_closed':
            help_state['hint_open'] = False
        elif kind == 'answer_revealed':
            if help_state.get('answer_reveal_suggested') is not True:
                raise Phase01Conflict('Answer guidance is not currently available')
            help_state['help_requested'] = True
            help_state['actual_hint_shown'] = True
            help_state['hint_open'] = True
            help_state['answer_revealed'] = True
            help_state['answer_reveal_suggested'] = False
            help_state['hint_emphasis_due'] = False
            help_state['help_review_due'] = False
        elif kind in ('time_help_emphasis', 'time_help_prompt'):
            if data_origin != 'synthetic':
                raise Phase01Conflict('Timed review support is not enabled for this policy source')
            baseline = current.get('personal_time_baseline_ms')
            if (current.get('time_policy_version') != PERSONAL_TIME_POLICY_VERSION
                    or type(baseline) not in (int, float) or baseline <= 0
                    or active_elapsed_ms is None):
                raise Phase01Conflict('A qualified synthetic time baseline is required')
            threshold = baseline * (1.5 if kind == 'time_help_emphasis' else 2)
            if active_elapsed_ms < threshold:
                raise Phase01Conflict('Measured active time has not reached the support threshold')
            if kind == 'time_help_emphasis':
                help_state['hint_emphasis_due'] = True
            else:
                help_state['help_review_due'] = True
        else:
            raise Phase01Conflict('Unsupported support interaction')

        sequence = (db.scalar(select(func.max(PlayEvent.sequence)).where(
            PlayEvent.session_id == session.id)) or 0) + 1
        event = PlayEvent(session_id=session.id, client_event_id=str(client_event_id), sequence=sequence,
            event_type='support_interaction', round_index=round_row['ordinal'], success=None, score=None,
            duration_ms=None, details=expected_details, occurred_at=now, received_at=now)
        db.add(event)
        configuration[key] = {**current, 'help_state': help_state}
        repo.set_configuration(item['id'], configuration)
        db.flush()
        db.commit()
        return {'client_event_id': str(client_event_id), 'sequence': sequence,
                'round_id': str(round_id), 'recorded': True}
    except Exception:
        db.rollback()
        raise


def read_planned_round_progress(db, item):
    """Project recorded progress without creating rounds or changing state."""
    configuration = item['configuration']
    if not isinstance(configuration, dict):
        return None
    if item['status'] == 'pending':
        return None
    version = db.get(ActivityVersion, item['activity_version_id'])
    if version is None:
        raise Phase01Conflict('Activity version is unavailable')
    activity = db.get(Activity, version.activity_id)
    activity_config = effective_activity_config(activity.slug if activity else '',
        version.config if isinstance(version.config, dict) else {})
    capabilities = activity_config.get('capabilities')
    if not isinstance(capabilities, dict) or capabilities.get('rounds') is not True:
        return None
    target = plan_round_limit(configuration)
    if target is None:
        if not isinstance(configuration.get('first_problem'), dict):
            return None
        raise Phase01Conflict('Confirmed round target is unavailable')
    completed, _ = PlayExecutionRepository(db).round_counts(item['id'])
    if completed > target:
        raise Phase01Conflict('Completed rounds exceed the confirmed target')
    return {'confirmed': target, 'completed': completed, 'remaining': target - completed}


def _five_recommendation(repo, *, session, scope, activity, version, event, configuration, level, item_id):
    options = configuration.get('synthetic_difficulty')
    if not isinstance(options, dict) or options.get('policy_version') != FIVE_VERSION:
        raise Phase01Conflict('Missing versioned synthetic plan settings')
    window = repo.completed_problem_window(player_id=session.player_id, institution_id=scope['institution_id'],
        activity_version_id=version.id, data_origin=scope['data_origin'], level=level)
    rules = GAME_RULES[activity.slug][1]
    next_rule = rules[level] if level < len(rules) else None
    ready = next_rule is not None and next_rule in options.get('prerequisite_rules', [])
    # A malformed or unlinked current result cannot borrow a previous window.
    samples, quality = window
    if not samples or samples[0].event_id != event.id:
        quality = 'uncertain'
    result = decide_five((samples, quality), level=level, slug=activity.slug,
        teacher_range=options.get('teacher_range'), prerequisites=ready)
    return {'level': result['proposed_level'], 'recommended_level': result['proposed_level'],
            'reason': result['reason'], 'independent': result['independent'], 'support': result['support'],
            'observation_count': len(samples), 'quality': quality,
            'sample_event_ids': [sample.event_id for sample in samples],
            'sample_problem_ids': [sample.problem_id for sample in samples],
            'next_rule': next_rule, 'prerequisite_confirmed': ready,
            'teacher_range': options.get('teacher_range'),
            'decision_id': str(uuid5(NAMESPACE_URL, f"pikipick:decision:{item_id}:{event.id}")),
            'application_state': 'no_next_problem'}


def sync_play_event_to_plan(db: Session, *, session: PlaySession, event: PlayEvent) -> str | None:
    """Apply an already-validated source event to its linked plan item atomically.

    Only Activity Version declarations drive optional round and completion
    behavior. An unlinked session remains a normal legacy/free session.
    """
    repo = PlayExecutionRepository(db)
    item_id = repo.linked_item_id(session.id)
    if item_id is None:
        return None
    item = repo.lock_item(item_id)
    if item is None:
        raise Phase01Conflict('Linked plan item is unavailable')
    if item['activity_version_id'] != session.activity_version_id:
        raise Phase01Conflict('Plan item activity version does not match session')
    # An already projected result must not create a second next-round decision
    # or be validated against the newer current problem on a network retry.
    if event.event_type == 'round_result' and repo.has_attempt_for_event(item_id, event.id):
        return item['status']
    # Finishing the transport session after the activity was completed is
    # still valid; it must not undo or repeat the completed transition.
    if item['status'] == 'completed' and event.event_type == 'session_ended':
        return item['status']
    if item['status'] in ('completed', 'cancelled'):
        raise Phase01Conflict('Plan item is no longer active')
    version = repo.activity_version(session.activity_version_id)
    activity = repo.activity(version.activity_id) if version else None
    config = effective_activity_config(activity.slug if activity else '',
        version.config if version and isinstance(version.config, dict) else {})
    capabilities = config.get('capabilities')
    capabilities = capabilities if isinstance(capabilities, dict) else {}

    if event.event_type == 'round_result' and capabilities.get('rounds') is True:
        if type(event.round_index) is not int or event.round_index < 1:
            raise Phase01Conflict('A round-enabled activity needs a positive round index')
        first_problem = item['configuration'].get('first_problem') if isinstance(item['configuration'], dict) else None
        current_problem = item['configuration'].get('current_problem') if isinstance(item['configuration'], dict) else None
        if event.round_index > 1 and isinstance(current_problem, dict):
            if current_problem.get('round_ordinal') != event.round_index:
                raise Phase01Conflict('Result does not match the current planned round')
            activity = repo.activity(version.activity_id) if version else None
            prefixes = {'muk-jji-ppa': 'muk', 'finger-count': 'count', 'number-play': 'number', 'pattern-order': 'pattern'}
            prefix = prefixes.get(activity.slug) if activity else None
            details = event.details if isinstance(event.details, dict) else {}
            expected_problem = f"{prefix}-{current_problem.get('level')}-{current_problem.get('problem_index')}"
            if not prefix or details.get('problem_id') != expected_problem or details.get('level') != current_problem.get('level'):
                raise Phase01Conflict('Result does not match the confirmed planned problem')
        if event.round_index == 1 and isinstance(first_problem, dict):
            activity = repo.activity(version.activity_id) if version else None
            prefixes = {'muk-jji-ppa': 'muk', 'finger-count': 'count', 'number-play': 'number', 'pattern-order': 'pattern'}
            prefix = prefixes.get(activity.slug) if activity else None
            details = event.details if isinstance(event.details, dict) else {}
            expected_problem = f"{prefix}-{first_problem.get('level')}-{first_problem.get('problem_index')}"
            if not prefix or details.get('problem_id') != expected_problem or details.get('level') != first_problem.get('level'):
                raise Phase01Conflict('Result does not match the confirmed first problem')
        round_id = str(uuid5(NAMESPACE_URL, f'pikipick:plan-item:{item_id}:round:{event.round_index}'))
        preexisting = repo.round_id(item_id, event.round_index)
        if preexisting is None:
            create_round(db, item_id=item_id, player_id=session.player_id, round_id=round_id,
                         ordinal=event.round_index, created_at=event.received_at)
        count = repo.attempt_count(round_id)
        # A round explicitly created through the detailed round API uses its
        # caller-supplied attempts. Preserve that contract; automatic event
        # projection owns rounds it creates and later attempts on those rounds.
        configured_first = item['configuration'].get('first_problem') if isinstance(item['configuration'], dict) else None
        is_server_first = isinstance(configured_first, dict) and configured_first.get('round_id') == round_id
        is_server_current = isinstance(current_problem, dict) and current_problem.get('round_id') == round_id
        if preexisting is None or count > 0 or is_server_first or is_server_current:
            attempt_id = str(uuid5(NAMESPACE_URL, f'pikipick:attempt:{event.id}'))
            duplicate = repo.attempt_for_event(event.id)
            if duplicate is not None:
                if (duplicate['id'], duplicate['round_id']) != (attempt_id, round_id):
                    raise Phase01Conflict('Play event is already linked to a different attempt')
            else:
                # The enclosing event transaction supplies atomicity. Avoid a
                # nested savepoint here: its implicit flush can capture unrelated
                # pending reward rows and misreport their integrity errors.
                repo.insert_attempt(attempt_id, round_id, event.id, count + 1)
            if event.success is True and config.get('round_completes_on_success') is True:
                complete_round(db, player_id=session.player_id, round_id=round_id)

        item_config = dict(item['configuration']) if isinstance(item['configuration'], dict) else {}
        plan_scope = repo.plan_scope_for_item(item_id)
        if event.event_type == 'round_result' and plan_scope is not None:
            candidate = item_config.get('current_problem')
            candidate_key = 'current_problem'
            if not isinstance(candidate, dict) and event.round_index == 1:
                candidate, candidate_key = item_config.get('first_problem'), 'first_problem'
            if isinstance(candidate, dict) and candidate.get('round_ordinal') == event.round_index:
                observations = repo.attempt_observations(str(candidate['round_id']))
                consecutive_errors = 0
                prior_help = candidate.get('help_state')
                prior_help = dict(prior_help) if isinstance(prior_help, dict) else {}
                actual_hint_shown = prior_help.get('actual_hint_shown') is True
                post_hint_errors = 0
                answer_revealed = prior_help.get('answer_revealed') is True
                for observation in observations:
                    details = observation['details'] if isinstance(observation['details'], dict) else {}
                    if details.get('used_hint') is True or details.get('help_stage') in ('hint', 'answer_revealed'):
                        actual_hint_shown = True
                    if details.get('help_stage') == 'answer_revealed':
                        answer_revealed = True
                    if observation['success'] is False:
                        consecutive_errors += 1
                        if details.get('used_hint') is True or details.get('help_stage') in ('hint', 'answer_revealed'):
                            post_hint_errors += 1
                    elif observation['success'] is True:
                        consecutive_errors = 0
                help_state = {**{'help_requested': False, 'actual_hint_shown': False, 'hint_open': False,
                    'consecutive_valid_errors': 0, 'post_hint_valid_errors': 0,
                    'hint_emphasis_due': False, 'help_review_due': False, 'answer_revealed': False,
                    'answer_reveal_suggested': False, 'active_elapsed_ms': None, 'time_quality': 'unavailable'},
                    **prior_help}
                help_state.update(consecutive_valid_errors=consecutive_errors,
                    actual_hint_shown=actual_hint_shown, post_hint_valid_errors=post_hint_errors,
                    answer_revealed=answer_revealed)
                observed_active = (event.details.get('round_active_elapsed_ms')
                    if isinstance(event.details, dict) else None)
                if type(observed_active) is int and 0 <= observed_active <= 2147483647:
                    previous_active = help_state.get('active_elapsed_ms')
                    help_state['active_elapsed_ms'] = max(observed_active,
                        previous_active if type(previous_active) is int and previous_active >= 0 else 0)
                    help_state['time_quality'] = 'client_monotonic_foreground'
                decision = item_config.get('review_decision')
                is_provisional_review = (plan_scope['data_origin'] == 'synthetic'
                    and isinstance(decision, dict) and decision.get('purpose') == 'synthetic_review')
                if is_provisional_review:
                    help_state['hint_emphasis_due'] = (help_state.get('hint_emphasis_due') is True
                        or consecutive_errors >= 2)
                    help_state['answer_reveal_suggested'] = (not answer_revealed and
                        should_suggest_answer_reveal(actual_hint_shown=actual_hint_shown,
                            post_hint_valid_errors=post_hint_errors))
                candidate = {**candidate, 'help_state': help_state}
                item_config[candidate_key] = candidate
                repo.set_configuration(item_id, item_config)
        # The first decision has its own persistent slot. Only a validated
        # attempt can acknowledge it, never a hint or a tutorial event.
        if event.round_index == 1:
            first = item_config.get('first_problem')
            if isinstance(first, dict) and first.get('round_id') == round_id and not first.get('applied'):
                item_config['first_problem'] = {**first, 'applied': True, 'applied_event_id': event.id}
                repo.set_configuration(item_id, item_config)
        current = item_config.get('current_problem')
        if isinstance(current, dict) and current.get('round_ordinal') == event.round_index and not current.get('applied'):
            applied = {**current, 'applied': True, 'applied_event_id': event.id}
            if current.get('policy_version') == FIVE_VERSION and 'recommendation' in current:
                receipt = {**current['recommendation'], 'applied': True,
                           'applied_event_id': event.id, 'application_state': 'result_received'}
                applied['recommendation'] = receipt
                item_config['review_recommendation'] = receipt
            history = list(item_config.get('decision_history', []))
            if not any(isinstance(entry, dict) and entry.get('decision_id') == applied.get('decision_id') for entry in history):
                history.append(applied)
            item_config['decision_history'] = history
            item_config['current_problem'] = applied
            repo.set_configuration(item_id, item_config)
        decision = item_config.get('review_decision')
        limits = None
        five = isinstance(decision, dict) and decision.get('policy_version') == FIVE_VERSION
        if (plan_scope and plan_scope['data_origin'] == 'synthetic'
                and isinstance(decision, dict) and decision.get('purpose') == 'synthetic_review'):
            if five and item['origin'] != 'teacher_planned':
                raise Phase01Conflict('This policy requires a synthetic teacher plan')
            from .play_orchestration import Observation, Policy, decide_next, observe_event
            activity = repo.activity(version.activity_id) if version else None
            limits = POLICIES.get(activity.slug) if activity else None
            observations = list(item_config.get('review_observations', []))
            if limits and not any(value.get('event_id') == event.id for value in observations if isinstance(value, dict)):
                observed = observe_event(event)
                observations.append({'event_id': event.id, 'success': observed.success,
                    'attempt': observed.attempt, 'used_hint': observed.used_hint,
                    'duration_ms': observed.duration_ms})
                observations = observations[-30:]
                item_config['review_observations'] = observations
                if observed.success is True:
                    current = item_config.get('current_problem')
                    previous_level = int(current.get('level', decision['initial_level'])) if isinstance(current, dict) else int(decision['initial_level'])
                    if five:
                        proposed = _five_recommendation(repo, session=session, scope=plan_scope,
                            activity=activity, version=version, event=event, configuration=item_config,
                            level=previous_level, item_id=item_id)
                    else:
                        history = [Observation(value['success'], value['attempt'], value['used_hint'], value['duration_ms'])
                                   for value in observations]
                        proposed = decide_next(history, current_level=previous_level,
                            current_rounds=int(decision['round_limit']),
                            policy=Policy(1, limits.maximum_level, limits.minimum, limits.maximum))
                        # Never set a total below completed/current rounds. This is
                        # a recommendation for the next problem, not a live change.
                        proposed['round_limit'] = max(min(event.round_index, limits.maximum), proposed['round_limit'])
                    item_config['review_recommendation'] = {**proposed,
                        'previous_level': previous_level, 'after_round': event.round_index,
                        'source_event_id': event.id, 'applied': False,
                        'policy_version': decision['policy_version']}
                repo.set_configuration(item_id, item_config)

        # A recommendation does not change the approved target. Manual and
        # review plans advance against the same persisted completion limit.
        first = item_config.get('first_problem')
        target = plan_round_limit(item_config)
        if (event.success is True and config.get('round_completes_on_success') is True
                and isinstance(first, dict) and target is not None and event.round_index < target):
            previous = item_config.get('current_problem', first)
            if not isinstance(previous, dict) or previous.get('round_ordinal') != event.round_index:
                raise Phase01Conflict('Result does not match the current planned round')
            recommendation = item_config.get('review_recommendation')
            use_review = (isinstance(decision, dict) and decision.get('purpose') == 'synthetic_review'
                          and isinstance(recommendation, dict)
                          and recommendation.get('source_event_id') == event.id and limits is not None)
            level = previous['level']
            if use_review:
                result = validate_review_level(current_level=level, recommendation=recommendation,
                    source_event_id=event.id, policy_version=decision['policy_version'],
                    min_level=1, max_level=limits.maximum_level,
                    synthetic_settings=item_config.get('synthetic_difficulty') if five else None,
                    rules=GAME_RULES[activity.slug][1] if five else ())
                level = result.level
                item_config['review_recommendation'] = {**recommendation,
                    'policy_validation': {'accepted': result.accepted, 'reason': result.reason}}
            ordinal = event.round_index + 1
            next_id = str(uuid5(NAMESPACE_URL, f'pikipick:plan-item:{item_id}:round:{ordinal}'))
            confirmed = {'round_id': next_id, 'round_ordinal': ordinal, 'level': level,
                'problem_index': previous['problem_index'] + 1 if previous['level'] == level else 0,
                'activity_version_id': item['activity_version_id'],
                'decision_id': str(uuid5(NAMESPACE_URL, f'pikipick:decision:{item_id}:{event.id}')),
                'source_event_id': event.id,
                'policy_version': decision['policy_version'] if use_review else 'teacher-manual', 'applied': False,
                'help_state': {'consecutive_valid_errors': 0, 'actual_hint_shown': False,
                    'post_hint_valid_errors': 0, 'hint_emphasis_due': False,
                    'answer_revealed': False, 'answer_reveal_suggested': False}}
            if five and use_review:
                receipt = {**item_config['review_recommendation'],
                           'decision_id': confirmed['decision_id'], 'target_round_id': next_id,
                           'confirmed_level': level, 'application_state': 'confirmed'}
                confirmed['recommendation'] = receipt
                item_config['review_recommendation'] = receipt
            scope = repo.plan_scope_for_item(item_id)
            if scope:
                confirmed = _freeze_personal_time_context(repo, confirmed, player_id=session.player_id,
                    institution_id=scope['institution_id'], activity_version_id=item['activity_version_id'],
                    level=level, data_origin=scope['data_origin'])
            create_round(db, item_id=item_id, player_id=session.player_id,
                         round_id=next_id, ordinal=ordinal, created_at=event.received_at)
            item_config['current_problem'] = confirmed
            repo.set_configuration(item_id, item_config)

        # A successful event completes a round-capable activity according to
        # its Activity Version contract and the teacher-confirmed target.
        # Problem-based games additionally use the persisted first/current
        # problem above; round-result games such as RPS do not need one.
        if (event.success is True and config.get('round_completes_on_success') is True
                and capabilities.get('rounds') is True and target is not None):
            completed, open_round = repo.round_counts(item_id)
            if completed >= target and not open_round:
                if repo.transition_item(item_id, 'in_progress', 'completed') != 1:
                    raise Phase01Conflict('Plan item state changed')
                item = {**item, 'status': 'completed'}

    completion_events = config.get('completion_event_types', [])
    if (isinstance(completion_events, list) and event.event_type in completion_events
            and item['status'] == 'in_progress'):
        result = repo.transition_item(item_id, 'in_progress', 'completed')
        if result != 1:
            raise Phase01Conflict('Plan item state changed')
        item = {**item, 'status': 'completed'}

    if event.event_type == 'session_ended' and item['status'] == 'in_progress':
        required = plan_round_limit(item['configuration'])
        if type(required) is int and required > 0:
            completed, open_round = repo.round_counts(item_id)
            target = 'completed' if completed >= required and not open_round else 'paused'
        else:
            target = 'paused'
        result = repo.transition_item(item_id, 'in_progress', target)
        if result != 1:
            raise Phase01Conflict('Plan item state changed')
        return target
    return item['status']


def _record_participation_for_event(db, *, session, event):
    """Write eligible, server-received participation evidence inside the event transaction."""
    from .daily_guidance import participation_local_date

    context = db.get(PlaySessionContext, session.id)
    if context is None or context.environment != 'INSTITUTION' or not context.institution_id:
        return
    version = db.get(ActivityVersion, session.activity_version_id)
    activity = db.get(Activity, version.activity_id) if version is not None else None
    config = effective_activity_config(activity.slug if activity else '',
        version.config if version is not None and isinstance(version.config, dict) else {})
    evidence_types = config.get('participation_evidence_events')
    if (not isinstance(evidence_types, list) or event.event_type not in evidence_types
            or event.event_type in {'session_ended', 'creative_activity_started'}):
        return

    scope = db.execute(select(plans.c.institution_id, plans.c.data_origin)
        .select_from(item_sessions.join(items, items.c.id == item_sessions.c.item_id)
            .join(revisions, revisions.c.id == items.c.plan_version_id)
            .join(plans, plans.c.id == revisions.c.plan_id))
        .where(item_sessions.c.session_id == str(session.id),
            plans.c.player_id == str(session.player_id),
            plans.c.institution_id == context.institution_id,
            items.c.activity_version_id == str(session.activity_version_id),
            items.c.status.in_(('in_progress', 'paused', 'completed')))
        .limit(1)).mappings().one_or_none()
    if scope is None:
        return

    day = participation_local_date(event.received_at)
    values = {'player_id': str(session.player_id), 'institution_id': context.institution_id,
        'local_date': day, 'source_event_id': str(event.id), 'data_origin': scope['data_origin']}
    dialect = db.get_bind().dialect.name
    if dialect == 'sqlite':
        statement = sqlite_insert(participation).values(**values).on_conflict_do_nothing(
            index_elements=[participation.c.player_id, participation.c.institution_id, participation.c.local_date])
        db.execute(statement)
    elif dialect == 'mysql':
        # TiDB's MySQL-compatible DDL uses the same primary-key conflict form.
        statement = mysql_insert(participation).values(**values).on_duplicate_key_update(
            data_origin=participation.c.data_origin)
        db.execute(statement)
    else:
        existing = db.execute(select(participation.c.data_origin).where(
            participation.c.player_id == values['player_id'],
            participation.c.institution_id == values['institution_id'],
            participation.c.local_date == day).with_for_update()).first()
        if existing is None:
            db.execute(participation.insert().values(**values))
        elif existing.data_origin != values['data_origin']:
            raise Phase01Conflict('Participation source conflicts')
        return

    stored = db.execute(select(participation.c.data_origin).where(
        participation.c.player_id == values['player_id'],
        participation.c.institution_id == values['institution_id'],
        participation.c.local_date == day)).scalar_one()
    if stored != values['data_origin']:
        raise Phase01Conflict('Participation source conflicts')


def commit_play_event(db, *, session, event, legacy_schema):
    """Persist event, rewards and plan transition under one transaction."""
    from .reward_service import reconcile_rewards
    try:
        db.flush()
        delta = reconcile_rewards(db, session.player_id, session.id)
        if PlayExecutionRepository(db).has_plan_schema():
            sync_play_event_to_plan(db, session=session, event=event)
            if legacy_schema:
                _record_participation_for_event(db, session=session, event=event)
        db.commit()
        return delta
    except Exception:
        db.rollback()
        raise


def record_play_event(db, *, session, payload, legacy_schema):
    """Own event idempotency, session/lease transitions, rewards and plan writes."""
    # Authentication and payload validation happen before this service call.
    # End that read-only snapshot, then serialize state transitions on the
    # session row so concurrent retries observe the first committed event.
    session_id = str(session.id)
    db.rollback()
    locked_session = db.scalar(select(PlaySession).where(PlaySession.id == session_id)
        .with_for_update().execution_options(populate_existing=True))
    if locked_session is None:
        raise Phase01Conflict('Session is unavailable')
    session = locked_session
    context = db.get(PlaySessionContext, session.id) if legacy_schema else None
    lease = db.get(InstitutionPlayLease, context.institution_lease_id) if context and context.environment == 'INSTITUTION' else None
    existing = db.scalar(select(PlayEvent).where(PlayEvent.session_id == session.id,
        PlayEvent.client_event_id == str(payload.client_event_id)))

    def same_content(event):
        return all(getattr(event, key) == value for key, value in payload.model_dump().items()
                   if key != 'client_event_id')

    if context and context.environment == 'INSTITUTION' and (
            lease is None or lease.status != 'claimed' or lease.expires_at <= utcnow()):
        if lease is not None and lease.status == 'ended' and payload.event_type == 'session_ended' \
                and existing is not None and same_content(existing):
            return {'event': existing, 'reward_delta': {'awarded_badges': [], 'unlocked_themes': []},
                    'replayed': True}
        raise InstitutionLeaseInactive('Institution play session is no longer active')

    if existing is not None:
        if not same_content(existing):
            raise Phase01Conflict('Event id already has different data')
        delta = commit_play_event(db, session=session, event=existing, legacy_schema=legacy_schema)
        return {'event': existing, 'reward_delta': delta, 'replayed': True}
    if session.status != 'active':
        raise Phase01Conflict('Session is already completed')

    if payload.event_type == 'muk_turn':
        if (context and context.environment == 'INSTITUTION') or (session.details or {}).get('play_kind') != 'muk_match':
            raise Phase01Conflict('A free match session is required')
        previous = db.scalar(select(PlayEvent).where(PlayEvent.session_id == session.id)
            .order_by(PlayEvent.sequence.desc()).limit(1))
        if previous is None:
            if payload.sequence != 1:
                raise Phase01Conflict('Opening turn required')
        elif (previous.event_type != 'muk_turn' or previous.sequence + 1 != payload.sequence
                or previous.details['winner'] is not None
                or previous.details['next_attacker'] != payload.details['attacker']):
            raise Phase01Conflict('Turn does not follow the stored match')
    elif (session.details or {}).get('play_kind') == 'muk_match' and payload.event_type != 'session_ended':
        raise Phase01Conflict('A match cannot submit learning scores')

    values = payload.model_dump()
    values['client_event_id'] = str(payload.client_event_id)
    event = PlayEvent(session_id=session.id, **values)
    db.add(event)
    if payload.event_type == 'session_ended':
        session.status = 'completed'
        session.ended_at = utcnow()
        if context and context.environment == 'INSTITUTION':
            lease.status = 'ended'
            lease.ended_at = session.ended_at
    try:
        delta = commit_play_event(db, session=session, event=event, legacy_schema=legacy_schema)
        return {'event': event, 'reward_delta': delta, 'replayed': False}
    except IntegrityError:
        db.rollback()
        concurrent = db.scalar(select(PlayEvent).where(PlayEvent.session_id == str(session.id),
            PlayEvent.client_event_id == str(payload.client_event_id)))
        if concurrent is not None and same_content(concurrent):
            return {'event': concurrent, 'reward_delta': {'awarded_badges': [], 'unlocked_themes': []},
                    'replayed': True}
        raise Phase01Conflict('Event id or sequence conflicts with an existing event') from None
