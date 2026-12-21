export const DAILY_PLAY_TIME_POLICY = {
  version: '2.0.1',
  recommendedTargetMs: 900_000,
  baseItemCount: 2,
  targetMinMinutes: 10,
  targetMaxMinutes: 15,
  defaultTargetMinutes: 12,
  includesTutorials: true,
} as const;

/** Splits a teacher-selected daily target across the two baseline activities. */
export function allocateDailyActivityMinutes(count: number, targetMinutes: number): number[] {
  if (!Number.isInteger(count) || count !== DAILY_PLAY_TIME_POLICY.baseItemCount
    || !Number.isInteger(targetMinutes)
    || targetMinutes < DAILY_PLAY_TIME_POLICY.targetMinMinutes
    || targetMinutes > DAILY_PLAY_TIME_POLICY.targetMaxMinutes) {
    throw new RangeError('Daily play time requires two activities and a 10–15 minute target');
  }
  const base = Math.floor(targetMinutes / count);
  return Array.from({ length: count }, (_, index) => base + (index < targetMinutes % count ? 1 : 0));
}

export function dailyTimePolicyItemConfiguration(activityMinutes: number, dailyTargetMinutes: number) {
  if (!Number.isInteger(activityMinutes) || activityMinutes < 1
    || !Number.isInteger(dailyTargetMinutes)
    || dailyTargetMinutes < DAILY_PLAY_TIME_POLICY.targetMinMinutes
    || dailyTargetMinutes > DAILY_PLAY_TIME_POLICY.targetMaxMinutes) {
    throw new RangeError('Invalid activity time allocation');
  }
  return {
    time_policy_version: DAILY_PLAY_TIME_POLICY.version,
    activity_budget_minutes: activityMinutes,
    daily_target_minutes: dailyTargetMinutes,
    daily_time_semantics: 'recommended_target',
    estimated_duration_ms: null,
    include_tutorial_time: DAILY_PLAY_TIME_POLICY.includesTutorials,
  } as const;
}
