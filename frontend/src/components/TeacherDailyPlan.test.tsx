import { describe, expect, it } from 'vitest';
import { automaticAdjustmentDisabled, canEditPersistedPlan, DEFAULT_PLAN_ADJUSTMENT_MODE } from './TeacherDailyPlan';

describe('TeacherDailyPlan adjustment mode safety', () => {
  it('defaults to teacher-set portions and reserves automatic adjustment for review contexts', () => {
    expect(DEFAULT_PLAN_ADJUSTMENT_MODE).toBe('manual');
    expect(automaticAdjustmentDisabled(false)).toBe(true);
  });

  it('allows automatic adjustment only when the isolated review context opts in', () => {
    expect(automaticAdjustmentDisabled(true)).toBe(false);
  });

  it('allows editing only while every persisted teacher plan item is still pending', () => {
    const plan = {
      id: 'plan-1', player_id: 'child-1', institution_id: 'org-1', local_date: '2026-12-17',
      version: 1, data_origin: 'synthetic' as const, max_child_added: 1,
      allowed_activity_version_ids: ['activity-v1'],
      items: [{ id: 'item-1', activity_version_id: 'activity-v1', configuration: {}, position: 0,
        origin: 'teacher_planned' as const, status: 'pending' as const, revision: 1 }],
    };
    expect(canEditPersistedPlan(null)).toBe(true);
    expect(canEditPersistedPlan(plan)).toBe(true);
    expect(canEditPersistedPlan({ ...plan, items: [{ ...plan.items[0], status: 'in_progress' }] })).toBe(false);
    expect(canEditPersistedPlan({ ...plan, items: [{ ...plan.items[0], origin: 'child_added' }] })).toBe(false);
  });
});
