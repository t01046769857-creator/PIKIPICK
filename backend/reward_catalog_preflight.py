"""Read-only badge/theme catalogue reconciliation and SQL preparation.

This module deliberately does not mutate a database.  It compares the 70
frontend artwork entries with the backend candidate rules, optionally reads
the current reward tables through the existing TLS-configured Database, and
can emit an additive SQL *plan* for operator review.  The emitted SQL is not
executed by this tool.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import asdict, dataclass
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5


ROOT = Path(__file__).resolve().parents[1]
CATALOG_PATH = ROOT / "frontend/src/game/rewards/badgeImageCatalog.ts"
BADGE_ASSET_DIR = ROOT / "frontend/src/assets/badges/collection"


@dataclass(frozen=True)
class ArtworkEntry:
    number: int
    name: str
    slug: str
    active_candidate: bool
    image_path: str


def read_frontend_catalog(path: Path = CATALOG_PATH) -> list[ArtworkEntry]:
    source = path.read_text(encoding="utf-8")
    pattern = re.compile(
        r"\{\s*\n\s*\"number\":\s*(\d+),\s*\n"
        r"\s*\"name\":\s*\"(.*?)\",\s*\n"
        r"\s*\"ruleSlug\":\s*\"(.*?)\",\s*\n"
        r"\s*\"activeCandidate\":\s*(true|false)",
        re.DOTALL,
    )
    entries: list[ArtworkEntry] = []
    for match in pattern.finditer(source):
        number = int(match.group(1))
        entries.append(
            ArtworkEntry(
                number=number,
                name=match.group(2),
                slug=match.group(3),
                active_candidate=match.group(4) == "true",
                image_path=f"frontend/src/assets/badges/collection/badge-{number:02d}.png",
            )
        )
    if not entries:
        raise RuntimeError(f"No badge entries found in {path}")
    return entries


def read_backend_rules():
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    from backend.reward_rules import BADGE_RULES  # local import keeps CLI startup small

    return list(BADGE_RULES)


def build_report(include_database: bool = False) -> dict:
    artwork = read_frontend_catalog()
    rules = read_backend_rules()
    by_artwork = {entry.slug: entry for entry in artwork}
    by_rule = {rule.slug: rule for rule in rules}

    rule_only = sorted(set(by_rule) - set(by_artwork))
    artwork_only = sorted(set(by_artwork) - set(by_rule))
    duplicate_artwork_slugs = sorted(
        slug for slug in {entry.slug for entry in artwork}
        if sum(item.slug == slug for item in artwork) > 1
    )
    duplicate_rule_slugs = sorted(
        slug for slug in {rule.slug for rule in rules}
        if sum(item.slug == slug for item in rules) > 1
    )

    rows = []
    for entry in sorted(artwork, key=lambda item: item.number):
        rule = by_rule.get(entry.slug)
        image_exists = (ROOT / entry.image_path).is_file()
        rows.append(
            {
                "number": entry.number,
                "name": entry.name,
                "slug": entry.slug,
                "image_path": entry.image_path,
                "image_exists": image_exists,
                "frontend_active_candidate": entry.active_candidate,
                "backend_rule_exists": rule is not None,
                "backend_rule_active": bool(rule.active) if rule else None,
                "category": rule.category if rule else None,
                "criteria": rule.criteria if rule else None,
                "condition_status": (
                    "matched_candidate_rule" if rule and image_exists else "unresolved"
                ),
                "prepared_id": str(uuid5(NAMESPACE_URL, f"pikipick:badge:{entry.slug}")),
            }
        )

    report: dict = {
        "source": {
            "frontend_catalog": str(CATALOG_PATH.relative_to(ROOT)),
            "backend_rules": "backend/reward_rules.py",
            "authority": "candidate rules/artwork catalog; original MySQL dump not present",
        },
        "counts": {
            "frontend_artwork": len(artwork),
            "frontend_unique_slugs": len(by_artwork),
            "backend_candidate_rules": len(rules),
            "backend_unique_slugs": len(by_rule),
            "backend_active_candidates": sum(1 for rule in rules if rule.active),
            "backend_inactive_candidates": sum(1 for rule in rules if not rule.active),
            "matched_artwork_rules": sum(1 for row in rows if row["backend_rule_exists"]),
            "missing_images": sum(1 for row in rows if not row["image_exists"]),
        },
        "difference": {
            "backend_rule_only": rule_only,
            "frontend_artwork_only": artwork_only,
            "duplicate_frontend_slugs": duplicate_artwork_slugs,
            "duplicate_backend_slugs": duplicate_rule_slugs,
            "interpretation": (
                "The 71st candidate is draft-v1:EXPRESSION:PAPER. It has no official "
                "artwork catalog entry and must not be inserted as one of the 70 badges."
                if rule_only == ["draft-v1:EXPRESSION:PAPER"]
                else "The candidate/catalog difference needs manual review."
            ),
        },
        "badges": rows,
        "theme_policy": {
            "current_tidb_baseline": [4, 8, 11, 21, 34],
            "code_proposal_in_migrate_py": [4, 8, 11, 21, 34],
            "user_confirmed": {"sprout-hill": 4, "magic-spring": 8,
                               "rainbow-bridge": 11, "cloud-garden": 21,
                               "starlight-palace": 34},
            "remaining_user_approval_required": [],
            "status": "approved_baseline_for_isolated_validation; production tables remain read-only",
            "active_rows_must_not_change": True,
        },
    }

    if include_database:
        report["database"] = read_database_snapshot()
    return report


def read_database_snapshot() -> dict:
    """SELECT-only snapshot. No INSERT/UPDATE/DELETE/DDL is issued."""
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    from sqlalchemy import text
    from backend.database import Database

    database = Database()
    engine = database.require_engine()
    result: dict = {"read_only": True, "tables": {}}
    try:
        with engine.connect() as connection:
            for table in (
                "badge_definitions",
                "player_badges",
                "theme_unlock_rules",
                "player_theme_unlocks",
            ):
                rows = connection.execute(text(f"SELECT * FROM {table} ORDER BY 1")).mappings().all()
                result["tables"][table] = {
                    "count": len(rows),
                    "rows": [dict(row) for row in rows],
                }
    finally:
        engine.dispose()
    return result


def sql_literal(value) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, (dict, list)):
        value = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    return "'" + str(value).replace("\\", "\\\\").replace("'", "''") + "'"


def emit_sql(report: dict) -> str:
    """Emit an additive, idempotent plan; this function never executes SQL."""
    lines = [
        "-- PREPARED ADDITIVE PLAN: review before execution; never activates reward conditions.",
        "-- Every imported definition is inactive. Player badge/unlock rows are never modified.",
        "START TRANSACTION;",
    ]
    for row in report["badges"]:
        if not row["backend_rule_exists"] or not row["image_exists"]:
            continue
        lines.append(
            "INSERT INTO badge_definitions "
            "(id, slug, title, description, category, criteria, is_active) VALUES ("
            + ", ".join(
                [
                    sql_literal(row["prepared_id"]),
                    sql_literal(row["slug"]),
                    sql_literal(row["name"]),
                    "NULL",
                    sql_literal(row["category"]),
                    sql_literal(row["criteria"]),
                    "0",  # import definitions inactive; activation requires separate approval
                ]
            )
            + ") ON DUPLICATE KEY UPDATE id = id;"
        )
    lines.extend(
        [
            "-- No theme rules are inserted or changed by this prepared plan.",
            "-- Approved thresholds are used only by isolated validation until an operator executes a separately reviewed seed.",
            "COMMIT;",
        ]
    )
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="PIKIPICK reward catalogue preflight")
    parser.add_argument("--db-read", action="store_true", help="also run SELECT-only TiDB snapshot")
    parser.add_argument("--json-out", type=Path, help="write the comparison report JSON")
    parser.add_argument("--sql-out", type=Path, help="write a prepared SQL plan; never execute it")
    args = parser.parse_args()

    report = build_report(include_database=args.db_read)
    encoded = json.dumps(report, ensure_ascii=False, indent=2, default=str)
    if args.json_out:
        args.json_out.write_text(encoded + "\n", encoding="utf-8")
    if args.sql_out:
        args.sql_out.write_text(emit_sql(report), encoding="utf-8")
    print(encoded)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
