import { learningGameIds } from '../learning/types';
import { learningStorageKey } from '../learning/storage';
import type { RewardEvidence } from './draftBadgeRules';

/** Intentionally accepts only getItem. No creation, recovery overwrite, migration or player inference. */
export function readDraftEvidence(storage: Pick<Storage, 'getItem'>): { evidence: RewardEvidence; warnings: string[] } {
  const warnings = ['브라우저 공용 기록입니다. 특정 아이 또는 DB 기록과 합산하지 않습니다.',
    '누적 정답 횟수는 다양한 문제의 독립 수행이나 이해도를 증명하지 않습니다.',
    '실제 지급·해금은 보류이며 기존 도감 36종과 신규 초안 ID는 별개입니다.'];
  const evidence: RewardEvidence = { scope: 'browser-unattributed', attempts: {}, independent: {}, works: [] };
  const object = (x: unknown): Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {};
  const count = (x: unknown): x is number => Number.isSafeInteger(x) && Number(x) >= 0;
  const read = (key: string): unknown => {
    try { const raw = storage.getItem(key); return raw === null ? undefined : JSON.parse(raw); }
    catch { warnings.push(`${key}: 읽기 불가 또는 손상 — 원본 유지`); return undefined; }
  };
  const records = object(read('pikipick.records.v1'));
  if (count(records.successCount) && records.successCount > 0) evidence.attempts.RPS = records.successCount;
  warnings.push('가위바위보는 누적 성공만 보존합니다. 시도 0회나 도움 없이 수행했다고 추정하지 않습니다.');
  const learning = object(read(learningStorageKey));
  for (const gameId of learningGameIds) {
    const progress = object(learning[gameId]);
    if (progress.version !== 1 || progress.gameId !== gameId || !count(progress.attempts)) continue;
    evidence.attempts[gameId] = progress.attempts;
    const independent: Record<string, number> = {};
    for (const [level, raw] of Object.entries(object(progress.levelStats))) {
      const stats = object(raw);
      if (count(stats.attempts) && count(stats.correct) && count(stats.independentCorrect)
        && stats.independentCorrect <= stats.correct && stats.correct <= stats.attempts) independent[level] = stats.independentCorrect;
      else warnings.push(`${gameId}/${level}: 불일치 통계 제외`);
    }
    evidence.independent[gameId] = independent;
  }
  const works = read('pikipick.imagination-expression.works.v1');
  if (Array.isArray(works)) {
    evidence.works = works.flatMap(raw => {
      const work = object(raw);
      return typeof work.id === 'string' && work.id && ['ROCK', 'SCISSORS', 'PAPER'].includes(String(work.gesture))
        && typeof work.createdAt === 'number' && Number.isFinite(work.createdAt) && Array.isArray(work.decorations)
        ? [{ id: work.id, gesture: String(work.gesture) }] : [];
    });
    evidence.attempts.EXPRESSION = new Set(evidence.works.map(work => work.id)).size;
  }
  warnings.push('표현 놀이는 손동작 꾸미기만 구현돼 있고 최근 작품 24개만 보관합니다. 삭제·잘림 이전 기록은 추정하지 않습니다.');
  return { evidence, warnings };
}
