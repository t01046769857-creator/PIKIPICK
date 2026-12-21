import os
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine

from backend.settings import ConfigurationError, Settings


class DatabaseCredentialRoleTests(unittest.TestCase):
    def test_database_marks_provenance_from_trusted_settings(self):
        from backend.database import Database
        from backend.settings import Settings

        for origin in ('actual', 'synthetic'):
            engine = create_engine('sqlite://')
            try:
                Database(settings=Settings(data_origin=origin), engine=engine)
                self.assertEqual(engine._pikipick_data_origin, origin)
            finally:
                engine.dispose()

    def test_settings_selects_runtime_audit_and_migration_credentials_separately(self):
        environment = {
            "PIKIPICK_ENV": "local",
            "PIKIPICK_CONFIG_SOURCE": "environment",
            "DB_HOST": "127.0.0.1",
            "DB_PORT": "3307",
            "DB_NAME": "pikipick",
            "DB_ALLOW_INSECURE_LOCAL": "1",
            "DB_RUNTIME_USER": "runtime-user",
            "DB_RUNTIME_PASSWORD": "runtime-password",
            "DB_AUDIT_USER": "audit-user",
            "DB_AUDIT_PASSWORD": "audit-password",
            "DB_MIGRATION_USER": "migration-user",
            "DB_MIGRATION_PASSWORD": "migration-password",
        }
        with patch.dict(os.environ, environment, clear=True):
            runtime = Settings.from_env()
            audit = Settings.from_env(database_role="audit")
            migration = Settings.from_env(database_role="migration")

        self.assertEqual((runtime.db_user, runtime.db_password, runtime.database_role),
                         ("runtime-user", "runtime-password", "runtime"))
        self.assertEqual((audit.db_user, audit.db_password, audit.database_role),
                         ("audit-user", "audit-password", "audit"))
        self.assertEqual((migration.db_user, migration.db_password, migration.database_role),
                         ("migration-user", "migration-password", "migration"))

    def test_remote_runtime_and_non_runtime_roles_do_not_fall_back_to_legacy_credentials(self):
        common = {
            "PIKIPICK_ENV": "development",
            "PIKIPICK_CONFIG_SOURCE": "environment",
            "DB_HOST": "dev.example.invalid",
            "DB_PORT": "4000",
            "DB_NAME": "pikipick",
            "DB_USER": "legacy-privileged-user",
            "DB_PASSWORD": "legacy-password",
            "DB_SSL_CA": "missing.pem",
        }
        with patch.dict(os.environ, common, clear=True):
            with self.assertRaisesRegex(ConfigurationError, "DB_RUNTIME_USER"):
                Settings.from_env()
            with self.assertRaisesRegex(ConfigurationError, "DB_MIGRATION_USER"):
                Settings.from_env(database_role="migration")
            with self.assertRaisesRegex(ConfigurationError, "DB_AUDIT_USER"):
                Settings.from_env(database_role="audit")


if __name__ == "__main__":
    unittest.main()
