import { describe, expect, it } from 'vitest';
import { completeTutorial, guidanceLevel, kstParticipationDate, readGuestGuidanceHistory,
  recordGuestGuidanceEvent, recordParticipation, writeGuestGuidanceHistory, type GuidanceHistory } from './adaptiveGuidance';

describe('guidance by real participation dates and feature version', () => {
  it('counts each valid date once and never skips a new feature', () => {
    let history: GuidanceHistory = { participationDates: [], completedTutorials: [] };
    history = completeTutorial(history, 'rps', '1');
    const expected = ['full', 'full', 'partial', 'partial', 'independent', 'independent', 'on_demand'] as const;
    for (let i = 0; i < 7; i += 1) {
      const date = `2026-01-0${i + 1}`;
      history = recordParticipation(history, date);
      history = recordParticipation(history, date);
      expect(guidanceLevel(history, 'rps', '1')).toBe(expected[i]);
    }
    expect(history.participationDates).toHaveLength(7);
    expect(guidanceLevel(history, 'rps', '2')).toBe('full');
    expect(guidanceLevel(history, 'count', '1')).toBe('full');
    expect(recordParticipation(history, '2026-02-30')).toBe(history);
  });

  it('keeps guest tutorial progress scoped to the server guest id and KST confirmed play dates', () => {
    const player = '20000000-0000-4000-8000-000000000101';
    const otherPlayer = '20000000-0000-4000-8000-000000000102';
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
    };
    const event = { id: '30000000-0000-4000-8000-000000000101', feature: 'rock-paper-scissors',
      version: '1.0.0', kind: 'tutorial_completed' as const, occurredAt: '2026-12-18T02:00:00.000Z' };
    const completed = recordGuestGuidanceEvent(readGuestGuidanceHistory(player, storage), event);
    expect(writeGuestGuidanceHistory(player, completed, storage)).toBe(true);
    expect(readGuestGuidanceHistory(player, storage).completedTutorials).toEqual([
      { feature: 'rock-paper-scissors', version: '1.0.0' },
    ]);
    expect(readGuestGuidanceHistory(otherPlayer, storage).completedTutorials).toEqual([]);
    expect(kstParticipationDate('2026-12-17T15:30:00.000Z')).toBe('2026-12-18');
    expect(kstParticipationDate('invalid')).toBeNull();
  });
});
