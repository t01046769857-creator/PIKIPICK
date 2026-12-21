import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from sqlalchemy import create_engine
from backend.settings import ConfigurationError, Settings
from backend.database import Database
from backend.migrate import apply_migrations, seed_activities, seed_learning_activities, seed_reward_catalog, seed_expression_activity, refuse_production_mutation


class EnvironmentProfileTests(unittest.TestCase):
    def setUp(self):
        self.system_env = {key: os.environ[key] for key in ('SystemRoot', 'WINDIR', 'PATH', 'TEMP', 'TMP') if key in os.environ}
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / 'ca.pem').write_text('test-only', encoding='utf-8')
        (self.root / '.env').write_text('DB_HOST=dev.example.invalid\nDB_PORT=4000\nDB_NAME=devdb\nDB_RUNTIME_USER=dev\nDB_RUNTIME_PASSWORD=dev-secret\nDB_SSL_CA=ca.pem\n', encoding='utf-8')
        self.root_patch = patch('backend.settings.BACKEND_DIR', self.root)
        self.root_patch.start()
        self.env_patch = patch.dict(os.environ, {}, clear=True)
        self.env_patch.start()

    def tearDown(self):
        self.env_patch.stop()
        self.root_patch.stop()
        self.temp.cleanup()

    def production(self, **overrides):
        values = {'DB_TARGET_ENV': 'production', 'DB_HOST': 'prod.example.invalid', 'DB_PORT': '4000',
                  'DB_NAME': 'proddb', 'DB_RUNTIME_USER': 'svc', 'DB_RUNTIME_PASSWORD': 'synthetic', 'DB_SSL_CA': 'ca.pem',
                  'GUEST_AUTH_SECRET': 'synthetic-production-secret-' * 2,
                  'DB_EXPECTED_HOST': 'prod.example.invalid', 'DB_EXPECTED_PORT': '4000', 'DB_EXPECTED_NAME': 'proddb'}
        values.update(overrides)
        (self.root / '.env.production').write_text(''.join(f'{k}={v}\n' for k, v in values.items()), encoding='utf-8')

    def test_explicit_development_uses_existing_file_not_inherited_variables(self):
        os.environ.update({'PIKIPICK_ENV':'development','DB_HOST':'wrong.invalid','DB_RUNTIME_PASSWORD':'wrong'})
        value = Settings.from_env()
        self.assertEqual((value.profile, value.db_host, value.db_name), ('development', 'dev.example.invalid', 'devdb'))
        self.assertEqual(value.db_password, 'dev-secret')
        self.assertEqual(value.data_origin, 'actual')

    def test_data_origin_comes_from_server_profile_and_rejects_unknown_values(self):
        (self.root / '.env').write_text(
            'DB_HOST=dev.example.invalid\nDB_PORT=4000\nDB_NAME=devdb\n'
            'DB_RUNTIME_USER=dev\nDB_RUNTIME_PASSWORD=dev-secret\nDB_SSL_CA=ca.pem\n'
            'PIKIPICK_DATA_ORIGIN=synthetic\n', encoding='utf-8')
        os.environ['PIKIPICK_ENV'] = 'development'
        self.assertEqual(Settings.from_env().data_origin, 'synthetic')
        (self.root / '.env').write_text(
            'DB_HOST=dev.example.invalid\nDB_PORT=4000\nDB_NAME=devdb\n'
            'DB_RUNTIME_USER=dev\nDB_RUNTIME_PASSWORD=dev-secret\nDB_SSL_CA=ca.pem\n'
            'PIKIPICK_DATA_ORIGIN=client\n', encoding='utf-8')
        with self.assertRaisesRegex(ConfigurationError, 'PIKIPICK_DATA_ORIGIN'):
            Settings.from_env()

    def test_test_profile_identity_and_migration_guard(self):
        host = 'gateway.tidbcloud.com'
        (self.root / '.env').write_text(f'DB_HOST={host}\nDB_RUNTIME_USER=devprefix.root\n', encoding='utf-8')
        self.production(DB_HOST=host, DB_EXPECTED_HOST=host, DB_RUNTIME_USER='prodprefix.root', DB_EXPECTED_INSTANCE_PREFIX='prodprefix')
        values = {'DB_TARGET_ENV':'test', 'DB_HOST':host, 'DB_PORT':'4000', 'DB_NAME':'testdb',
                  'DB_RUNTIME_USER':'testprefix.root', 'DB_RUNTIME_PASSWORD':'synthetic', 'DB_SSL_CA':'ca.pem',
                  'GUEST_AUTH_SECRET':'synthetic-test-secret-' * 3, 'DB_EXPECTED_HOST':host,
                  'DB_EXPECTED_PORT':'4000', 'DB_EXPECTED_NAME':'testdb', 'DB_EXPECTED_INSTANCE_PREFIX':'testprefix'}
        def save():
            (self.root / '.env.test').write_text(''.join(f'{k}={v}\n' for k,v in values.items()), encoding='utf-8')
        save(); os.environ['PIKIPICK_ENV'] = 'test'
        self.assertEqual(Settings.from_env().profile, 'test')
        engine = create_engine(f'mysql+pymysql://testprefix.root:synthetic@{host}:4000/testdb')
        with self.assertRaises(ConfigurationError): refuse_production_mutation(engine)
        os.environ['PIKIPICK_TEST_ALLOW_MIGRATIONS'] = '1'
        refuse_production_mutation(engine)
        for name in ('devprefix.root', 'prodprefix.root', 'wrongprefix.root'):
            values['DB_RUNTIME_USER'] = name; save()
            with self.assertRaises(ConfigurationError): Settings.from_env()
        values['DB_RUNTIME_USER'] = 'testprefix.root'; values['DB_EXPECTED_INSTANCE_PREFIX'] = ''; save()
        with self.assertRaises(ConfigurationError): Settings.from_env()
        engine.dispose()

    def test_local_requires_loopback_and_uses_selected_file(self):
        (self.root / '.env.local').write_text('DB_HOST=127.0.0.1\nDB_PORT=3307\nDB_NAME=localdb\nDB_USER=test\nDB_PASSWORD=test\nDB_ALLOW_INSECURE_LOCAL=1\n', encoding='utf-8')
        os.environ['PIKIPICK_ENV'] = 'local'
        self.assertEqual(Settings.from_env().db_name, 'localdb')
        (self.root / '.env.local').write_text('DB_HOST=remote.invalid\nDB_NAME=x\nDB_USER=x\nDB_PASSWORD=x\nDB_SSL_CA=ca.pem\n', encoding='utf-8')
        with self.assertRaises(ConfigurationError): Settings.from_env()

    def test_production_does_not_fallback_and_invalid_target_fails(self):
        os.environ.update({'PIKIPICK_ENV':'production','DB_HOST':'dev.example.invalid','DB_RUNTIME_PASSWORD':'inherited'})
        with self.assertRaises(ConfigurationError): Settings.from_env()
        self.production(DB_RUNTIME_PASSWORD='')
        with self.assertRaises(ConfigurationError): Database()
        self.production(DB_EXPECTED_HOST='different.invalid')
        with self.assertRaises(ConfigurationError): Settings.from_env()
        self.production(DB_HOST='dev.example.invalid', DB_EXPECTED_HOST='dev.example.invalid')
        with self.assertRaises(ConfigurationError): Settings.from_env()
        self.production()
        self.assertEqual(Settings.from_env().db_host, 'prod.example.invalid')

    def test_environment_source_never_reads_profile_file(self):
        self.production()
        os.environ.update({'PIKIPICK_ENV':'production','PIKIPICK_CONFIG_SOURCE':'environment'})
        with self.assertRaises(ConfigurationError): Settings.from_env()
        os.environ.update({'DB_TARGET_ENV':'production','DB_HOST':'prod.example.invalid','DB_PORT':'4000',
            'DB_NAME':'proddb','DB_RUNTIME_USER':'svc','DB_RUNTIME_PASSWORD':'synthetic','DB_SSL_CA':str(self.root / 'ca.pem'),
            'DB_EXPECTED_HOST':'prod.example.invalid','DB_EXPECTED_PORT':'4000','DB_EXPECTED_NAME':'proddb',
            'GUEST_AUTH_SECRET':'synthetic-production-secret-' * 2})
        self.assertEqual(Settings.from_env().profile, 'production')

    def test_profile_and_interpolation_rejected(self):
        os.environ['PIKIPICK_ENV'] = 'unknown'
        with self.assertRaises(ConfigurationError): Settings.from_env()
        os.environ['PIKIPICK_ENV'] = 'production'
        self.production(DB_HOST='${DB_HOST}')
        with self.assertRaises(ConfigurationError): Settings.from_env()

    def test_development_cannot_point_at_configured_production_host(self):
        self.production()
        (self.root / '.env').write_text('DB_HOST=prod.example.invalid\nDB_PORT=4000\nDB_NAME=devdb\nDB_RUNTIME_USER=test\nDB_RUNTIME_PASSWORD=test\nDB_SSL_CA=ca.pem\n', encoding='utf-8')
        os.environ['PIKIPICK_ENV'] = 'development'
        with self.assertRaises(ConfigurationError): Settings.from_env()

    def test_legacy_cannot_point_at_configured_production_host(self):
        self.production()
        os.environ.update({'DB_HOST':'prod.example.invalid', 'DB_NAME':'proddb',
                           'DB_USER':'svc', 'DB_PASSWORD':'synthetic', 'DB_SSL_CA':str(self.root / 'ca.pem')})
        with self.assertRaises(ConfigurationError): Settings.from_env()

    def test_production_environment_marker_requires_explicit_profile(self):
        os.environ['DB_TARGET_ENV'] = 'production'
        with self.assertRaises(ConfigurationError): Settings.from_env()

    def test_shared_tidb_endpoint_requires_distinct_verified_instance(self):
        host = 'shared.tidbcloud.com'
        (self.root / '.env').write_text(f'DB_HOST={host}\nDB_PORT=4000\nDB_NAME=devdb\nDB_RUNTIME_USER=devprefix.root\nDB_RUNTIME_PASSWORD=test\nDB_SSL_CA=ca.pem\n', encoding='utf-8')
        os.environ['PIKIPICK_ENV'] = 'production'
        base = dict(DB_HOST=host, DB_EXPECTED_HOST=host, DB_RUNTIME_USER='devprefix.root', DB_EXPECTED_INSTANCE_PREFIX='devprefix')
        for user in ('devprefix.root', 'devprefix.other'):
            with self.subTest(user=user):
                self.production(**{**base, 'DB_RUNTIME_USER': user})
                with self.assertRaises(ConfigurationError): Settings.from_env()
        base.update(DB_RUNTIME_USER='prodprefix.root', DB_EXPECTED_INSTANCE_PREFIX='prodprefix')
        self.production(**base)
        self.assertEqual(Settings.from_env().profile, 'production')
        for expected in ('', 'wrongprefix'):
            self.production(**{**base, 'DB_EXPECTED_INSTANCE_PREFIX': expected})
            with self.assertRaises(ConfigurationError): Settings.from_env()
        self.production(**base)
        os.environ['PIKIPICK_ENV'] = 'development'
        self.assertEqual(Settings.from_env().profile, 'development')
        os.environ.pop('PIKIPICK_ENV')
        self.assertEqual(Settings.from_env().profile, 'legacy')

    def test_production_migration_and_all_seed_entry_points_fail_before_write(self):
        os.environ['PIKIPICK_ENV'] = 'production'
        engine = create_engine('sqlite://')
        for action in (apply_migrations, seed_activities, seed_learning_activities, seed_reward_catalog, seed_expression_activity):
            with self.subTest(action=action.__name__), self.assertRaises(ConfigurationError): action(engine)
        from sqlalchemy import inspect
        self.assertEqual(inspect(engine).get_table_names(), [])
        engine.dispose()

    def test_migration_cli_production_rejected_without_connection(self):
        env = self.system_env.copy(); env['PIKIPICK_ENV'] = 'production'
        for command in ('apply', 'seed-rewards'):
            result = subprocess.run([sys.executable, '-m', 'backend.migrate', command], env=env,
                                    capture_output=True, text=True, timeout=20)
            self.assertEqual(result.returncode, 2)
            self.assertIn('PRODUCTION_WRITE_BLOCKED', result.stdout)

    def test_migration_rejects_configured_production_host_even_in_legacy(self):
        self.production()
        engine = create_engine('mysql+pymysql://test:test@prod.example.invalid/db')
        with patch('backend.migrate.BACKEND_DIR', self.root), self.assertRaises(ConfigurationError):
            seed_activities(engine)
        engine.dispose()

    def test_migration_shared_gateway_only_verified_development_instance(self):
        host = 'shared.tidbcloud.com'
        (self.root / '.env').write_text(f'DB_HOST={host}\nDB_USER=devprefix.root\n', encoding='utf-8')
        self.production(DB_HOST=host, DB_EXPECTED_HOST=host, DB_RUNTIME_USER='prodprefix.root', DB_EXPECTED_INSTANCE_PREFIX='prodprefix')
        with patch('backend.migrate.BACKEND_DIR', self.root):
            for user, blocked in [('devprefix.root', False), ('devprefix.other', False),
                                  ('prodprefix.root', True), ('prodprefix.other', True),
                                  ('unknown.root', True), ('no-prefix', True)]:
                with self.subTest(user=user):
                    engine = create_engine(f'mysql+pymysql://{user}:test@{host}/db')
                    if blocked:
                        with self.assertRaises(ConfigurationError): refuse_production_mutation(engine)
                    else:
                        refuse_production_mutation(engine)
                    engine.dispose()
            self.production(DB_HOST=host, DB_EXPECTED_HOST=host, DB_RUNTIME_USER='prodprefix.root', DB_EXPECTED_INSTANCE_PREFIX='')
            engine = create_engine(f'mysql+pymysql://devprefix.root:test@{host}/db')
            with self.assertRaises(ConfigurationError): refuse_production_mutation(engine)
            engine.dispose()


if __name__ == '__main__':
    unittest.main()
