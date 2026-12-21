import { describe, expect, it } from 'vitest';
import { applyPlanAction, type DailyPlayItem, type DailyPlayPlan } from './dailyPlay';

const item = (id: string, origin: DailyPlayItem['origin']): DailyPlayItem => ({
  id, origin, activity: 'rock-paper-scissors', version: '1.0.0', level: 1,
  completion: { kind: 'review_rounds', rounds: 2 }, status: 'pending', completedRounds: 0, sessionId: null,
});
const plan = (): DailyPlayPlan => ({ id: 'p', childId: 'child', items: [item('first', 'teacher_planned')],
  allowedActivities: ['rock-paper-scissors'], maxChildAdded: 1, appliedEvents: [] });

describe('daily plan review domain', () => {
  it('keeps teacher and child selections distinct and enforces a configurable limit', () => {
    const added = applyPlanAction(plan(), { type: 'add', eventId: 'a', item: item('child', 'child_added') });
    expect(added.items.map(x => x.origin)).toEqual(['teacher_planned', 'child_added']);
    expect(applyPlanAction(added, { type: 'add', eventId: 'b', item: item('another', 'child_added') })).toBe(added);
    expect(applyPlanAction(added, { type: 'remove', eventId: 'c', itemId: 'first' })).toBe(added);
    expect(applyPlanAction(added, { type: 'remove', eventId: 'd', itemId: 'child' }).items[1]?.status).toBe('cancelled');
  });
  it('completes by recorded rounds, preserves order, and ignores repeated events', () => {
    const p = applyPlanAction(plan(), { type: 'add', eventId: 'a', item: item('second', 'child_added') });
    expect(applyPlanAction(p, { type: 'start', eventId: 'b', itemId: 'second', sessionId: 's' })).toBe(p);
    const started = applyPlanAction(p, { type: 'start', eventId: 'c', itemId: 'first', sessionId: 's' });
    const first = applyPlanAction(started, { type: 'round', eventId: 'r1', itemId: 'first', sessionId: 's' });
    expect(applyPlanAction(first, { type: 'round', eventId: 'r1', itemId: 'first', sessionId: 's' })).toBe(first);
    expect(applyPlanAction(first, { type: 'round', eventId: 'r2', itemId: 'first', sessionId: 'wrong' })).toBe(first);
    const done = applyPlanAction(first, { type: 'round', eventId: 'r2', itemId: 'first', sessionId: 's' });
    expect(done.items[0]?.status).toBe('completed');
    expect(done.items[1]?.status).toBe('pending');
  });
  it('allows pause and a new session while retaining completed rounds', () => {
    const started = applyPlanAction(plan(), { type: 'start', eventId: 'a', itemId: 'first', sessionId: 's1' });
    const first = applyPlanAction(started, { type: 'round', eventId: 'b', itemId: 'first', sessionId: 's1' });
    const paused = applyPlanAction(first, { type: 'pause', eventId: 'c', itemId: 'first' });
    const resumed = applyPlanAction(paused, { type: 'start', eventId: 'd', itemId: 'first', sessionId: 's2' });
    expect(resumed.items[0]).toMatchObject({ status: 'in_progress', completedRounds: 1, sessionId: 's2' });
  });
});
