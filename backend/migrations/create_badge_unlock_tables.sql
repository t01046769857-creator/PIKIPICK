
-- PIKIPICK: 배지 및 비밀나라 해금 테이블
-- 기존 놀이 데이터 및 사용자 기록 유지

CREATE TABLE IF NOT EXISTS badge_definitions (
    id VARCHAR(36) NOT NULL,
    slug VARCHAR(100) NOT NULL,
    title VARCHAR(100) NOT NULL,
    description VARCHAR(500),
    category VARCHAR(64) NOT NULL,
    criteria JSON NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_badge_slug (slug)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS player_badges (
    id VARCHAR(36) NOT NULL,
    player_id VARCHAR(36) NOT NULL,
    badge_id VARCHAR(36) NOT NULL,
    source_session_id VARCHAR(36),
    earned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_player_badge (player_id, badge_id),
    KEY ix_player_badges_player (player_id),
    CONSTRAINT fk_player_badges_player
        FOREIGN KEY (player_id) REFERENCES players(id),
    CONSTRAINT fk_player_badges_badge
        FOREIGN KEY (badge_id) REFERENCES badge_definitions(id),
    CONSTRAINT fk_player_badges_session
        FOREIGN KEY (source_session_id) REFERENCES play_sessions(id)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS theme_unlock_rules (
    id VARCHAR(36) NOT NULL,
    theme_slug VARCHAR(64) NOT NULL,
    theme_name VARCHAR(100) NOT NULL,
    theme_order INT NOT NULL,
    required_badges INT NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_theme_slug (theme_slug),
    UNIQUE KEY uq_theme_order (theme_order)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS player_theme_unlocks (
    id VARCHAR(36) NOT NULL,
    player_id VARCHAR(36) NOT NULL,
    theme_rule_id VARCHAR(36) NOT NULL,
    unlocked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    discovered_at DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_player_theme (player_id, theme_rule_id),
    CONSTRAINT fk_theme_unlock_player
        FOREIGN KEY (player_id) REFERENCES players(id),
    CONSTRAINT fk_theme_unlock_rule
        FOREIGN KEY (theme_rule_id) REFERENCES theme_unlock_rules(id)
) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
