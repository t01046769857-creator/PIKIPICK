import { countingLevels } from '../learning/counting';
import { mukLevels } from '../learning/mukJjiPpa';
import { numberLevels } from '../learning/numbers';
import { patternLevels } from '../learning/patterns';
import type { LearningGameId } from '../learning/types';

/** Review-only projections. These IDs are NOT the legacy badge catalogue IDs. */
export type RewardGameId = 'RPS' | LearningGameId | 'EXPRESSION';
export const rewardGames: readonly RewardGameId[] = ['RPS', 'MUK_JJI_PPA', 'COUNTING', 'NUMBER', 'PATTERN', 'EXPRESSION'];
export const rewardGameLabels: Record<RewardGameId, string> = {
  RPS: '가위바위보', MUK_JJI_PPA: '묵찌빠', COUNTING: '수 세기 놀이', NUMBER: '숫자 놀이', PATTERN: '패턴·순서 놀이', EXPRESSION: '표현 놀이',
};
export const rewardThemes = ['새싹 언덕', '마법 샘', '무지개 다리', '구름 정원', '별빛 궁전'] as const;
export interface BadgeRule {
  id: string; gameId: RewardGameId; levelId?: string; ruleId: string;
  kind: 'experience' | 'independent' | 'creation'; title: string;
}
const levels = { MUK_JJI_PPA: mukLevels, COUNTING: countingLevels, NUMBER: numberLevels, PATTERN: patternLevels };
export const draftBadgeRules: readonly BadgeRule[] = [
  ...rewardGames.map(gameId => ({ id: `draft-v1:${gameId}:experience`, gameId, ruleId: 'first-experience', kind: 'experience' as const, title: `${rewardGameLabels[gameId]} 첫 경험` })),
  ...Object.entries(levels).flatMap(([gameId, entries]) => entries.map(level => ({
    id: `draft-v1:${gameId}:level-${level.id}`, gameId: gameId as LearningGameId, levelId: String(level.id),
    ruleId: level.ruleId, kind: 'independent' as const, title: `${rewardGameLabels[gameId as LearningGameId]} · ${level.title}`,
  }))),
  ...(['WIN', 'LOSE', 'DRAW'] as const).map(mode => ({ id: `draft-v1:RPS:${mode}`, gameId: 'RPS' as const,
    levelId: mode, ruleId: `rps-${mode.toLowerCase()}`, kind: 'independent' as const, title: `가위바위보 ${mode} 독립 수행` })),
  ...(['ROCK', 'SCISSORS', 'PAPER'] as const).map(gesture => ({ id: `draft-v1:EXPRESSION:${gesture}`, gameId: 'EXPRESSION' as const,
    levelId: gesture, ruleId: `creation-${gesture.toLowerCase()}`, kind: 'creation' as const, title: `${gesture} 작품 완성` })),
];

export interface RewardEvidence {
  /** DB player IDs and unattributed browser records must never be combined. */
  scope: string;
  attempts: Partial<Record<RewardGameId, number>>;
  independent: Partial<Record<RewardGameId, Record<string, number>>>;
  works: readonly { id: string; gesture: string }[];
}
export interface DraftPolicy { independentAttempts: number }
export const draftPolicy: DraftPolicy = { independentAttempts: 3 };
const count = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;

export function evaluateDraftBadges(evidence: RewardEvidence, policy: DraftPolicy = draftPolicy) {
  if (!evidence.scope.trim()) throw new Error('An explicit evidence scope is required');
  if (!count(policy.independentAttempts) || policy.independentAttempts < 1) throw new Error('Invalid draft threshold');
  // Duplicated artwork IDs never produce more badges; conflicting IDs are not evidence.
  const works = new Map<string, string>();
  const conflicts = new Set<string>();
  for (const work of evidence.works) {
    if (!work.id || !['ROCK', 'SCISSORS', 'PAPER'].includes(work.gesture)) continue;
    if (works.has(work.id) && works.get(work.id) !== work.gesture) conflicts.add(work.id);
    works.set(work.id, work.gesture);
  }
  const gestures = new Set([...works].filter(([id]) => !conflicts.has(id)).map(([, gesture]) => gesture));
  return draftBadgeRules.map(rule => {
    let observed: number | undefined;
    const required = rule.kind === 'independent' ? policy.independentAttempts : 1;
    if (rule.kind === 'experience') observed = evidence.attempts[rule.gameId];
    else if (rule.kind === 'independent') observed = evidence.independent[rule.gameId]?.[rule.levelId!];
    else observed = gestures.has(rule.levelId!) ? 1 : 0;
    return { ...rule, scope: evidence.scope, observed, required,
      status: !count(observed) ? 'insufficient-data' as const : observed >= required ? 'eligible' as const : 'not-yet' as const };
  });
}

export type ThemeThresholds = readonly [0, number | null, number | null, number | null, number | null];
export const unconfirmedThemeThresholds: ThemeThresholds = [0, null, null, null, null];

/** Pure preview: never changes Phaser bounds, DB, localStorage or legacy unlocks. */
export function previewThemeUnlocks(
  candidateIds: readonly string[], thresholds: ThemeThresholds = unconfirmedThemeThresholds,
  capacity = draftBadgeRules.length,
) {
  if (thresholds.length !== 5 || thresholds[0] !== 0 || !count(capacity)) throw new Error('Invalid theme policy');
  let previous = -1;
  for (const threshold of thresholds) {
    if (threshold === null) continue;
    if (!count(threshold) || threshold <= previous) throw new Error('Thresholds must increase in theme order');
    previous = threshold;
  }
  const knownIds = new Set(draftBadgeRules.map(rule => rule.id));
  const total = new Set(candidateIds.filter(id => knownIds.has(id))).size;
  let precedingReachable = true;
  return rewardThemes.map((theme, index) => {
    const required = thresholds[index];
    const reachable: boolean = precedingReachable && required !== null && required <= capacity && total >= required;
    const status = index === 0 ? 'start' : required === null ? 'unconfirmed' : required > capacity ? 'unreachable' : reachable ? 'would-unlock' : 'would-lock';
    precedingReachable = reachable;
    return { theme, required, total, status };
  });
}

/** Each snapshot is one observed step, not elapsed time. Repeated evidence is idempotent. */
export function simulateBadgePacing(snapshots: readonly RewardEvidence[], policy: DraftPolicy = draftPolicy) {
  const awardedByScope = new Map<string, Set<string>>();
  return snapshots.map((snapshot, index) => {
    const seen = awardedByScope.get(snapshot.scope) ?? new Set<string>();
    const eligible = evaluateDraftBadges(snapshot, policy).filter(rule => rule.status === 'eligible');
    const newIds = eligible.filter(rule => !seen.has(rule.id)).map(rule => rule.id);
    newIds.forEach(id => seen.add(id)); awardedByScope.set(snapshot.scope, seen);
    return { step: index + 1, scope: snapshot.scope, newIds, total: seen.size };
  });
}
