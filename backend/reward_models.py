
from datetime import datetime

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Table,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from .models import new_id, utcnow


# 기존 마이그레이션 메타데이터 보호
class RewardBase(DeclarativeBase):
    pass


# 외래 키 연결용 참조 테이블
# 실제 DB에 이미 존재하며, 여기서 생성하지 않음
Table(
    "players",
    RewardBase.metadata,
    Column("id", String(36), primary_key=True),
)

Table(
    "play_sessions",
    RewardBase.metadata,
    Column("id", String(36), primary_key=True),
)


# 1. 배지 정의
class BadgeDefinition(RewardBase):
    __tablename__ = "badge_definitions"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=new_id
    )
    slug: Mapped[str] = mapped_column(
        String(100), unique=True
    )
    title: Mapped[str] = mapped_column(String(100))
    description: Mapped[str | None] = mapped_column(
        String(500), nullable=True
    )
    category: Mapped[str] = mapped_column(String(64))
    criteria: Mapped[dict] = mapped_column(JSON)
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=utcnow
    )


# 2. 아동별 획득 배지
class PlayerBadge(RewardBase):
    __tablename__ = "player_badges"
    __table_args__ = (
        UniqueConstraint(
            "player_id",
            "badge_id",
            name="uq_player_badge",
        ),
        Index("ix_player_badges_player", "player_id"),
    )

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=new_id
    )
    player_id: Mapped[str] = mapped_column(
        ForeignKey("players.id")
    )
    badge_id: Mapped[str] = mapped_column(
        ForeignKey("badge_definitions.id")
    )
    source_session_id: Mapped[str | None] = mapped_column(
        ForeignKey("play_sessions.id"),
        nullable=True,
    )
    earned_at: Mapped[datetime] = mapped_column(
        DateTime, default=utcnow
    )


# 3. 비밀나라 테마 해금 규칙
class ThemeUnlockRule(RewardBase):
    __tablename__ = "theme_unlock_rules"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=new_id
    )
    theme_slug: Mapped[str] = mapped_column(
        String(64), unique=True
    )
    theme_name: Mapped[str] = mapped_column(String(100))
    theme_order: Mapped[int] = mapped_column(
        Integer, unique=True
    )
    required_badges: Mapped[int] = mapped_column(Integer)
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=utcnow
    )


# 4. 아동별 테마 해금 기록
class PlayerThemeUnlock(RewardBase):
    __tablename__ = "player_theme_unlocks"
    __table_args__ = (
        UniqueConstraint(
            "player_id",
            "theme_rule_id",
            name="uq_player_theme",
        ),
    )

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=new_id
    )
    player_id: Mapped[str] = mapped_column(
        ForeignKey("players.id")
    )
    theme_rule_id: Mapped[str] = mapped_column(
        ForeignKey("theme_unlock_rules.id")
    )
    unlocked_at: Mapped[datetime] = mapped_column(
        DateTime, default=utcnow
    )
    discovered_at: Mapped[datetime | None] = mapped_column(
        DateTime, nullable=True
    )
