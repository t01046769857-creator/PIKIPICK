"""Transactional badge awarding and theme unlock reconciliation."""

from collections.abc import Iterable

from sqlalchemy import func, inspect, select
from sqlalchemy.orm import Session

from .models import Activity, ActivityVersion, PlayEvent, PlaySession
from .learning_validation import GAME_RULES
from .reward_models import BadgeDefinition, PlayerBadge, PlayerThemeUnlock, ThemeUnlockRule
from .reward_policy import THEMES
from .reward_rules import BadgeRule, active_badge_rules
from .creative_events import EXPRESSION_ACTIVITY_SLUG, valid_creative_event


REWARD_TABLES = {
    "badge_definitions",
    "player_badges",
    "theme_unlock_rules",
    "player_theme_unlocks",
}


def reward_schema_available(db: Session) -> bool:
    inspector = inspect(db.connection())
    return all(inspector.has_table(table) for table in REWARD_TABLES)


def _player_sessions(db: Session, player_id: str) -> list[tuple[PlaySession, str]]:
    rows = db.execute(
        select(PlaySession, Activity.slug)
        .join(ActivityVersion, ActivityVersion.id == PlaySession.activity_version_id)
        .join(Activity, Activity.id == ActivityVersion.activity_id)
        .where(PlaySession.player_id == player_id)
        .order_by(PlaySession.started_at)
    ).all()
    return [(row[0], row[1]) for row in rows]


def _events_for(db: Session, sessions: Iterable[PlaySession]) -> list[PlayEvent]:
    ids = [item.id for item in sessions]
    if not ids:
        return []
    return list(db.scalars(select(PlayEvent).where(PlayEvent.session_id.in_(ids)).order_by(PlayEvent.received_at, PlayEvent.sequence)).all())


def _source_session(sessions: list[tuple[PlaySession, str]], slug: str, session_id: str | None) -> str | None:
    for session, activity in sessions:
        if activity == slug and (session_id is None or session.id == session_id):
            return session.id
    return None


def _is_eligible(rule: BadgeRule, sessions: list[tuple[PlaySession, str]], events: list[PlayEvent]) -> bool:
    criteria = rule.criteria
    kind = criteria.get("kind")
    if kind == "first_session":
        return any(activity == criteria.get("activity") for _, activity in sessions)
    if kind in {"expression_experience", "expression_nonempty_work", "expression_activity_variety"}:
        expression_sessions = {
            session.id for session, activity in sessions
            if activity == EXPRESSION_ACTIVITY_SLUG
        }
        valid = [event for event in events if event.session_id in expression_sessions and
                 valid_creative_event(event.event_type, event.details)]
        if kind == "expression_nonempty_work":
            return any(event.event_type in {"creative_work_saved", "creative_work_completed"} and
                       event.details.get("content_count", 0) > 0 for event in valid)
        if kind == "expression_activity_variety":
            return len({event.details["activity_id"] for event in valid if event.event_type == "creative_activity_started"}) >= 3
        return any(
            event.session_id in expression_sessions
            and event.event_type == "creative_activity_started"
            and valid_creative_event(event.event_type, event.details)
            for event in events
        )
    if kind == "independent_rule":
        activity = criteria.get("activity")
        level = criteria.get("level")
        game_rules = GAME_RULES.get(activity)
        if not game_rules or not isinstance(level, int) or not 1 <= level <= len(game_rules[1]):
            return False
        rule_id = game_rules[1][level - 1]
        session_ids = {session.id for session, slug in sessions if slug == activity}
        count = sum(
            1 for event in events
            if event.session_id in session_ids
            and event.event_type == "round_result"
            and event.success is True
            and isinstance(event.details, dict)
            and event.details.get("level") == level
            and event.details.get("rule_id") == rule_id
            and event.details.get("used_hint") is False
        )
        return count >= int(criteria.get("attempts", 3))
    if kind == "rps_mode":
        mode = criteria.get("mode")
        session_ids = {session.id for session, slug in sessions if slug == "rock-paper-scissors" and session.mode == mode}
        return any(event.session_id in session_ids and event.event_type == "round_result" and event.success is True for event in events)
    activity = criteria.get("activity")
    if kind in {"rps_gesture_variety", "rps_mode_variety"}:
        activity = "rock-paper-scissors"
    activity_sessions = {session.id: session for session, slug in sessions if slug == activity}
    activity_events = [event for event in events if event.session_id in activity_sessions and event.event_type == "round_result"]
    if kind == "distinct_problem_rule":
        level = criteria.get("level")
        problems = {
            event.details.get("problem_id") for event in activity_events
            if isinstance(event.details, dict)
            and event.details.get("level") == level
            and event.success is True
            and event.details.get("used_hint") is False
        }
        return len(problems) >= int(criteria.get("distinct", 3))
    if kind == "variety_rule":
        if activity == "rock-paper-scissors":
            values = {
                (event.details.get("player"), event.details.get("opponent"), event.details.get("mode"))
                for event in activity_events if isinstance(event.details, dict)
            }
        else:
            values = {event.details.get("problem_id") for event in activity_events if isinstance(event.details, dict)}
        return len(values) >= int(criteria.get("distinct", 6))
    if kind == "growth_rule":
        return (_has_rps_recovery(activity_events, require_later_session=False)
                if activity == "rock-paper-scissors"
                else _has_recovery(activity_events, require_later_session=False))
    if kind == "retry_recovery":
        return (_has_rps_recovery(activity_events, require_later_session=True)
                if activity == "rock-paper-scissors"
                else _has_recovery(activity_events, require_later_session=True))
    if kind == "session_count":
        # A completed session is valid evidence even when it contains no
        # round_result event (for example, a child exits immediately).  Count
        # the activity's session rows rather than only sessions represented in
        # the filtered round-event list.
        completed = {
            session.id for session in activity_sessions.values()
            if session.status == "completed"
        }
        return len(completed) >= int(criteria.get("sessions", 3))
    if kind == "rps_gesture_variety":
        values = {
            event.details.get("player") for event in activity_events
            if isinstance(event.details, dict)
            and (not criteria.get("require_success", True) or event.success is True)
        }
        return len(values) >= int(criteria.get("distinct", 3))
    if kind == "rps_mode_variety":
        modes = {activity_sessions[event.session_id].mode for event in activity_events if event.session_id in activity_sessions}
        return len(modes) >= int(criteria.get("distinct", 3))
    # Expression events do not currently have a server contract.
    return False


def _has_recovery(events: list[PlayEvent], *, require_later_session: bool) -> bool:
    by_problem: dict[str, list[PlayEvent]] = {}
    for event in events:
        if not isinstance(event.details, dict):
            continue
        key = str(event.details.get("problem_id") or (
            event.details.get("player"), event.details.get("opponent"), event.details.get("mode")
        ))
        by_problem.setdefault(key, []).append(event)
    for attempts in by_problem.values():
        failed_sessions = {event.session_id for event in attempts if event.success is False}
        for event in attempts:
            if event.success is True and event.details.get("used_hint") is False:
                if not require_later_session or any(session_id != event.session_id for session_id in failed_sessions):
                    return True
    return False


def _has_rps_recovery(events: list[PlayEvent], *, require_later_session: bool) -> bool:
    failed = [event for event in events if event.success is False]
    successful = [event for event in events if event.success is True]
    return any(
        earlier.received_at <= later.received_at
        and (not require_later_session or earlier.session_id != later.session_id)
        for earlier in failed for later in successful
    )


def reconcile_rewards(db: Session, player_id: str, source_session_id: str | None = None) -> dict:
    """Award eligible badges and unlock themes in the caller's transaction.

    The caller must commit or roll back.  No client-provided success flag is
    used here; all inputs come from already validated ``play_events`` rows.
    """
    if not reward_schema_available(db):
        return {"awarded_badges": [], "unlocked_themes": []}

    sessions = _player_sessions(db, player_id)
    events = _events_for(db, [session for session, _ in sessions])
    definitions = {item.slug: item for item in db.scalars(select(BadgeDefinition).where(BadgeDefinition.is_active.is_(True))).all()}
    existing = {
        badge.badge_id
        for badge in db.scalars(select(PlayerBadge).where(PlayerBadge.player_id == player_id)).all()
    }
    awarded: list[str] = []
    for rule in active_badge_rules():
        definition = definitions.get(rule.slug)
        if definition is None or definition.id in existing or not _is_eligible(rule, sessions, events):
            continue
        source = source_session_id or _source_session(sessions, rule.criteria.get("activity", ""), None)
        db.add(PlayerBadge(player_id=player_id, badge_id=definition.id, source_session_id=source))
        existing.add(definition.id)
        awarded.append(rule.slug)

    # Flush before counting, so badges awarded by this event participate in the
    # same transaction's unlock decision.
    db.flush()
    earned_count = db.scalar(select(func.count()).select_from(PlayerBadge).where(PlayerBadge.player_id == player_id)) or 0
    active_rules = list(db.scalars(select(ThemeUnlockRule).where(ThemeUnlockRule.is_active.is_(True)).order_by(ThemeUnlockRule.theme_order)).all())
    unlocked_rows = {row.theme_rule_id: row for row in db.scalars(select(PlayerThemeUnlock).where(PlayerThemeUnlock.player_id == player_id)).all()}
    unlocked_themes: list[str] = []
    preceding = True
    for rule in active_rules:
        qualifies = preceding and earned_count >= rule.required_badges
        row = unlocked_rows.get(rule.id)
        if qualifies and row is None:
            row = PlayerThemeUnlock(player_id=player_id, theme_rule_id=rule.id)
            db.add(row)
            unlocked_rows[rule.id] = row
            unlocked_themes.append(rule.theme_slug)
        preceding = qualifies or row is not None
    return {"awarded_badges": awarded, "unlocked_themes": unlocked_themes}


def session_award_slugs(db: Session, player_id: str, session_id: str) -> list[str]:
    """Recover only persisted awards from this authenticated session on replay."""
    if not reward_schema_available(db):
        return []
    return list(db.scalars(
        select(BadgeDefinition.slug)
        .join(PlayerBadge, PlayerBadge.badge_id == BadgeDefinition.id)
        .where(PlayerBadge.player_id == player_id, PlayerBadge.source_session_id == session_id)
        .order_by(PlayerBadge.earned_at, BadgeDefinition.slug)
    ))


def reward_snapshot(db: Session, player_id: str) -> dict:
    if not reward_schema_available(db):
        return {"badges": [], "themes": [], "schema_ready": False}
    badges = list(db.execute(
        select(BadgeDefinition, PlayerBadge.earned_at)
        .join(PlayerBadge, PlayerBadge.badge_id == BadgeDefinition.id)
        .where(PlayerBadge.player_id == player_id)
        .order_by(PlayerBadge.earned_at, BadgeDefinition.slug)
    ).all())
    earned_slugs = [definition.slug for definition, _ in badges]
    rows = db.scalars(select(ThemeUnlockRule).order_by(ThemeUnlockRule.theme_order)).all()
    unlocked = {row.theme_rule_id: row for row in db.scalars(select(PlayerThemeUnlock).where(PlayerThemeUnlock.player_id == player_id)).all()}
    return {
        "schema_ready": True,
        "earned_badge_count": len(earned_slugs),
        "badges": [{"id": definition.id, "slug": definition.slug, "title": definition.title,
                    "description": definition.description, "category": definition.category,
                    "earned_at": earned_at.isoformat() if earned_at else None} for definition, earned_at in badges],
        "themes": [{"theme_slug": rule.theme_slug, "theme_name": rule.theme_name,
                    "theme_order": rule.theme_order, "required_badges": rule.required_badges,
                    "is_active": rule.is_active, "unlocked": rule.id in unlocked,
                    "unlocked_at": unlocked[rule.id].unlocked_at.isoformat() if rule.id in unlocked else None,
                    "discovered_at": unlocked[rule.id].discovered_at.isoformat() if rule.id in unlocked and unlocked[rule.id].discovered_at else None}
                   for rule in rows],
    }


def mark_theme_discovered(db: Session, player_id: str, theme_slug: str) -> bool:
    row = db.scalar(select(PlayerThemeUnlock).join(ThemeUnlockRule).where(
        PlayerThemeUnlock.player_id == player_id,
        ThemeUnlockRule.theme_slug == theme_slug,
    ))
    if row is None:
        return False
    if row.discovered_at is None:
        from .models import utcnow
        row.discovered_at = utcnow()
    return True
