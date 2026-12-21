import { useEffect, useRef, useState } from 'react';
import { badgeArtworkByRuleSlug, type BadgeArtwork } from '../game/rewards/badgeImageCatalog';
import { audioManager } from '../game/audioManager';
import { takePendingAwardedBadges } from '../game/rewards/rewardEventBuffer';
import { PikiCharacter } from './PikiCharacter';
import './GameBadgeNotice.css';

/** Displays only newly awarded, server-confirmed badges without blocking play input. */
export function GameBadgeNotice() {
  const [current, setCurrent] = useState<BadgeArtwork | null>(null);
  const queue = useRef<BadgeArtwork[]>([]);
  const seen = useRef(new Set<string>());
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    let mounted = true;
    const next = () => {
      if (!mounted) return;
      const badge = queue.current.shift();
      setCurrent(badge ?? null);
      if (badge) {
        audioManager.stopAsset('badgeEarned');
        void audioManager.play('badgeEarned');
      }
      timer.current = badge ? window.setTimeout(next, 2600) : undefined;
    };
    const onEarned = (event: Event) => {
      const detail = (event as CustomEvent<{ slugs?: unknown; snapshot?: { badges?: Array<{ slug: string; earned_at?: string | null }> } }>).detail;
      if (!Array.isArray(detail?.slugs)) return;
      const pending = takePendingAwardedBadges();
      for (const slug of detail.slugs) {
        if (typeof slug !== 'string' || seen.current.has(slug)) continue;
        if (!pending.includes(slug) && !(Array.isArray(detail.snapshot?.badges)
          && detail.snapshot.badges.some(b => b.slug === slug && b.earned_at))) continue;
        const artwork = badgeArtworkByRuleSlug.get(slug);
        if (artwork) { seen.current.add(slug); queue.current.push(artwork); }
      }
      if (timer.current === undefined && queue.current.length) next();
    };
    window.addEventListener('pikipick:badge-earned', onEarned);
    return () => {
      mounted = false;
      window.removeEventListener('pikipick:badge-earned', onEarned);
      window.clearTimeout(timer.current);
      timer.current = undefined;
      audioManager.stopAsset('badgeEarned');
    };
  }, []);

  return current ? <aside className="game-badge-notice" role="status" aria-live="polite">
    <span className="game-badge-notice__sparkles" aria-hidden="true">✦　✧　✦</span>
    <PikiCharacter expression="successHappy" size="small" className="game-badge-notice__piki" />
    <span className="game-badge-notice__glow"><img src={current.imageUrl} alt="" /></span>
    <span className="game-badge-notice__copy"><strong>배지를 찾았어요!</strong><small>{current.name}</small></span>
    <span className="game-badge-notice__sparkles game-badge-notice__sparkles--bottom" aria-hidden="true">✧　✦　✧</span>
  </aside> : null;
}
