import unittest
from datetime import date, datetime
from uuid import uuid4
from unittest.mock import MagicMock, patch
import sys

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, select

from backend.isolated_test_server import build_app
from backend.migrate import (CORE_CHECKS_REVISION, PHASE01_REVISION, SchemaConflict, apply_migrations,
                             assert_compatible, assert_revision_matches_tables, core_check_definitions,
                             journal, preflight_named_checks, verify_phase01_tidb_constraints,
                             _check_expression_variants, _core_check_ddl_expression,
                             _normalize_check_expression)
from backend.models import Activity, ActivityVersion, TeacherAccount, PlaySessionContext, EnrolledChild
from backend.phase01_models import TABLES, attempts, item_sessions, items, plans, revisions
from backend.phase01_repository import Phase01Conflict, complete_round, create_round, link_attempt, link_session, round_evidence
from backend.settings import ConfigurationError


class Phase01MigrationTests(unittest.TestCase):
    def test_0007_manifest_is_exactly_the_seven_declared_core_checks(self):
        definitions = core_check_definitions()
        self.assertEqual([name for _, name, _ in definitions], [
            'ck_player_age_band', 'ck_session_status', 'ck_event_sequence', 'ck_event_round',
            'ck_event_duration', 'ck_teacher_account_role', 'ck_manager_home_grant_status'])
        self.assertEqual(len({name for _, name, _ in definitions}), 7)
        self.assertEqual(CORE_CHECKS_REVISION, '0007_core_check_constraints')

    def test_0007_tidb_nullable_checks_use_equivalent_case_only_for_ddl(self):
        definitions = {name: (table, expression)
                       for table, name, expression in core_check_definitions()}
        cases = {
            'ck_player_age_band': (
                'players', 'age_band IS NULL OR age_band IN (5, 6, 7)',
                'CASE WHEN age_band IS NULL THEN 1 WHEN age_band IN (5, 6, 7) THEN 1 ELSE 0 END = 1'),
            'ck_event_round': (
                'play_events', 'round_index IS NULL OR round_index > 0',
                'CASE WHEN round_index IS NULL THEN 1 WHEN round_index > 0 THEN 1 ELSE 0 END = 1'),
            'ck_event_duration': (
                'play_events', 'duration_ms IS NULL OR duration_ms >= 0',
                'CASE WHEN duration_ms IS NULL THEN 1 WHEN duration_ms >= 0 THEN 1 ELSE 0 END = 1'),
        }
        for name, (table, source, tidb_case) in cases.items():
            self.assertEqual(definitions[name], (table, source))
            self.assertEqual(_core_check_ddl_expression('mysql', table, name, source), tidb_case)
            variants = _check_expression_variants('mysql', table, name, source)
            self.assertIn(''.join(source.lower().split()), variants)
            self.assertIn(''.join(tidb_case.lower().split()), variants)
            self.assertEqual(_core_check_ddl_expression('sqlite', table, name, source), source)
            self.assertEqual(_check_expression_variants('sqlite', table, name, source),
                             frozenset({''.join(source.lower().split())}))

    def test_tidb_check_metadata_normalization_ignores_inferred_literal_charset(self):
        model_expression = "status IN ('active', 'completed')"
        tidb_metadata_expression = "(`status` in (_utf8mb4'active',_utf8mb4'completed'))"
        self.assertEqual(_normalize_check_expression(model_expression),
                         _normalize_check_expression(tidb_metadata_expression))

    def test_0007_preflight_is_repeatable_and_detects_existing_data_violations(self):
        engine = create_engine('sqlite://')
        with engine.begin() as db:
            db.exec_driver_sql('CREATE TABLE players (id TEXT PRIMARY KEY, age_band INTEGER)')
            db.exec_driver_sql("INSERT INTO players VALUES ('valid', 5)")
        definition = ('players', 'ck_player_age_band', 'age_band IS NULL OR age_band IN (5, 6, 7)')
        self.assertEqual(preflight_named_checks(engine, (definition,)), (definition,))
        self.assertEqual(preflight_named_checks(engine, (definition,)), (definition,))
        with engine.begin() as db:
            db.exec_driver_sql("INSERT INTO players VALUES ('invalid', 9)")
        with self.assertRaisesRegex(SchemaConflict, 'Existing rows violate ck_player_age_band'):
            preflight_named_checks(engine, (definition,))
        engine.dispose()

    def test_0007_preflight_requires_exact_existing_name_and_expression(self):
        engine = create_engine('sqlite://')
        definition = ('players', 'ck_player_age_band', 'age_band IS NULL OR age_band IN (5, 6, 7)')
        with engine.begin() as db:
            db.exec_driver_sql('CREATE TABLE players (id TEXT PRIMARY KEY, age_band INTEGER, '
                               'CONSTRAINT ck_player_age_band CHECK (age_band IS NULL OR age_band IN (5, 6, 7)))')
            db.exec_driver_sql("INSERT INTO players VALUES ('valid', NULL)")
        self.assertEqual(preflight_named_checks(engine, (definition,)), ())
        engine.dispose()

        engine = create_engine('sqlite://')
        with engine.begin() as db:
            db.exec_driver_sql('CREATE TABLE players (id TEXT PRIMARY KEY, age_band INTEGER, '
                               'CONSTRAINT ck_player_age_band CHECK (age_band IN (5, 6, 7)))')
        with self.assertRaisesRegex(SchemaConflict, 'different or unverifiable expression'):
            preflight_named_checks(engine, (definition,))
        engine.dispose()

    def test_schema_only_cli_skips_all_seeds(self):
        from backend import migrate
        database = MagicMock()
        with patch.object(sys, 'argv', ['migrate', 'apply', '--schema-only', '--include-legacy-institution', '--include-phase01']), \
             patch.dict('os.environ', {'PIKIPICK_ENV': '', 'DB_TARGET_ENV': ''}), \
             patch.object(migrate, 'Database', return_value=database), \
             patch.object(migrate, 'inventory', return_value={}), \
             patch.object(migrate, 'apply_migrations', return_value='ok') as apply, \
             patch.object(migrate, 'seed_activities') as seed_core, \
             patch.object(migrate, 'seed_learning_activities') as seed_learning, \
             patch.object(migrate, 'seed_reward_catalog') as seed_rewards:
            self.assertEqual(migrate.main(), 0)
            self.assertTrue(apply.call_args.kwargs['include_legacy_institution'])
            self.assertTrue(apply.call_args.kwargs['include_phase01'])
            seed_core.assert_not_called()
            seed_learning.assert_not_called()
            seed_rewards.assert_not_called()

    def test_migration_cli_selects_audit_credentials_for_read_only_commands(self):
        from backend import migrate
        database = MagicMock()
        with patch.object(sys, 'argv', ['migrate', 'inspect']), \
             patch.object(migrate, 'Database', return_value=database) as create_database, \
             patch.object(migrate, 'inventory', return_value={}):
            self.assertEqual(migrate.main(), 0)
        create_database.assert_called_once_with(credential_role='audit')

    def test_migration_cli_selects_migration_credentials_for_check_ddl(self):
        from backend import migrate
        database = MagicMock()
        with patch.object(sys, 'argv', ['migrate', 'check-constraints', '--apply-checks']), \
             patch.object(migrate, 'Database', return_value=database) as create_database, \
             patch.object(migrate, 'inventory', return_value={}), \
             patch.object(migrate, 'apply_core_check_migration', return_value={'revision': CORE_CHECKS_REVISION}):
            self.assertEqual(migrate.main(), 0)
        create_database.assert_called_once_with(credential_role='migration')

    def test_0007_file_profile_reads_target_identity_from_selected_config_file(self):
        from backend import migrate
        engine = create_engine('mysql+pymysql://devprefix.user@dev.example.invalid:4000/pikipick')
        engine._pikipick_profile = 'development'
        expected = {
            'DB_TARGET_ENV': 'development',
            'DB_EXPECTED_HOST': 'dev.example.invalid',
            'DB_EXPECTED_PORT': '4000',
            'DB_EXPECTED_NAME': 'pikipick',
            'DB_EXPECTED_INSTANCE_PREFIX': 'devprefix',
        }
        with patch.dict('os.environ', {
            'PIKIPICK_ENV': 'development',
            'PIKIPICK_CONFIG_SOURCE': 'file',
            migrate.CORE_CHECKS_APPROVAL: '1',
        }, clear=True), patch.object(migrate, 'dotenv_values', return_value=expected) as read_config:
            migrate._require_core_check_migration_approval(engine)
        self.assertEqual(read_config.call_args.args[0], migrate.BACKEND_DIR / '.env')
        engine.dispose()

    def test_0007_file_profile_refuses_mismatched_development_instance_identity(self):
        from backend import migrate
        engine = create_engine('mysql+pymysql://devprefix.user@other.example.invalid:4000/pikipick')
        engine._pikipick_profile = 'development'
        expected = {
            'DB_TARGET_ENV': 'development',
            'DB_EXPECTED_HOST': 'dev.example.invalid',
            'DB_EXPECTED_PORT': '4000',
            'DB_EXPECTED_NAME': 'pikipick',
            'DB_EXPECTED_INSTANCE_PREFIX': 'devprefix',
        }
        with patch.dict('os.environ', {
            'PIKIPICK_ENV': 'development',
            'PIKIPICK_CONFIG_SOURCE': 'file',
            migrate.CORE_CHECKS_APPROVAL: '1',
        }, clear=True), patch.object(migrate, 'dotenv_values', return_value=expected):
            with self.assertRaisesRegex(ConfigurationError, 'target does not match'):
                migrate._require_core_check_migration_approval(engine)
        engine.dispose()

    def test_phase01_refuses_a_table_whose_checks_cannot_be_verified(self):
        app = build_app(review_scenario=True)
        engine = app.state.database.require_engine()
        with patch.dict('os.environ', {'PIKIPICK_ENV': '', 'DB_TARGET_ENV': ''}):
            apply_migrations(engine, include_phase01=True)
        inspector = inspect(engine)
        original = inspector.get_check_constraints
        with patch.object(inspector, 'get_check_constraints',
                          side_effect=lambda name: [] if name == 'phase01_plans' else original(name)):
            with patch('backend.migrate.inspect', return_value=inspector):
                with self.assertRaises(SchemaConflict):
                    assert_compatible(engine)
        app.state.database.close()

    def test_core_schema_refuses_a_missing_declared_check_constraint(self):
        app = build_app(review_scenario=True)
        engine = app.state.database.require_engine()
        with patch.dict('os.environ', {'PIKIPICK_ENV': '', 'DB_TARGET_ENV': ''}):
            apply_migrations(engine, include_phase01=True)
        inspector = inspect(engine)
        original = inspector.get_check_constraints
        with patch.object(inspector, 'get_check_constraints',
                          side_effect=lambda name: [] if name == 'players' else original(name)):
            with patch('backend.migrate.inspect', return_value=inspector):
                with self.assertRaises(SchemaConflict):
                    assert_compatible(engine)
        app.state.database.close()

    def test_tidb_preflight_rejects_disabled_or_unknown_constraints(self):
        engine = MagicMock()
        engine.dialect.name = 'mysql'
        connection = engine.connect.return_value.__enter__.return_value
        values = {'SELECT VERSION()': '8.0-TiDB', 'SELECT @@foreign_key_checks': 1,
                  'SELECT @@tidb_enable_foreign_key': 1, 'SELECT @@tidb_enable_check_constraint': 0}
        connection.exec_driver_sql.side_effect = lambda query: MagicMock(scalar_one=lambda: values[query])
        with self.assertRaisesRegex(ConfigurationError, 'tidb_enable_check_constraint is OFF'):
            verify_phase01_tidb_constraints(engine)
        values['SELECT @@tidb_enable_check_constraint'] = 1
        verify_phase01_tidb_constraints(engine)
        values['SELECT VERSION()'] = '8.0 MySQL'
        with self.assertRaisesRegex(ConfigurationError, 'requires a TiDB server'):
            verify_phase01_tidb_constraints(engine)

    def test_phase01_requires_explicit_institution_prerequisites_and_blocks_production(self):
        engine = create_engine('sqlite://')
        with patch.dict('os.environ', {'PIKIPICK_ENV': '', 'DB_TARGET_ENV': ''}):
            apply_migrations(engine)
            with self.assertRaises(SchemaConflict):
                apply_migrations(engine, include_phase01=True)
            with self.assertRaises(SchemaConflict):
                apply_migrations(engine, include_lms=True, include_phase01=True)
            self.assertFalse(any(t.name in inspect(engine).get_table_names() for t in TABLES))
            engine._pikipick_profile = 'production'
            with self.assertRaises(ConfigurationError):
                apply_migrations(engine, include_lms=True, include_legacy_institution=True, include_phase01=True)
        engine.dispose()

    def test_partial_ddl_is_detected_and_never_repaired_automatically(self):
        app = build_app(review_scenario=True)
        engine = app.state.database.require_engine()
        with patch.dict('os.environ', {'PIKIPICK_ENV': '', 'DB_TARGET_ENV': ''}):
            TABLES[0].create(engine)
            with self.assertRaises(SchemaConflict):
                apply_migrations(engine, include_phase01=True)
        app.state.database.close()

    def test_resume_same_logical_round_without_guessing_or_duplicate_events(self):
        app = build_app(reward_scenario=True, production_profile=True, review_scenario=True)
        dbservice = app.state.database
        engine = dbservice.require_engine()
        player = '20000000-0000-4000-8000-000000000001'
        other = '20000000-0000-4000-8000-000000000002'
        with patch.dict('os.environ', {'PIKIPICK_ENV': '', 'DB_TARGET_ENV': ''}):
            apply_migrations(engine, include_phase01=True)
            apply_migrations(engine, include_phase01=True)
        existing = assert_compatible(engine)
        recorded, *_ = assert_revision_matches_tables(engine, existing)
        self.assertIn(PHASE01_REVISION, recorded)
        self.assertTrue({t.name for t in TABLES} <= set(inspect(engine).get_table_names()))
        plan_id, version_id, item_id, round_id = (str(uuid4()) for _ in range(4))
        with dbservice.session_factory.begin() as db:
            teacher = db.scalar(select(TeacherAccount))
            enrolled = db.scalar(select(EnrolledChild).where(EnrolledChild.player_id == player))
            version = db.scalar(select(ActivityVersion).join(Activity).where(Activity.slug == 'rock-paper-scissors'))
            db.execute(plans.insert().values(id=plan_id, player_id=player, teacher_id=teacher.id,
                institution_id=enrolled.institution_id, data_origin='synthetic',
                local_date=date(2026, 12, 14), current_version=1, created_at=datetime(2026, 12, 14)))
            db.execute(revisions.insert().values(id=version_id, plan_id=plan_id, version=1,
                max_child_added=0, created_at=datetime(2026, 12, 14)))
            db.execute(items.insert().values(id=item_id, plan_version_id=version_id, activity_version_id=version.id,
                position=0, origin='teacher_planned', configuration={'review_rounds': 1}, status='in_progress', revision=1))
            create_round(db, item_id=item_id, player_id=player, round_id=round_id, ordinal=1, created_at=datetime(2026, 12, 14))
            self.assertFalse(round_evidence(db, player_id=player, round_id=round_id)['attempt_count'])
        with TestClient(app) as client:
            login = client.post('/api/teacher/auth/login', json={'email': 'teacher.fixture@example.invalid', 'password': 'safe-test-password'})
            headers = {'Authorization': 'Bearer ' + login.json()['access_token']}
            event_ids = []
            for success in (False, True):
                lease = client.post(f'/api/teacher/children/{player}/institution-play', json={}, headers=headers).json()
                token = uuid4().hex + uuid4().hex
                created = client.post('/api/sessions', json={'activity_slug': 'rock-paper-scissors',
                    'activity_version': '1.0.0', 'client_session_id': str(uuid4()), 'player_id': player,
                    'session_token': token, 'mode': 'WIN', 'institution_play_token': lease['institution_play_token']})
                self.assertEqual(created.status_code, 201, created.text)
                session_id = created.json()['id']
                result = client.post(f'/api/sessions/{session_id}/events', headers={'Authorization': 'Bearer ' + token}, json={
                    'client_event_id': str(uuid4()), 'sequence': 1, 'event_type': 'round_result', 'round_index': 1,
                    'success': success, 'occurred_at': '2026-12-14T00:00:00Z',
                    'details': {'mode': 'WIN', 'player': 'ROCK', 'opponent': 'SCISSORS' if success else 'ROCK'}})
                self.assertEqual(result.status_code, 201, result.text)
                event_ids.append(result.json()['id'])
                with dbservice.session_factory.begin() as db:
                    context = db.get(PlaySessionContext, session_id)
                    link_session(db, player_id=player, item_id=item_id, session_id=session_id, institution_id=context.institution_id)
                    link_session(db, player_id=player, item_id=item_id, session_id=session_id, institution_id=context.institution_id)
                    with self.assertRaises(Phase01Conflict):
                        link_session(db, player_id=other, item_id=item_id, session_id=session_id, institution_id=context.institution_id)
                    attempt_id = str(uuid4())
                    link_attempt(db, player_id=player, round_id=round_id, attempt_id=attempt_id,
                                 event_id=event_ids[-1], attempt_no=len(event_ids))
                    with self.assertRaises(Phase01Conflict):
                        link_attempt(db, player_id=player, round_id=round_id, attempt_id=str(uuid4()),
                                     event_id=event_ids[-1], attempt_no=len(event_ids) + 1)
                    link_attempt(db, player_id=player, round_id=round_id, attempt_id=attempt_id,
                                 event_id=event_ids[-1], attempt_no=len(event_ids))
            with dbservice.session_factory.begin() as db:
                value = round_evidence(db, player_id=player, round_id=round_id)
                self.assertEqual((value['attempt_count'], value['first_result'], value['last_result']), (2, False, True))
                self.assertEqual(len(db.execute(select(attempts)).all()), 2)
                with self.assertRaises(Phase01Conflict):
                    round_evidence(db, player_id=other, round_id=round_id)
                self.assertTrue(complete_round(db, player_id=player, round_id=round_id))
                self.assertFalse(complete_round(db, player_id=player, round_id=round_id))
