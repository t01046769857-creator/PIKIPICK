"""Export the daily API contract without connecting to any configured database."""
import json
from pathlib import Path
import sys
from unittest.mock import patch

from sqlalchemy import create_engine

from .database import Database
from .settings import Settings


def export(*, check=False):
    # main has a module-level application; never load local DB settings here.
    with patch.object(Settings, 'from_env', return_value=Settings(profile='test')):
        from .main import create_app
    engine = create_engine('sqlite://')
    try:
        app = create_app(Database(settings=Settings(profile='test'), engine=engine))
        schema = app.openapi()
        schema['paths'] = {path: value for path, value in schema['paths'].items()
                           if path.startswith('/api/v1/daily/')
                           or path == '/api/sessions/{session_id}/handoff'}
        components = schema.get('components', {}).get('schemas', {})
        pending = []

        def collect(value):
            if isinstance(value, dict):
                ref = value.get('$ref')
                if isinstance(ref, str) and ref.startswith('#/components/schemas/'):
                    pending.append(ref.rsplit('/', 1)[-1])
                for nested in value.values():
                    collect(nested)
            elif isinstance(value, list):
                for nested in value:
                    collect(nested)

        collect(schema['paths'])
        selected = {}
        while pending:
            name = pending.pop()
            if name not in selected:
                selected[name] = components[name]
                collect(components[name])
        schema['components'] = {'schemas': dict(sorted(selected.items()))}
        output = Path(__file__).resolve().parent.parent / 'frontend' / 'src' / 'game' / 'dailyOpenApi.json'
        content = json.dumps(schema, ensure_ascii=False, indent=2, sort_keys=True) + '\n'
        if check:
            if not output.is_file() or output.read_text(encoding='utf-8') != content:
                raise SystemExit('Daily API OpenAPI contract is out of date')
        else:
            output.write_text(content, encoding='utf-8')
    finally:
        engine.dispose()


if __name__ == '__main__':
    if len(sys.argv) > 2 or (len(sys.argv) == 2 and sys.argv[1] != '--check'):
        raise SystemExit('Usage: python -m backend.export_phase01_openapi [--check]')
    export(check='--check' in sys.argv)
