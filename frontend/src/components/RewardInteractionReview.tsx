import { badgeArtworkCatalog } from '../game/rewards/badgeImageCatalog';
import type { RewardSnapshot } from '../game/learning/learningApiRecorder';
import './RewardInteractionReview.css';

const themeRules = [4, 8, 11, 21, 34] as const;
const themeNames = ['새싹 언덕', '마법 샘', '무지개 다리', '구름 정원', '별빛 궁전'] as const;

function emitScenario(indices: number[], earnedCount: number, awardIndices: number[] = []) {
  const now = Date.now();
  const badges = indices.map((index, order) => {
    const artwork = badgeArtworkCatalog[index];
    return { slug: artwork.ruleSlug, title: artwork.name, earned_at: new Date(now + order).toISOString() };
  });
  const snapshot: RewardSnapshot = {
    schema_ready: true,
    earned_badge_count: earnedCount,
    badges,
    themes: themeRules.map((required, index) => ({
      theme_slug: ['sprout-hill', 'magic-spring', 'rainbow-bridge', 'cloud-garden', 'starlight-palace'][index],
      theme_name: themeNames[index],
      theme_order: index + 1,
      required_badges: required,
      is_active: true,
      unlocked: earnedCount >= required,
      ...(earnedCount >= required ? { unlocked_at: new Date(now).toISOString() } : {}),
    })),
  };
  window.dispatchEvent(new CustomEvent('pikipick:rewards-updated', { detail: snapshot }));
  if (awardIndices.length) window.dispatchEvent(new CustomEvent('pikipick:badge-earned', {
    detail: { slugs: awardIndices.map(index => badgeArtworkCatalog[index].ruleSlug), snapshot },
  }));
}

/** Synthetic visual scenarios are only mounted behind DEV + rewardDebug=1. */
export function RewardInteractionReview() {
  return <aside className="reward-interaction-review" aria-label="합성 보상 연출 검수">
    <strong>검수용 합성 보상</strong>
    <small>서버 지급·DB 기록에는 영향을 주지 않습니다.</small>
    <div>
      <button type="button" onClick={() => window.location.reload()}>검수 장면 초기화</button>
      <button type="button" onClick={() => emitScenario([0], 1, [0])}>첫 배지 1개</button>
      <button type="button" onClick={() => emitScenario([0, 1], 2, [0, 1])}>배지 2개 연속</button>
      <button type="button" onClick={() => emitScenario([0, 1, 2], 3)}>해금 직전 3/4</button>
      <button type="button" onClick={() => emitScenario([0, 1, 2, 3], 4, [3])}>새싹 언덕 해금 4/4</button>
      <button type="button" onClick={() => emitScenario([0, 1, 2, 3, 4, 5, 6, 7], 8)}>마법 샘 해금 8/8</button>
      <button type="button" onClick={() => {
        const count = 1 + Math.floor(Math.random() * 6);
        const indices = [...badgeArtworkCatalog.keys()].sort(() => Math.random() - 0.5).slice(0, count);
        emitScenario(indices, count, indices);
      }}>무작위 1~6개</button>
    </div>
  </aside>;
}
