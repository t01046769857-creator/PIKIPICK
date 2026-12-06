import unittest
from uuid import uuid4

from sqlalchemy import create_engine, event, func, select
from sqlalchemy.pool import StaticPool

from backend.migrate import apply_migrations, seed_expression_activity, seed_learning_activities, seed_reward_catalog
from backend.models import Activity, ActivityVersion, utcnow
from backend.reward_catalog_preflight import read_frontend_catalog
from backend.reward_models import BadgeDefinition, PlayerBadge, PlayerThemeUnlock, ThemeUnlockRule


class RewardSeedTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)

        @event.listens_for(self.engine, "connect")
        def foreign_keys(connection, _record):
            connection.execute("PRAGMA foreign_keys=ON")

        apply_migrations(self.engine, include_rewards=True)

    def tearDown(self):
        self.engine.dispose()

    def test_seed_is_idempotent_artwork_mapped_and_inactive_by_default(self):
        seed_reward_catalog(self.engine)
        seed_reward_catalog(self.engine)
        with self.engine.connect() as connection:
            self.assertEqual(connection.scalar(select(func.count()).select_from(BadgeDefinition)), 70)
            self.assertEqual(connection.scalar(select(func.count()).select_from(BadgeDefinition).where(
                BadgeDefinition.is_active.is_(True))), 0)
            self.assertEqual(connection.scalar(select(func.count()).select_from(ThemeUnlockRule)), 0)
            self.assertEqual(connection.scalar(select(func.count()).select_from(PlayerBadge)), 0)
            self.assertEqual(connection.scalar(select(func.count()).select_from(PlayerThemeUnlock)), 0)

    def test_existing_conflict_rolls_back_all_new_seed_rows(self):
        last = read_frontend_catalog()[-1]
        with self.engine.begin() as connection:
            connection.execute(BadgeDefinition.__table__.insert().values(
                id=str(uuid4()), slug=last.slug, title="conflicting seed row",
                category="test", criteria={"kind": "test"}, is_active=False))
        with self.assertRaises(ValueError):
            seed_reward_catalog(self.engine)
        with self.engine.connect() as connection:
            self.assertEqual(connection.scalar(select(func.count()).select_from(BadgeDefinition)), 1)

    def test_theme_activation_requires_full_approved_policy_and_sprout_four(self):
        with self.assertRaises(ValueError):
            seed_reward_catalog(self.engine, activate=True, approve_badge_catalog=True)
        with self.assertRaises(ValueError):
            seed_reward_catalog(self.engine, activate_themes=True)
        with self.assertRaises(ValueError):
            seed_reward_catalog(
                self.engine, theme_requirements={
                    "sprout-hill": 0, "magic-spring": 1, "rainbow-bridge": 2,
                    "cloud-garden": 3, "starlight-palace": 4,
                }, approve_theme_policy=True)
        with self.engine.connect() as connection:
            self.assertEqual(connection.scalar(select(func.count()).select_from(ThemeUnlockRule)), 0)

    def test_learning_activation_promotes_existing_inactive_contracts(self):
        seed_learning_activities(self.engine)
        seed_learning_activities(self.engine, activate=True)
        with self.engine.connect() as connection:
            rows = connection.execute(select(Activity.is_active, ActivityVersion.is_active)
                                      .join(ActivityVersion, ActivityVersion.activity_id == Activity.id)
                                      .where(Activity.slug.in_(("muk-jji-ppa", "finger-count", "number-play", "pattern-order")))
            ).all()
            self.assertEqual(len(rows), 4)
            self.assertTrue(all(activity_active and version_active for activity_active, version_active in rows))

    def test_combined_catalog_and_activity_seed_roll_back_together(self):
        activity_id = str(uuid4())
        with self.engine.begin() as connection:
            connection.execute(Activity.__table__.insert().values(
                id=activity_id, slug="imagination-expression", title="test", description="test contract",
                is_active=False, created_at=utcnow()))
            connection.execute(ActivityVersion.__table__.insert().values(
                id=str(uuid4()), activity_id=activity_id, version="1.0.0", is_active=False,
                created_at=utcnow(), config={"conflicting": True}))
        with self.assertRaises(ValueError):
            with self.engine.begin() as connection:
                seed_reward_catalog(self.engine, connection=connection)
                seed_expression_activity(self.engine, connection=connection)
        with self.engine.connect() as connection:
            self.assertEqual(connection.scalar(select(func.count()).select_from(BadgeDefinition)), 0)


if __name__ == "__main__":
    unittest.main()
