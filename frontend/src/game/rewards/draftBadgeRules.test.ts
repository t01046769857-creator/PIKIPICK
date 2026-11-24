import { describe, expect, it } from 'vitest';
import { draftBadgeRules, evaluateDraftBadges, previewThemeUnlocks, simulateBadgePacing, type RewardEvidence } from './draftBadgeRules';
import { readDraftEvidence } from './readDraftEvidence';

const empty = (scope = 'test-child'): RewardEvidence => ({ scope, attempts: {}, independent: {}, works: [] });
describe('review-only six-game badge rules', () => {
  it('has 30 distinct candidates, not 36 automatically obtainable catalogue images', () => {
    expect(draftBadgeRules).toHaveLength(30);
    expect(new Set(draftBadgeRules.map(r => r.id)).size).toBe(30);
    expect(draftBadgeRules.filter(r => r.gameId === 'COUNTING')).toHaveLength(5);
  });
  it('recognizes first experience without rewarding wrong answers as independent success', () => {
    const e = empty(); e.attempts.COUNTING = 20; e.independent.COUNTING = { '1': 0 };
    expect(evaluateDraftBadges(e).filter(r => r.status === 'eligible').map(r => r.kind)).toEqual(['experience']);
  });
  it('uses configurable independent count and never treats missing help data as no help', () => {
    const e = empty(); e.attempts.RPS = 30; e.independent.COUNTING = { '1': 2 };
    expect(evaluateDraftBadges(e).find(r => r.gameId === 'RPS' && r.kind === 'independent')?.status).toBe('insufficient-data');
    expect(evaluateDraftBadges(e).find(r => r.gameId === 'COUNTING' && r.levelId === '1')?.status).toBe('not-yet');
    expect(evaluateDraftBadges(e, { independentAttempts: 2 }).find(r => r.gameId === 'COUNTING' && r.levelId === '1')?.status).toBe('eligible');
    expect(() => evaluateDraftBadges(e, { independentAttempts: 0 })).toThrow();
  });
  it('counts one creation per gesture, rejecting ambiguous duplicate artwork IDs', () => {
    const e = empty(); e.works = [{ id: 'a', gesture: 'ROCK' }, { id: 'a', gesture: 'PAPER' }, { id: 'b', gesture: 'SCISSORS' }, { id: 'b', gesture: 'SCISSORS' }];
    expect(evaluateDraftBadges(e).filter(r => r.status === 'eligible').map(r => r.levelId)).toEqual(['SCISSORS']);
  });
  it('does not issue repeatedly after reload, and keeps profiles separate in simulations', () => {
    const e = empty(); e.attempts.NUMBER = 1;
    const result = simulateBadgePacing([e, structuredClone(e), { ...e, scope: 'another-child' }, e]);
    expect(result.map(r => r.newIds.length)).toEqual([1, 0, 1, 0]);
    expect(result.map(r => r.total)).toEqual([1, 1, 1, 1]);
  });
  it('defaults to no confirmed unlocks and detects unreachable draft counts', () => {
    const ids = draftBadgeRules.map(r => r.id);
    expect(previewThemeUnlocks(ids).map(r => r.status)).toEqual(['start', 'unconfirmed', 'unconfirmed', 'unconfirmed', 'unconfirmed']);
    expect(previewThemeUnlocks(ids, [0, 4, 10, 18, 31])[4].status).toBe('unreachable');
    expect(previewThemeUnlocks(ids, [0, 6, 12, 20, 30], 27)[4].status).toBe('unreachable');
    expect(previewThemeUnlocks(ids, [0, 4, null, 18, 26])[4].status).toBe('would-lock');
    expect(() => previewThemeUnlocks(ids, [0, 10, 5, 20, 26])).toThrow();
    expect(previewThemeUnlocks([ids[0], ids[0], 'FIRST_SUCCESS'], [0, 2, 4, 6, 8])[1].status).toBe('would-lock');
  });
  it('caps all rules at 30 even with large repeated counts', () => {
    const e = empty();
    for (const r of draftBadgeRules) {
      e.attempts[r.gameId] = 1000;
      if (r.kind === 'independent') (e.independent[r.gameId] ??= {})[r.levelId!] = 1000;
    }
    e.works = ['ROCK', 'SCISSORS', 'PAPER'].map(gesture => ({ id: gesture, gesture }));
    expect(simulateBadgePacing([e, e]).map(r => r.newIds.length)).toEqual([30, 0]);
  });
});

describe('read-only legacy evidence adapter', () => {
  it('leaves corrupt storage intact and does not infer player identity', () => {
    const values = new Map([['pikipick.records.v1', '{broken']]);
    const before = [...values];
    const r = readDraftEvidence({ getItem: key => values.get(key) ?? null });
    expect(r.warnings.some(w => w.includes('손상'))).toBe(true);
    expect(r.evidence.scope).toBe('browser-unattributed');
    expect(evaluateDraftBadges(r.evidence).filter(r => r.status === 'eligible')).toHaveLength(0);
    expect([...values]).toEqual(before);
  });
  it('handles disabled storage without writes or uncaught errors', () => {
    expect(() => readDraftEvidence({ getItem: () => { throw new Error('disabled'); } })).not.toThrow();
  });
  it('accepts existing counts, ignores invalid independent stats and does not join DB records', () => {
    const values: Record<string, string> = {
      'pikipick.records.v1': JSON.stringify({ successCount: 5, partyCount: 1 }),
      'pikipick.learning-progress.v1': JSON.stringify({ COUNTING: { version: 1, gameId: 'COUNTING', attempts: 4, levelStats: {
        '1': { attempts: 4, correct: 3, independentCorrect: 3 }, '2': { attempts: 1, correct: 1, independentCorrect: 99 },
      } } }),
      'pikipick.imagination-expression.works.v1': JSON.stringify([{ id: 'work', gesture: 'ROCK', decorations: [], createdAt: 100 }]),
    };
    const before = JSON.stringify(values);
    const result = readDraftEvidence({ getItem: key => values[key] ?? null });
    expect(result.evidence.independent.COUNTING).toEqual({ '1': 3 });
    expect(result.evidence.independent.RPS).toBeUndefined();
    expect(evaluateDraftBadges(result.evidence).filter(r => r.status === 'eligible')).toHaveLength(5);
    expect(JSON.stringify(values)).toBe(before);
  });
});
