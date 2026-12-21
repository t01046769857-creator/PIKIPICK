from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import logging
from pathlib import Path
import secrets
import time
from collections import defaultdict, deque
from uuid import UUID

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import delete, func, inspect, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from .database import Database, failure_category, log_failure
from .books import BookApiError, BookRecommendationService, Data4LibraryClient, MAX_PAGE_SIZE
from .rag import NuriRagService, RagError
from .content_catalog import get_content, public_catalog
from .content_analysis import calculate_metrics
from .content_recommendations import recommend_from_history
from .models import (Activity, ActivityVersion, EnrolledChild, HomeRecordAccessGrant, InstitutionPlayLease,
                     ManagerAccessAuditLog,
                     PlayEvent, Player, PlaySession, PlaySessionContext,
                     TeacherAccount, TeacherAuthSession, TeacherChildAssignment,
                     TeacherInstitutionMembership, utcnow)
from .reward_service import mark_theme_discovered, reward_snapshot
from .creative_events import CREATIVE_EVENT_TYPES, EXPRESSION_ACTIVITY_SLUG, valid_creative_event
from .schemas import (EventCreate, InstitutionPlayHandoffRequest, InstitutionPlayLeaseCreate,
                      InstitutionPlayHandoffResponse, RagPlayAnalysis, RagSearch, SessionCreate, TeacherLogin)
from .settings import ConfigurationError, Settings
from .play_policy import effective_activity_config

logger = logging.getLogger("pikipick.api")

FRONTEND_DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"


def timestamp(value: datetime | None):
    return value.replace(tzinfo=timezone.utc).isoformat() if value else None


def public_plan_configuration(value):
    if not isinstance(value, dict):
        return value
    return {key: item for key, item in value.items()
            if key not in {'_institution_handoff', '_institution_handoff_grant'}}


def hash_token(token: str):
    return hashlib.sha256(token.encode()).hexdigest()


GUEST_COOKIE = "pikipick_guest"
GUEST_TTL_SECONDS = 60 * 60 * 24 * 30


def issue_guest_token(player_id: str, secret: str, expires_at: int) -> str:
    payload = f"{player_id}.{expires_at}"
    signature = hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{signature}"


def verify_guest_token(token: str | None, secret: str, now: int | None = None) -> str | None:
    try:
        player_id, expiry_text, signature = (token or "").split(".")
        expiry = int(expiry_text)
        payload = f"{player_id}.{expiry}"
        expected = hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature, expected) or expiry <= (now or int(datetime.now(timezone.utc).timestamp())):
            return None
        return str(UUID(player_id))
    except (ValueError, TypeError):
        return None


def hash_password(password: str) -> str:
    """Use a salted, memory-hard stdlib hash; raw passwords never reach the DB."""
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1)
    return f"scrypt$16384$8$1${salt.hex()}${digest.hex()}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, n, r, p, salt_hex, digest_hex = encoded.split("$")
        if algorithm != "scrypt":
            return False
        digest = hashlib.scrypt(password.encode("utf-8"), salt=bytes.fromhex(salt_hex),
                                n=int(n), r=int(r), p=int(p))
        return hmac.compare_digest(digest.hex(), digest_hex)
    except (TypeError, ValueError):
        return False


def session_output(session: PlaySession):
    return {"id": session.id, "client_session_id": session.client_session_id,
            "activity_version_id": session.activity_version_id, "player_id": session.player_id,
            "mode": session.mode, "status": session.status, "details": session.details,
            "started_at": timestamp(session.started_at), "ended_at": timestamp(session.ended_at)}


def event_output(event: PlayEvent):
    return {"id": event.id, "session_id": event.session_id, "client_event_id": event.client_event_id,
            "sequence": event.sequence, "event_type": event.event_type,
            "round_index": event.round_index, "success": event.success, "score": event.score,
            "duration_ms": event.duration_ms, "details": event.details,
            "occurred_at": timestamp(event.occurred_at), "received_at": timestamp(event.received_at)}


def authorize_session(db: Session, session_id: UUID, authorization: str | None):
    session = db.get(PlaySession, str(session_id))
    if session is None:
        raise HTTPException(404, "Session not found")
    token = authorization[7:] if authorization and authorization.startswith("Bearer ") else ""
    if not token or not hmac.compare_digest(session.token_hash, hash_token(token)):
        raise HTTPException(401, "A valid session token is required")
    return session


def authorize_teacher(db: Session, authorization: str | None) -> TeacherAccount:
    token = authorization[7:] if authorization and authorization.startswith("Bearer ") else ""
    if not token:
        raise HTTPException(401, "Teacher authentication is required")
    auth = db.scalar(select(TeacherAuthSession).where(TeacherAuthSession.token_hash == hash_token(token)))
    if auth is None or auth.expires_at <= utcnow():
        raise HTTPException(401, "Teacher authentication is required")
    teacher = db.get(TeacherAccount, auth.teacher_id)
    if teacher is None or not teacher.is_active or teacher.role not in {"TEACHER", "ADMIN"}:
        raise HTTPException(403, "Teacher access is not available")
    return teacher


def authorize_child_access(db: Session, teacher: TeacherAccount, player_id: UUID) -> Player:
    player = db.get(Player, str(player_id))
    if player is None:
        raise HTTPException(404, "Child record not found")
    if teacher.role == "ADMIN":
        return player
    assignment = db.scalar(select(TeacherChildAssignment).where(
        TeacherChildAssignment.teacher_id == teacher.id,
        TeacherChildAssignment.player_id == player.id,
        TeacherChildAssignment.is_active.is_(True),
    ))
    if assignment is None:
        # Do not disclose whether a different child id exists to this teacher.
        raise HTTPException(403, "You are not assigned to this child")
    return player


def authorize_manager_home_access(db: Session, manager: TeacherAccount, player_id: UUID) -> tuple[Player, HomeRecordAccessGrant]:
    player = db.get(Player, str(player_id))
    if player is None:
        raise HTTPException(404, "Child record not found")
    grant = db.scalar(select(HomeRecordAccessGrant).where(
        HomeRecordAccessGrant.manager_id == manager.id,
        HomeRecordAccessGrant.player_id == player.id,
        HomeRecordAccessGrant.scope == "HOME_PLAY_HISTORY",
        HomeRecordAccessGrant.status == "approved",
    ))
    if grant is None or grant.revoked_at is not None or (grant.expires_at is not None and grant.expires_at <= utcnow()):
        raise HTTPException(403, "Approved HOME record access is required")
    return player, grant


def manager_home_dashboard_output(db: Session, player: Player, grant: HomeRecordAccessGrant, days: int):
    """Return only records after the approved sharing start time.

    This does not identify a child from a browser id. Creation of a grant is an
    external, approved workflow and is intentionally not exposed to HOME users.
    """
    since = max(utcnow() - timedelta(days=days), grant.approved_at)
    sessions = db.scalars(select(PlaySession).where(
        PlaySession.player_id == player.id, PlaySession.started_at >= since
    ).order_by(PlaySession.started_at.desc())).all()
    session_ids = [item.id for item in sessions]
    events = [] if not session_ids else db.scalars(select(PlayEvent).where(
        PlayEvent.session_id.in_(session_ids)).order_by(PlayEvent.occurred_at)).all()
    versions = {item.id: item for item in db.scalars(select(ActivityVersion)).all()}
    activities = {item.id: item for item in db.scalars(select(Activity)).all()}
    by_session: dict[str, list[PlayEvent]] = {item.id: [] for item in sessions}
    for event in events: by_session.setdefault(event.session_id, []).append(event)
    by_activity: dict[str, list[PlayEvent]] = {}
    for session in sessions:
        version = versions.get(session.activity_version_id)
        activity = activities.get(version.activity_id) if version else None
        if activity: by_activity.setdefault(activity.slug, []).extend(by_session.get(session.id, []))
    metrics = [calculate_metrics(slug, activity_events) for slug, activity_events in by_activity.items()]
    activity_summary: dict[str, dict] = {}
    daily: dict[str, dict] = {}
    weekday: dict[int, dict] = {}
    rules: dict[str, dict] = {}
    gestures: dict[str, int] = {}
    recent_events = []
    for session in sessions:
        version = versions.get(session.activity_version_id)
        activity = activities.get(version.activity_id) if version else None
        if activity is None:
            continue
        rounds = [event for event in by_session.get(session.id, []) if event.event_type == "round_result"]
        item = activity_summary.setdefault(activity.slug, {
            "activity": activity.title, "activity_slug": activity.slug,
            "participations": 0, "attempts": 0, "target_choices": 0, "target_misses": 0,
        })
        item["participations"] += 1
        item["attempts"] += len(rounds)
        item["target_choices"] += sum(event.success is True for event in rounds)
        item["target_misses"] += sum(event.success is False for event in rounds)
        day = session.started_at.date().isoformat()
        day_item = daily.setdefault(day, {"date": day, "participations": 0, "attempts": 0, "target_choices": 0})
        day_item["participations"] += 1
        day_item["attempts"] += len(rounds)
        day_item["target_choices"] += sum(event.success is True for event in rounds)
        weekday_item = weekday.setdefault(session.started_at.weekday(), {"weekday": session.started_at.weekday(), "participations": 0, "attempts": 0})
        weekday_item["participations"] += 1
        weekday_item["attempts"] += len(rounds)
        for event in rounds:
            details = event.details if isinstance(event.details, dict) else {}
            rule = str(details.get("mode") or session.mode or "미기록")
            rule_item = rules.setdefault(rule, {"rule": rule, "attempts": 0, "target_choices": 0, "target_misses": 0})
            rule_item["attempts"] += 1
            rule_item["target_choices"] += event.success is True
            rule_item["target_misses"] += event.success is False
            player_gesture = details.get("player")
            if isinstance(player_gesture, str):
                gestures[player_gesture] = gestures.get(player_gesture, 0) + 1
            recent_events.append({
                "id": event.id, "session_id": event.session_id, "occurred_at": timestamp(event.occurred_at),
                "event_type": event.event_type, "round_index": event.round_index, "success": event.success,
                "details": {key: details[key] for key in ("mode", "player", "opponent") if key in details},
            })
    total_attempts = sum(item["attempts"] for item in activity_summary.values())
    total_matches = sum(item["target_choices"] for item in activity_summary.values())
    plan = recommend_from_history(by_activity.keys())
    return {"child": {"id": player.id, "age_band": player.age_band},
            "scope": "HOME_PLAY_HISTORY", "shared_from": timestamp(grant.approved_at), "period_days": days,
            "session_count": len(sessions), "content_metrics": metrics,
            "summary": {"participations": len(sessions), "attempts": total_attempts,
                        "target_choices": total_matches, "target_misses": total_attempts - total_matches,
                        "retry_count": None, "retry_supported": False},
            "activities": sorted(activity_summary.values(), key=lambda item: item["attempts"], reverse=True),
            "trend": [daily[key] for key in sorted(daily)],
            "weekday_distribution": [weekday[key] for key in sorted(weekday)],
            "rule_distribution": list(rules.values()),
            "gesture_distribution": [{"gesture": key, "count": gestures[key]} for key in sorted(gestures)],
            "recent_events": sorted(recent_events, key=lambda item: item["occurred_at"] or "", reverse=True)[:100],
            "metric_evidence": [{"activity_slug": item["activity_slug"], "period_days": days,
                                 "event_count": sum(1 for event in by_activity.get(item["activity_slug"], []) if event.event_type == "round_result"),
                                 "formula": "goal_matched_choice = count(round_result.success == true)",
                                 "data_version": "content-analysis-v1",
                                 "limitations": ["retry는 현재 이벤트 스키마에서 지원하지 않음", "놀이 기록만으로 발달 수준을 판정하지 않음"],
                                 "metrics": next((metric["metrics"] for metric in metrics if metric["activity_slug"] == item["activity_slug"]), [])}
                                for item in activity_summary.values()],
            "education_evidence": {"status": "unsupported", "reason": "검증된 공식 누리과정 출처 매핑이 연결되기 전에는 교육적 점수를 표시하지 않습니다."},
            "recommendations": [{"kind": "next_activity", "title": item["title"], "reason": item["reason"],
                                 "action": "놀이 선택 화면에서 교사가 선택할 수 있습니다.", "available_path": "/play/games"}
                                for item in plan["next_activities"]],
            "recommendation_basis": plan["reason"], "book_recommendation_topic": plan["book_topic"],
            "book_recommendations": {"status": "unavailable", "reason": "도서관 정보나루 API 승인 전에는 실제 도서를 추천하지 않습니다."}}


def authorize_institution_child(db: Session, teacher: TeacherAccount, player_id: UUID) -> EnrolledChild:
    player = authorize_child_access(db, teacher, player_id)
    child = db.scalar(select(EnrolledChild).where(
        EnrolledChild.player_id == player.id, EnrolledChild.is_active.is_(True)))
    if child is None:
        raise HTTPException(403, "This child is not enrolled for institution play")
    membership = db.scalar(select(TeacherInstitutionMembership).where(
        TeacherInstitutionMembership.teacher_id == teacher.id,
        TeacherInstitutionMembership.institution_id == child.institution_id,
        TeacherInstitutionMembership.is_active.is_(True)))
    if teacher.role != "ADMIN" and membership is None:
        raise HTTPException(403, "Teacher is not active in this institution")
    return child


def active_institution_lease(db: Session, token: str) -> InstitutionPlayLease:
    lease = db.scalar(select(InstitutionPlayLease).where(
        InstitutionPlayLease.token_hash == hash_token(token)))
    if lease is None or lease.status != "active" or lease.expires_at <= utcnow():
        raise HTTPException(401, "A valid institution play token is required")
    return lease


def legacy_institution_schema_available(db: Session) -> bool:
    """Keep HOME play independent from the optional 0003 institution schema."""
    return inspect(db.get_bind()).has_table("play_session_contexts")


def require_legacy_institution_schema(db: Session):
    if not legacy_institution_schema_available(db):
        raise HTTPException(503, "Institution play is not enabled for this database")


def teacher_execution_evidence(db: Session, session_ids: list[str], versions: dict, activities: dict):
    """Read plan execution facts from the existing Phase 01 schema when present."""
    required = {'phase01_plans', 'phase01_plan_versions', 'phase01_plan_items',
                'phase01_item_sessions', 'phase01_logical_rounds', 'phase01_round_attempts'}
    existing = set(inspect(db.get_bind()).get_table_names())
    if not required.issubset(existing):
        return {'available': False, 'items': []}
    if not session_ids:
        return {'available': True, 'items': []}

    from .phase01_models import attempts, item_sessions, items, plans, revisions, rounds
    from .phase01_repository import plan_round_limit

    links = db.execute(select(
        items.c.id.label('item_id'), items.c.activity_version_id, items.c.position,
        items.c.origin, items.c.configuration, items.c.status,
        revisions.c.version.label('plan_version'), plans.c.id.label('plan_id'),
        plans.c.local_date, plans.c.data_origin, item_sessions.c.session_id,
    ).select_from(items.join(revisions, revisions.c.id == items.c.plan_version_id)
        .join(plans, plans.c.id == revisions.c.plan_id)
        .join(item_sessions, item_sessions.c.item_id == items.c.id))
        .where(item_sessions.c.session_id.in_(session_ids))).mappings().all()
    if not links:
        return {'available': True, 'items': []}

    by_item: dict[str, dict] = {}
    item_sessions_by_item: dict[str, set[str]] = {}
    for row in links:
        item_id = row['item_id']
        version = versions.get(row['activity_version_id'])
        activity = activities.get(version.activity_id) if version else None
        config = row['configuration'] if isinstance(row['configuration'], dict) else {}
        evidence = by_item.setdefault(item_id, {
            'plan_id': row['plan_id'], 'plan_version': row['plan_version'],
            'plan_date': row['local_date'].isoformat(), 'data_origin': row['data_origin'],
            'item_id': item_id, 'position': row['position'], 'origin': row['origin'],
            'activity_slug': activity.slug if activity else 'unknown',
            'activity_title': activity.title if activity else 'Unknown activity',
            'status': row['status'], 'confirmed_rounds': plan_round_limit(config),
            'completed_rounds': 0, 'remaining_rounds': None,
            'attempt_count': 0, 'attempt_interval_ms_total': None,
            'independent_attempt_count': 0, 'help_assisted_attempt_count': 0,
            'unclassified_attempt_count': 0,
            'round_active_elapsed_ms': None, 'timed_round_count': 0,
            'unmeasured_round_count': 0, 'time_measurement': 'unavailable',
            'hint_round_count': 0, 'answer_revealed_round_count': 0,
            'support_event_count': 0, 'timed_help_event_count': 0,
            'decisions': [], 'recommendation': None,
        })
        item_sessions_by_item.setdefault(item_id, set()).add(row['session_id'])
        evidence['_configuration'] = config

    item_ids = list(by_item)
    round_rows = db.execute(select(rounds.c.id, rounds.c.item_id, rounds.c.ordinal, rounds.c.state)
        .where(rounds.c.item_id.in_(item_ids))).mappings().all()
    round_to_item = {row['id']: row['item_id'] for row in round_rows}
    rounds_by_item: dict[str, list] = {item_id: [] for item_id in item_ids}
    for row in round_rows:
        rounds_by_item[row['item_id']].append(row)

    active_by_round: dict[str, int] = {}
    attempt_intervals: dict[str, int] = {}
    attempt_interval_counts: dict[str, int] = {}
    attempt_counts: dict[str, int] = {}
    attempt_evidence: dict[str, list[tuple[str, str, int | None, dict]]] = {item_id: [] for item_id in item_ids}
    hinted_rounds: dict[str, set[str]] = {item_id: set() for item_id in item_ids}
    revealed_rounds: dict[str, set[str]] = {item_id: set() for item_id in item_ids}
    attempted = db.execute(select(
        rounds.c.id.label('round_id'), rounds.c.item_id, PlayEvent.session_id,
        PlayEvent.sequence, PlayEvent.duration_ms, PlayEvent.details,
    ).select_from(attempts.join(rounds, rounds.c.id == attempts.c.round_id)
        .join(PlayEvent, PlayEvent.id == attempts.c.event_id))
        .where(rounds.c.item_id.in_(item_ids))).mappings().all()
    for row in attempted:
        item_id, round_id = row['item_id'], row['round_id']
        if row['session_id'] not in item_sessions_by_item.get(item_id, set()):
            continue
        attempt_counts[item_id] = attempt_counts.get(item_id, 0) + 1
        interval = row['duration_ms']
        if type(interval) is int and interval >= 0:
            attempt_intervals[item_id] = attempt_intervals.get(item_id, 0) + interval
            attempt_interval_counts[item_id] = attempt_interval_counts.get(item_id, 0) + 1
        details = row['details'] if isinstance(row['details'], dict) else {}
        attempt_evidence[item_id].append((row['session_id'], round_id, row['sequence'], details))
        active = details.get('round_active_elapsed_ms')
        if type(active) is int and 0 <= active <= 2147483647:
            active_by_round[round_id] = max(active_by_round.get(round_id, 0), active)
        if details.get('used_hint') is True or details.get('help_stage') in ('hint', 'answer_revealed'):
            hinted_rounds[item_id].add(round_id)
        if details.get('help_stage') == 'answer_revealed':
            revealed_rounds[item_id].add(round_id)

    support_events = db.scalars(select(PlayEvent).where(
        PlayEvent.session_id.in_(session_ids), PlayEvent.event_type == 'support_interaction'
    )).all()
    support_event_counts: dict[str, int] = {}
    timed_help_counts: dict[str, int] = {}
    actual_support_sequences: dict[tuple[str, str], list[int]] = {}
    for event in support_events:
        details = event.details if isinstance(event.details, dict) else {}
        round_id = details.get('round_id')
        item_id = round_to_item.get(round_id) if isinstance(round_id, str) else None
        if item_id is None or event.session_id not in item_sessions_by_item.get(item_id, set()):
            continue
        support_event_counts[item_id] = support_event_counts.get(item_id, 0) + 1
        kind = details.get('kind')
        if kind in ('hint_shown', 'answer_revealed'):
            actual_support_sequences.setdefault((event.session_id, round_id), []).append(event.sequence)
        if kind in ('hint_shown', 'answer_revealed'):
            hinted_rounds[item_id].add(round_id)
        if kind == 'answer_revealed':
            revealed_rounds[item_id].add(round_id)
        if kind in ('time_help_emphasis', 'time_help_prompt'):
            timed_help_counts[item_id] = timed_help_counts.get(item_id, 0) + 1
        active = details.get('active_elapsed_ms')
        if type(active) is int and 0 <= active <= 2147483647:
            active_by_round[round_id] = max(active_by_round.get(round_id, 0), active)

    for item_id, rows in attempt_evidence.items():
        for session_id, round_id, sequence, details in rows:
            support_before = (sequence is not None and any(
                support_sequence < sequence
                for support_sequence in actual_support_sequences.get((session_id, round_id), ())))
            explicitly_helped = (details.get('used_hint') is True
                or details.get('help_stage') in ('hint', 'answer_revealed'))
            if support_before or explicitly_helped:
                by_item[item_id]['help_assisted_attempt_count'] += 1
            elif details.get('used_hint') is False:
                by_item[item_id]['independent_attempt_count'] += 1
            else:
                by_item[item_id]['unclassified_attempt_count'] += 1

    for item_id, evidence in by_item.items():
        config = evidence.pop('_configuration')
        item_rounds = rounds_by_item[item_id]
        completed = sum(row['state'] == 'completed' for row in item_rounds)
        target = evidence['confirmed_rounds']
        evidence['completed_rounds'] = completed
        if target is not None and completed <= target:
            evidence['remaining_rounds'] = target - completed
        timed = [row for row in item_rounds if row['id'] in active_by_round]
        if timed:
            evidence['round_active_elapsed_ms'] = sum(active_by_round[row['id']] for row in timed)
            evidence['timed_round_count'] = len(timed)
            evidence['unmeasured_round_count'] = max(0, len(item_rounds) - len(timed))
            evidence['time_measurement'] = ('checkpointed_foreground_partial'
                if evidence['unmeasured_round_count'] else 'checkpointed_foreground')
        evidence['attempt_count'] = attempt_counts.get(item_id, 0)
        evidence['attempt_interval_ms_total'] = (attempt_intervals[item_id]
            if attempt_interval_counts.get(item_id, 0) else None)
        evidence['hint_round_count'] = len(hinted_rounds[item_id])
        evidence['answer_revealed_round_count'] = len(revealed_rounds[item_id])
        evidence['support_event_count'] = support_event_counts.get(item_id, 0)
        evidence['timed_help_event_count'] = timed_help_counts.get(item_id, 0)
        history = config.get('decision_history', [])
        candidates = list(history) if isinstance(history, list) else []
        for key in ('first_problem', 'current_problem'):
            decision = config.get(key)
            if isinstance(decision, dict) and decision.get('decision_id'):
                if not any(isinstance(item, dict) and item.get('decision_id') == decision.get('decision_id')
                           for item in candidates):
                    candidates.append(decision)
        evidence['decisions'] = [{key: value.get(key) for key in
            ('decision_id', 'round_ordinal', 'level', 'problem_index', 'policy_version',
             'applied', 'applied_event_id') if key in value}
            for value in candidates if isinstance(value, dict) and value.get('decision_id')]
        evidence['decisions'].sort(key=lambda decision: decision['round_ordinal']
                                   if type(decision.get('round_ordinal')) is int else float('inf'))
        recommendation = config.get('review_recommendation')
        if isinstance(recommendation, dict):
            evidence['recommendation'] = {key: recommendation.get(key) for key in
                ('policy_version', 'reason', 'recommended_level', 'round_limit', 'applied')
                if key in recommendation}
    return {'available': True, 'items': sorted(by_item.values(), key=lambda item: (item['plan_date'], item['position']))}


def teacher_dashboard_output(db: Session, player: Player, days: int, environment: str = 'INSTITUTION'):
    since = utcnow() - timedelta(days=days)
    # LMS deliberately sees only server-issued institution play, never HOME or
    # legacy anonymous sessions from a shared family device.
    sessions = db.scalars(select(PlaySession).join(
        PlaySessionContext, PlaySessionContext.session_id == PlaySession.id
    ).where(PlaySession.player_id == player.id, PlaySession.started_at >= since,
            PlaySessionContext.environment == environment).order_by(PlaySession.started_at.desc())).all()
    session_ids = [session.id for session in sessions]
    events = [] if not session_ids else db.scalars(select(PlayEvent).where(
        PlayEvent.session_id.in_(session_ids), PlayEvent.event_type == "round_result"
    ).order_by(PlayEvent.occurred_at)).all()
    versions = {version.id: version for version in db.scalars(select(ActivityVersion)).all()}
    activities = {activity.id: activity for activity in db.scalars(select(Activity)).all()}
    event_by_session: dict[str, list[PlayEvent]] = {session_id: [] for session_id in session_ids}
    for event in events:
        event_by_session.setdefault(event.session_id, []).append(event)
    activity_summary: dict[str, dict] = {}
    daily: dict[str, dict] = {}
    recent = []
    for session in sessions:
        version = versions.get(session.activity_version_id)
        activity = activities.get(version.activity_id) if version else None
        rounds = event_by_session.get(session.id, [])
        attempts = len(rounds)
        target_choices = sum(event.success is True for event in rounds)
        target_misses = sum(event.success is False for event in rounds)
        title = activity.title if activity else "Unknown activity"
        key = activity.slug if activity else "unknown"
        summary = activity_summary.setdefault(key, {"activity": title, "activity_slug": key,
            "participations": 0, "attempts": 0, "target_choices": 0, "target_misses": 0})
        summary["participations"] += 1; summary["attempts"] += attempts
        summary["target_choices"] += target_choices; summary["target_misses"] += target_misses
        day = session.started_at.date().isoformat()
        trend = daily.setdefault(day, {"date": day, "participations": 0, "attempts": 0, "target_choices": 0})
        trend["participations"] += 1; trend["attempts"] += attempts; trend["target_choices"] += target_choices
        recent.append({"date": timestamp(session.started_at), "activity": title, "activity_slug": key,
            "rule": session.mode, "attempts": attempts, "target_choices": target_choices,
            "target_misses": target_misses, "status": session.status})
    attempts = sum(item["attempts"] for item in activity_summary.values())
    target_choices = sum(item["target_choices"] for item in activity_summary.values())
    content_metrics = []
    for slug in activity_summary:
        related_events = []
        for session in sessions:
            version = versions.get(session.activity_version_id)
            activity = activities.get(version.activity_id) if version else None
            if activity and activity.slug == slug:
                related_events.extend(event_by_session.get(session.id, []))
        content_metrics.append(calculate_metrics(slug, related_events))
    recommendation_plan = recommend_from_history(activity_summary.keys())
    recommendations = []
    modes = {session.mode for session in sessions if session.mode in {"WIN", "LOSE", "DRAW"}}
    if len(sessions) >= 2 and len(modes) == 1:
        recommendations.append({"kind": "rule_variation", "title": "같은 놀이, 다른 규칙으로 해 보기",
            "reason": "최근 같은 규칙을 반복해서 경험했어요.", "action": "교사가 가위바위보의 다른 규칙을 선택해 제안하세요.", "available_path": "/play/games"})
    elif sessions:
        recommendations.append({"kind": "guided_reflection", "title": "방금 고른 손을 함께 이야기해 보기",
            "reason": "최근 놀이 경험을 말과 그림으로 다시 연결할 수 있어요.", "action": "교사가 최근 놀이의 규칙과 선택을 짧게 되짚어 보세요.", "available_path": None})
    return {"child": {"id": player.id, "age_band": player.age_band}, "period_days": days,
        "summary": {"participations": len(sessions), "attempts": attempts,
                    "target_choices": target_choices, "target_misses": attempts - target_choices,
                    "retry_count": None, "retry_supported": False},
        "activities": sorted(activity_summary.values(), key=lambda item: item["attempts"], reverse=True),
        "execution_evidence": teacher_execution_evidence(db, session_ids, versions, activities),
        "content_metrics": content_metrics,
        "trend": [daily[key] for key in sorted(daily)], "recent_sessions": recent[:20],
        "recommendations": recommendations,
        "recommendation_basis": recommendation_plan["reason"],
        "book_recommendation_topic": recommendation_plan["book_topic"],
        "book_recommendations": {"status": "unavailable", "reason": "도서관 정보나루 API 승인 전에는 실제 도서를 추천하지 않습니다."}}


from .learning_validation import LearningValidationError, GAME_RULES, validate_learning_round, validate_muk_turn

def version_config(version: ActivityVersion):
    if not isinstance(version.config, dict):
        raise HTTPException(503, "Activity version configuration is invalid")
    for key in ("modes", "event_types"):
        if key in version.config and (not isinstance(version.config[key], list)
            or not all(isinstance(value, str) for value in version.config[key])):
            raise HTTPException(503, "Activity version configuration is invalid")
    return version.config


def validate_event(payload: EventCreate, session: PlaySession, activity: Activity, version: ActivityVersion):
    config = effective_activity_config(activity.slug, version_config(version))
    if payload.event_type == 'support_interaction':
        raise HTTPException(422, 'Use the planned-round support contract for support interactions')
    if payload.event_type not in config.get("event_types", [payload.event_type]):
        raise HTTPException(422, "Event type is not enabled for this activity version")
    if payload.event_type == 'muk_turn':
        if (activity.slug != 'muk-jji-ppa' or session.mode != 'ATTACK'
                or 'round_result' not in config.get('event_types', [])
                or any(value is not None for value in (payload.round_index, payload.success, payload.score))):
            raise HTTPException(422, 'Expected an unscored Muk turn')
        try:
            validate_muk_turn(payload.sequence, payload.details)
        except LearningValidationError as error:
            raise HTTPException(422, str(error)) from error
        return
    if payload.event_type in CREATIVE_EVENT_TYPES:
        if activity.slug != EXPRESSION_ACTIVITY_SLUG or session.mode != "CREATE":
            raise HTTPException(422, "Creative events require an expression activity session")
        if not valid_creative_event(payload.event_type, payload.details):
            raise HTTPException(422, "Creative event metadata is invalid")
        if payload.success is not None or payload.round_index is not None:
            raise HTTPException(422, "Creative events do not contain learning scores")
        return
    content = get_content(activity.slug)
    if content and content.status == "PLAYABLE" and payload.event_type not in content.event_types:
        raise HTTPException(422, f"Unsupported {activity.slug} event type")
    if payload.event_type == "session_ended":
        if payload.success is not None:
            raise HTTPException(422, "Session end must not contain a round result")
        return
    # A learning activity is server-validated only when it uses the published
    # round contract.  Older/custom activity versions may still use a generic
    # event type and must remain compatible with the shared session tables.
    if activity.slug in GAME_RULES and payload.event_type == "round_result":
        try:
            validate_learning_round(
                activity.slug,
                session.mode,
                payload.event_type,
                payload.round_index,
                payload.success,
                payload.details,
            )
        except LearningValidationError as error:
            raise HTTPException(
                422,
                str(error),
            ) from error
        return
    if activity.slug == "rock-paper-scissors" and payload.event_type == "round_result":
        detail = payload.details
        allowed_detail_fields = {"mode", "player", "opponent", "success_count", "party_count", "used_hint"}
        if set(detail) - allowed_detail_fields:
            raise HTTPException(422, "Round details contain unsupported fields")
        gestures = {"ROCK", "SCISSORS", "PAPER"}
        player, opponent = detail.get("player"), detail.get("opponent")
        if not isinstance(player, str) or not isinstance(opponent, str) or player not in gestures or opponent not in gestures:
            raise HTTPException(422, "A round needs valid player and opponent gestures")
        if detail.get("mode") != session.mode or payload.round_index is None:
            raise HTTPException(422, "Round mode and index must match the session")
        if any(key in detail and (type(detail[key]) is not int or detail[key] < 0)
               for key in ("success_count", "party_count")):
            raise HTTPException(422, "Round counters are invalid")
        if "used_hint" in detail and type(detail["used_hint"]) is not bool:
            raise HTTPException(422, "Hint flag must be boolean")
        win = {"ROCK": "SCISSORS", "SCISSORS": "PAPER", "PAPER": "ROCK"}[player] == opponent
        expected = win if session.mode == "WIN" else player != opponent and not win if session.mode == "LOSE" else player == opponent
        if payload.success is not expected:
            raise HTTPException(422, "Round result is inconsistent with its gestures and mode")


def create_app(database: Database | None = None, book_service: BookRecommendationService | None = None,
               rag_service: NuriRagService | None = None):
    db_service = database or Database()
    books = book_service or BookRecommendationService(Data4LibraryClient(db_service.settings or Settings.from_env()))
    rag = rag_service or NuriRagService(db_service.settings or Settings.from_env())

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        try:
            await run_in_threadpool(db_service.check_connection)
            logger.info("Database connection check succeeded")
        except (ConfigurationError, SQLAlchemyError, OSError) as error:
            log_failure(error)
            logger.warning("API remains available; database routes will return 503 until configured")
        yield
        db_service.close()

    application = FastAPI(title="PIKIPICK API", version="0.1.0", lifespan=lifespan)
    application.state.database = db_service
    application.state.books = books
    application.state.rag = rag
    request_limits = defaultdict(deque)
    application.add_middleware(CORSMiddleware,
        allow_origins=list((db_service.settings or Settings()).cors_origins),
        allow_credentials=True, allow_methods=["GET", "POST", "PUT", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "X-Institution-Play-Token"])

    @application.exception_handler(RequestValidationError)
    async def validation_error(_request, error):
        # Pydantic은 일반적으로 잘못된 입력을 그대로 돌려준다. 토큰이나 임의 상세 정보는 절대 다시 노출하지 않는다.
        return JSONResponse(status_code=422, content={"detail": [
            {"loc": list(item["loc"]), "type": item["type"], "msg": item["msg"]}
            for item in error.errors()]})

    @application.exception_handler(ConfigurationError)
    async def configuration_error(_request, error):
        log_failure(error)
        return JSONResponse(status_code=503, content={"detail": "Database is not configured", "code": "database_not_configured"})

    @application.exception_handler(SQLAlchemyError)
    async def database_error(_request, error):
        log_failure(error)
        status = 409 if isinstance(error, IntegrityError) else 503
        return JSONResponse(status_code=status, content={"detail": "Database operation could not be completed", "code": "constraint_conflict" if status == 409 else failure_category(error)})

    @application.exception_handler(BookApiError)
    async def book_api_error(_request, error):
        status = 429 if error.code == "book_api_rate_limited" else 422 if error.code == "book_activity_not_supported" else 503
        return JSONResponse(status_code=status, content={"detail": "Book recommendation service is unavailable", "code": error.code})

    @application.exception_handler(RagError)
    async def rag_error(_request, error):
        status = 404 if error.code == "rag_not_indexed" else 422 if error.code in {"rag_pdf_missing", "rag_pdf_text_unusable"} else 503
        return JSONResponse(status_code=status, content={"detail": "Nuri curriculum RAG is unavailable", "code": error.code})

    @application.middleware("http")
    async def no_cache_and_body_limit(request: Request, call_next):
        path = request.url.path
        profile = (db_service.settings or Settings()).profile
        origin = request.headers.get('origin')
        if profile in {'production', 'test'} and (path == '/api/guest/session' or
                (path == '/api/sessions' and request.method == 'POST' and request.cookies.get(GUEST_COOKIE))):
            origins = (db_service.settings or Settings()).cors_origins
            if origin:
                trusted = origin in origins
            else:
                # Same-origin GET requests commonly omit Origin; browsers supply
                # Fetch Metadata, which cross-site documents cannot override.
                trusted = request.headers.get('sec-fetch-site') == 'same-origin'
            if not trusted:
                return JSONResponse(status_code=403, content={'detail': 'Origin not allowed'})
        category, maximum = (None, 0)
        if path == '/api/guest/session':
            category, maximum = 'guest', 30
        elif path.startswith('/api/sessions/') and path.endswith('/events') and request.method == 'POST':
            category, maximum = 'event', 240
        elif path in ('/api/rag/search', '/api/rag/analyze-play') and request.method == 'POST':
            category, maximum = 'rag', 20
        if category:
            now = time.monotonic()
            key = (request.client.host if request.client else 'unknown', category)
            # Bound memory even when clients use many distinct addresses.
            if len(request_limits) >= 10000 and key not in request_limits:
                for old_key in list(request_limits):
                    if not request_limits[old_key] or request_limits[old_key][-1] <= now - 60:
                        del request_limits[old_key]
            if len(request_limits) >= 10000 and key not in request_limits:
                return JSONResponse(status_code=429, content={'detail': '요청이 많아요. 잠시 후 다시 시도해 주세요.'}, headers={'Retry-After': '60'})
            bucket = request_limits[key]
            while bucket and bucket[0] <= now - 60:
                bucket.popleft()
            if len(bucket) >= maximum:
                return JSONResponse(status_code=429, content={'detail': '요청이 많아요. 잠시 후 다시 시도해 주세요.'}, headers={'Retry-After': '60'})
            bucket.append(now)
        length = request.headers.get("content-length")
        if length and (not length.isdigit() or int(length) > 32768):
            return JSONResponse(status_code=413, content={"detail": "Request body exceeds 32 KiB"})
        # Content-Length가 없는 청크 요청도 제한한다.
        if request.method in {"POST", "PUT"}:
            body = bytearray()
            async for chunk in request.stream():
                body.extend(chunk)
                if len(body) > 32768:
                    return JSONResponse(status_code=413, content={"detail": "Request body exceeds 32 KiB"})
            request._body = bytes(body)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    def get_db():
        db_service.require_engine()
        with db_service.session_factory() as session:
            yield session

    # The source label is server-controlled; review requests cannot claim to be
    # real records or supply their own label. Shared-DB synthetic fixtures need
    # a separate trusted provisioning mechanism before they can be enabled.
    from .phase01_api import create_router as create_daily_router
    engine = db_service.engine
    configured_origin = getattr(engine, '_pikipick_data_origin', None)
    source = (configured_origin if configured_origin in {'actual', 'synthetic'} else
              'synthetic' if engine is not None and engine.dialect.name == 'sqlite'
              and engine.url.database in (None, '', ':memory:') else 'actual')
    application.include_router(create_daily_router(get_db, authorize_teacher,
        authorize_institution_child, active_institution_lease, hash_token, source))

    @application.get("/health")
    def health():
        return {"status": "ok", "service": "pikipick-api"}

    @application.get("/health/db")
    def database_health():
        try:
            return db_service.check_connection()
        except (ConfigurationError, SQLAlchemyError, OSError) as error:
            log_failure(error)
            return JSONResponse(status_code=503, content={"status": "unavailable", "code": failure_category(error), "tls_verified": False})

    @application.get("/api/activities")
    def list_activities(db: Session = Depends(get_db)):
        activities = db.scalars(select(Activity).where(Activity.is_active.is_(True)).order_by(Activity.slug)).all()
        return {"activities": [{"id": activity.id, "slug": activity.slug, "title": activity.title,
            "description": activity.description, "versions": [{"id": version.id, "version": version.version,
                "config": effective_activity_config(activity.slug, version.config)} for version in db.scalars(select(ActivityVersion).where(
                    ActivityVersion.activity_id == activity.id, ActivityVersion.is_active.is_(True)).order_by(ActivityVersion.created_at.desc()))]}
            for activity in activities]}

    @application.get("/api/content-catalog")
    def content_catalog(db: Session = Depends(get_db)):
        """LXP discovery metadata backed by the active DB activity versions."""
        published_slugs = set(db.scalars(
            select(Activity.slug)
            .join(ActivityVersion, ActivityVersion.activity_id == Activity.id)
            .where(Activity.is_active.is_(True), ActivityVersion.is_active.is_(True))
        ).all())
        return {"contents": public_catalog(published_slugs)}

    @application.get("/api/books/search")
    def search_books(keyword: str = Query(min_length=1, max_length=80), age: int = Query(default=5, ge=5, le=7),
                     page: int = Query(default=1, ge=1, le=1000), limit: int = Query(default=10, ge=1, le=MAX_PAGE_SIZE)):
        return books.search(keyword.strip(), age, page, limit)

    @application.get("/api/books/popular")
    def popular_books(age: int = Query(ge=5, le=7), page: int = Query(default=1, ge=1, le=1000),
                      limit: int = Query(default=10, ge=1, le=MAX_PAGE_SIZE)):
        return books.popular(age, page, limit)

    @application.get("/api/books/recommendations")
    def book_recommendations(activity: str = Query(min_length=1, max_length=64), age: int = Query(ge=5, le=7),
                             limit: int = Query(default=10, ge=1, le=MAX_PAGE_SIZE)):
        return books.recommendations(activity, age, limit)

    @application.get("/api/rag/health")
    def rag_health():
        return rag.health()

    @application.post("/api/rag/index")
    def rag_index():
        if not rag.settings.rag_index_enabled:
            raise HTTPException(403, "RAG indexing is disabled. Set RAG_INDEX_ENABLED=1 only in an approved development environment.")
        return rag.index_documents()

    @application.post("/api/rag/search")
    def rag_search(payload: RagSearch):
        return rag.search(payload.query.strip(), payload.limit, payload.document_type)

    @application.post("/api/rag/analyze-play")
    def rag_analyze_play(payload: RagPlayAnalysis):
        return rag.analyze_play(payload.observation.strip())

    @application.post("/api/teacher/auth/login")
    def teacher_login(payload: TeacherLogin, db: Session = Depends(get_db)):
        # A generic response prevents email/account enumeration.
        teacher = db.scalar(select(TeacherAccount).where(TeacherAccount.email == payload.email.strip().lower()))
        if teacher is None or not teacher.is_active or not verify_password(payload.password, teacher.password_hash):
            raise HTTPException(401, "Invalid teacher credentials")
        raw_token = secrets.token_urlsafe(32)
        expires_at = utcnow() + timedelta(hours=8)
        db.add(TeacherAuthSession(teacher_id=teacher.id, token_hash=hash_token(raw_token), expires_at=expires_at))
        db.commit()
        return {"access_token": raw_token, "token_type": "Bearer", "expires_at": timestamp(expires_at),
                "teacher": {"role": teacher.role}}

    @application.post("/api/teacher/auth/logout", status_code=204)
    def teacher_logout(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        # Revoke only the presented teacher-auth session. Institution play leases
        # are separate capabilities and are intentionally not modified here.
        token = authorization[7:] if authorization and authorization.startswith("Bearer ") else ""
        if token:
            db.execute(delete(TeacherAuthSession).where(TeacherAuthSession.token_hash == hash_token(token)))
            db.commit()
        return Response(status_code=204)

    @application.get("/api/teacher/me")
    def teacher_me(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        teacher = authorize_teacher(db, authorization)
        return {"id": teacher.id, "role": teacher.role}

    @application.get("/api/teacher/children")
    def teacher_children(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        teacher = authorize_teacher(db, authorization)
        query = select(TeacherChildAssignment).where(TeacherChildAssignment.is_active.is_(True))
        if teacher.role != "ADMIN":
            query = query.where(TeacherChildAssignment.teacher_id == teacher.id)
        assignments = db.scalars(query.order_by(TeacherChildAssignment.created_at.desc())).all()
        children = []
        for assignment in assignments:
            player = db.get(Player, assignment.player_id)
            if player:
                children.append({"id": player.id, "age_band": player.age_band, "assigned_at": timestamp(assignment.created_at)})
        return {"children": children}

    @application.get("/api/teacher/children/{player_id}/dashboard")
    def teacher_child_dashboard(player_id: UUID, days: int = Query(default=30, ge=1, le=365),
                                authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        require_legacy_institution_schema(db)
        teacher = authorize_teacher(db, authorization)
        player = authorize_child_access(db, teacher, player_id)
        return teacher_dashboard_output(db, player, days)

    @application.get("/api/manager/children/{player_id}/home-dashboard")
    def manager_home_dashboard(player_id: UUID, days: int = Query(default=30, ge=1, le=365),
                               authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        manager = authorize_teacher(db, authorization)
        player, grant = authorize_manager_home_access(db, manager, player_id)
        output = manager_home_dashboard_output(db, player, grant, days)
        db.add(ManagerAccessAuditLog(manager_id=manager.id, player_id=player.id,
                                     action="READ_HOME_DASHBOARD", outcome="allowed"))
        db.commit()
        return output

    @application.post("/api/teacher/children/{player_id}/institution-play")
    def issue_institution_play(player_id: UUID, payload: InstitutionPlayLeaseCreate,
                               authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        require_legacy_institution_schema(db)
        teacher = authorize_teacher(db, authorization)
        child = authorize_institution_child(db, teacher, player_id)
        raw_token = secrets.token_urlsafe(32)
        # TiDB DATETIME(0) rounds fractional seconds. Issue the identical UTC
        # deadline that the next lease inherits, without extending its lifetime.
        expires_at = utcnow().replace(microsecond=0) + timedelta(minutes=payload.expires_in_minutes)
        lease = InstitutionPlayLease(institution_id=child.institution_id, teacher_id=teacher.id,
            child_id=child.id, player_id=child.player_id, token_hash=hash_token(raw_token), expires_at=expires_at)
        db.add(lease); db.commit()
        # This capability is for one child play handoff only. It is not a teacher
        # credential and carries no teacher API authority.
        return {"institution_play_token": raw_token, "expires_at": timestamp(expires_at),
                "player_id": child.player_id, "environment": "INSTITUTION"}

    @application.get("/api/guest/session")
    def guest_session(request: Request, response: Response, db: Session = Depends(get_db)):
        settings = db_service.settings or Settings()
        if len(settings.guest_auth_secret) < 32:
            raise HTTPException(503, "Guest play is unavailable")
        player_id = verify_guest_token(request.cookies.get(GUEST_COOKIE), settings.guest_auth_secret)
        if player_id is None:
            player_id = str(UUID(bytes=secrets.token_bytes(16), version=4))
            expires = int(datetime.now(timezone.utc).timestamp()) + GUEST_TTL_SECONDS
            token = issue_guest_token(player_id, settings.guest_auth_secret, expires)
            response.set_cookie(GUEST_COOKIE, token, max_age=GUEST_TTL_SECONDS, httponly=True,
                secure=settings.profile in {"production", "test"},
                samesite="none" if settings.profile in {"production", "test"} else "lax", path="/")
        player = db.get(Player, player_id)
        if player is None:
            player = Player(id=player_id)
            db.add(player)
            db.commit()
        return {"player_id": player.id, "environment": "HOME_GUEST"}

    @application.get("/api/guest/dashboard")
    def guest_dashboard(request: Request, days: int = Query(default=30, ge=1, le=365), db: Session = Depends(get_db)):
        settings = db_service.settings or Settings()
        player_id = verify_guest_token(request.cookies.get(GUEST_COOKIE), settings.guest_auth_secret)
        if not player_id or len(settings.guest_auth_secret) < 32:
            raise HTTPException(401, 'A valid guest session is required')
        player = db.get(Player, player_id)
        if player is None:
            raise HTTPException(401, 'A valid guest session is required')
        result = teacher_dashboard_output(db, player, days, environment='HOME')
        return {**result, 'environment': 'HOME_GUEST'}

    @application.post("/api/sessions", status_code=201)
    def create_session(payload: SessionCreate, request: Request, response: Response, db: Session = Depends(get_db)):
        planned = payload.plan_id is not None or payload.plan_item_id is not None
        if planned and (payload.plan_id is None or payload.plan_item_id is None or not payload.institution_play_token
                        or payload.player_id is None or not payload.session_token):
            raise HTTPException(422, 'Planned sessions require plan, item, player and both tokens')
        if db_service.settings and db_service.settings.profile in {"production", "test"} and not payload.institution_play_token:
            guest_id = verify_guest_token(request.cookies.get(GUEST_COOKIE), db_service.settings.guest_auth_secret)
            if guest_id is None:
                raise HTTPException(401, "A valid guest session is required")
            if payload.player_id is not None and str(payload.player_id) != guest_id:
                raise HTTPException(403, "Player identity does not match the guest session")
            payload.player_id = UUID(guest_id)
        from .phase01_repository import Phase01Conflict
        from .play_execution_service import recover_session_start, persist_new_session_start
        try:
            recovered = recover_session_start(db, payload=payload, data_origin=source, hash_token=hash_token)
        except Phase01Conflict as error:
            raise HTTPException(409, str(error)) from None
        if recovered:
            response.status_code = 200
            return {**session_output(recovered['session']), 'session_token': recovered['session_token'],
                    **({'configuration': public_plan_configuration(recovered['configuration'])}
                       if recovered['configuration'] is not None else {})}
        activity = db.scalar(select(Activity).where(Activity.slug == payload.activity_slug, Activity.is_active.is_(True)))
        if not activity:
            raise HTTPException(404, "Active activity not found")
        query = select(ActivityVersion).where(ActivityVersion.activity_id == activity.id, ActivityVersion.is_active.is_(True))
        if payload.activity_version is not None:
            query = query.where(ActivityVersion.version == payload.activity_version)
        version = db.scalar(query.order_by(ActivityVersion.created_at.desc()))
        if not version:
            raise HTTPException(404, "Active activity version not found")
        config = version_config(version)
        if payload.details.get('play_kind') == 'muk_match' and (
                activity.slug != 'muk-jji-ppa' or payload.mode != 'ATTACK' or payload.institution_play_token
                or 'muk_turn' not in effective_activity_config(activity.slug, config).get('event_types', [])):
            raise HTTPException(422, 'Match sessions require free Muk play')
        if "modes" in config and payload.mode not in config["modes"]:
            raise HTTPException(422, "Mode is not enabled for this activity version")
        if activity.slug in GAME_RULES and "round_result" in config.get("event_types", []) \
                and payload.mode != GAME_RULES[activity.slug][2]:
            raise HTTPException(422, "Mode is not implemented for this learning activity")
        if activity.slug == "rock-paper-scissors" and payload.mode not in ("WIN", "LOSE", "DRAW"):
            raise HTTPException(422, "A rock-paper-scissors session needs WIN, LOSE or DRAW mode")
        if payload.institution_play_token:
            require_legacy_institution_schema(db)
        legacy_schema = legacy_institution_schema_available(db)
        lease = active_institution_lease(db, payload.institution_play_token) if payload.institution_play_token else None
        if lease and payload.player_id is not None and str(payload.player_id) != lease.player_id:
            raise HTTPException(403, "Institution play token does not belong to this player")
        if lease:
            from .phase01_repository import Phase01Conflict
            from .play_execution_service import validate_institution_lease_scope
            try:
                validate_institution_lease_scope(db, lease_id=lease.id, token_hash=lease.token_hash,
                    planned=planned, plan_id=payload.plan_id, item_id=payload.plan_item_id,
                    activity_version_id=version.id, data_origin=source)
            except Phase01Conflict as error:
                raise HTTPException(403, str(error)) from None
        player = db.get(Player, lease.player_id if lease else str(payload.player_id)) if (lease or payload.player_id) else None
        try:
            created = persist_new_session_start(db, payload=payload, player=player, activity_version=version,
                lease=lease, legacy_schema=legacy_schema, data_origin=source, hash_token=hash_token)
        except Phase01Conflict as error:
            raise HTTPException(409, str(error)) from None
        except IntegrityError:
            db.rollback()
            # A concurrent retry can pass the initial lookup before the first
            # request commits. Re-read after rollback and return the committed
            # session when the capability and request payload match.
            try:
                recovered = recover_session_start(db, payload=payload, data_origin=source, hash_token=hash_token)
            except Phase01Conflict:
                recovered = None
            if recovered:
                response.status_code = 200
                return {**session_output(recovered['session']), 'session_token': recovered['session_token'],
                        **({'configuration': public_plan_configuration(recovered['configuration'])}
                           if recovered['configuration'] is not None else {})}
            raise HTTPException(409, 'Session start conflicted with another request; retry with the same client session id') from None
        session = created['session']
        return {**session_output(session), 'session_token': created['session_token'],
                **({'configuration': public_plan_configuration(created['configuration'])}
                   if created['configuration'] is not None else {})}

    @application.post("/api/sessions/{session_id}/events", status_code=201)
    def save_event(session_id: UUID, payload: EventCreate, response: Response,
                   authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        session = authorize_session(db, session_id, authorization)
        version = db.get(ActivityVersion, session.activity_version_id)
        activity = db.get(Activity, version.activity_id)
        validate_event(payload, session, activity, version)
        from .phase01_repository import Phase01Conflict
        from .play_execution_service import InstitutionLeaseInactive, record_play_event
        try:
            result = record_play_event(db, session=session, payload=payload,
                legacy_schema=legacy_institution_schema_available(db))
        except InstitutionLeaseInactive as error:
            db.rollback()
            raise HTTPException(401, str(error)) from None
        except Phase01Conflict as error:
            db.rollback()
            raise HTTPException(409, str(error)) from None
        response.status_code = 200 if result['replayed'] else 201
        receipt = {**event_output(result['event']), "reward_delta": result['reward_delta']}
        if result['replayed']:
            from .reward_service import session_award_slugs
            receipt['session_awarded_badges'] = session_award_slugs(db, session.player_id, session.id)
        return receipt

    @application.post("/api/sessions/{session_id}/handoff", response_model=InstitutionPlayHandoffResponse)
    def handoff_session(session_id: UUID, payload: InstitutionPlayHandoffRequest,
                        authorization: str | None = Header(default=None),
                        x_institution_play_token: str | None = Header(default=None),
                        db: Session = Depends(get_db)):
        session = authorize_session(db, session_id, authorization)
        if not x_institution_play_token:
            raise HTTPException(401, "An institution play capability is required")
        if not legacy_institution_schema_available(db):
            raise HTTPException(503, "Institution play is unavailable")
        from .phase01_repository import Phase01Conflict
        from .play_execution_service import handoff_planned_session
        try:
            result = handoff_planned_session(db, session_id=session.id,
                institution_token_hash=hash_token(x_institution_play_token), request_id=str(payload.request_id),
                next_lease_token_hash=hash_token(payload.next_lease_token),
                next_lease_token=payload.next_lease_token, data_origin=source)
        except Phase01Conflict as error:
            db.rollback()
            raise HTTPException(409, str(error)) from None
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, "Handoff conflicts with an existing session or request") from None
        except Exception:
            db.rollback()
            raise
        return result

    @application.get("/api/sessions/{session_id}")
    def read_session(session_id: UUID, authorization: str | None = Header(default=None),
                     after_sequence: int = Query(default=0, ge=0), limit: int = Query(default=100, ge=1, le=500),
                     db: Session = Depends(get_db)):
        session = authorize_session(db, session_id, authorization)
        events = db.scalars(select(PlayEvent).where(PlayEvent.session_id == session.id,
            PlayEvent.sequence > after_sequence).order_by(PlayEvent.sequence).limit(limit + 1)).all()
        more = len(events) > limit
        page = events[:limit]
        count = db.scalar(select(func.count()).select_from(PlayEvent).where(PlayEvent.session_id == session.id))
        return {"session": session_output(session), "events": [event_output(event) for event in page],
                "event_count": count, "has_more": more,
                "next_after_sequence": page[-1].sequence if page else after_sequence}

    @application.get("/api/sessions/{session_id}/rewards")
    def read_session_rewards(session_id: UUID, authorization: str | None = Header(default=None),
                             db: Session = Depends(get_db)):
        session = authorize_session(db, session_id, authorization)
        return reward_snapshot(db, session.player_id)

    @application.post("/api/sessions/{session_id}/themes/{theme_slug}/discover")
    def discover_theme(session_id: UUID, theme_slug: str,
                       authorization: str | None = Header(default=None),
                       db: Session = Depends(get_db)):
        session = authorize_session(db, session_id, authorization)
        if not mark_theme_discovered(db, session.player_id, theme_slug):
            raise HTTPException(409, "Theme is not unlocked for this player")
        db.commit()
        return reward_snapshot(db, session.player_id)

    @application.middleware("http")
    async def frontend_fallback(request: Request, call_next):
        """Serve built assets and preserve SPA routes after API routing.

        This is response middleware instead of a catch-all route so routes
        added by isolated test fixtures or future integrations remain visible.
        API and health paths deliberately remain API-only.
        """
        response = await call_next(request)
        if response.status_code != 404 or request.method not in {"GET", "HEAD"}:
            return response
        path = request.url.path
        # Never turn a missing review-only endpoint into a successful SPA
        # response. Registered local fixture routes have already run above.
        if path.startswith("/__") or path.split("/", 2)[1] in {"api", "health", "dev"}:
            return response

        frontend_index = FRONTEND_DIST_DIR / "index.html"
        if not frontend_index.is_file():
            return response
        normalized = path.strip("/")
        if not normalized:
            return FileResponse(frontend_index)

        frontend_root = FRONTEND_DIST_DIR.resolve()
        candidate = (FRONTEND_DIST_DIR / normalized).resolve()
        try:
            candidate.relative_to(frontend_root)
        except ValueError:
            return response
        if candidate.is_file():
            return FileResponse(candidate)
        # A path with an extension is an asset request, not client-side
        # navigation. Keep missing assets as honest 404 responses.
        if Path(normalized).suffix:
            return response
        return FileResponse(frontend_index)

    return application


app = create_app()
