"""Refresh only revision 0006 in the non-executable review SQL, without a DB."""
from pathlib import Path

from sqlalchemy.dialects import mysql
from sqlalchemy.schema import CreateIndex, CreateTable

from .migrate import PHASE01_REVISION, Phase01Metadata, schema_fingerprint
from .phase01_models import TABLES


def export():
    output = (Path(__file__).resolve().parent.parent / 'frontend' / 'docs' / 'features'
              / 'PIKIPICK_2_0_dev_db_ddl_review.sql')
    marker = '-- Candidate 0006; existing migration guard and preflight are mandatory.'
    original = output.read_text(encoding='utf-8')
    if original.count(marker) != 1:
        raise ValueError('Expected exactly one 0006 review marker')
    parts = [original.split(marker)[0].rstrip(), marker]
    tables = set(TABLES)
    for table in Phase01Metadata.sorted_tables:
        if table in tables:
            parts.append(str(CreateTable(table).compile(dialect=mysql.dialect())).strip() + ';')
            for index in sorted(table.indexes, key=lambda item: item.name or ''):
                parts.append(str(CreateIndex(index).compile(dialect=mysql.dialect())).strip() + ';')
    parts.extend(['-- Journal entry after successful creation and validation only:',
        f"-- INSERT INTO schema_migrations (version, schema_hash, applied_at) VALUES ('{PHASE01_REVISION}', '{schema_fingerprint(Phase01Metadata)}', UTC_TIMESTAMP());"])
    output.write_text('\n\n'.join(parts) + '\n', encoding='utf-8')


if __name__ == '__main__':
    export()
