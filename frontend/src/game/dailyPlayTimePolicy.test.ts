import { describe, expect, it } from 'vitest';
import { DAILY_PLAY_TIME_POLICY, allocateDailyActivityMinutes, dailyTimePolicyItemConfiguration } from './dailyPlayTimePolicy';

describe('daily play time policy', () => {
  it('defines 900 seconds as a recommendation, never an elapsed-time stop', () => {
    expect(DAILY_PLAY_TIME_POLICY.recommendedTargetMs).toBe(900_000);
    expect(DAILY_PLAY_TIME_POLICY.recommendedTargetMs / 1000).toBe(900);
  });

  it.each([[10, [5, 5]], [11, [6, 5]], [12, [6, 6]], [15, [8, 7]]] as const)(
    'allocates a %i minute target over two activities', (target, expected) => {
      expect(allocateDailyActivityMinutes(2, target)).toEqual(expected);
    },
  );

  it('keeps the day target bounded and does not allow other activity counts', () => {
    expect(() => allocateDailyActivityMinutes(1, 12)).toThrow(RangeError);
    expect(() => allocateDailyActivityMinutes(2, 16)).toThrow(RangeError);
  });

  it('counts tutorial time in the recommended target without imposing an elapsed-time stop', () => {
    expect(dailyTimePolicyItemConfiguration(6, 12)).toMatchObject({
      include_tutorial_time: true,
      daily_time_semantics: 'recommended_target',
      estimated_duration_ms: null,
    });
  });
});
