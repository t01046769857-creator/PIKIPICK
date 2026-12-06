import { useEffect, useRef, useState } from 'react';
import { badgeArtworkByRuleSlug, type BadgeArtwork } from '../game/rewards/badgeImageCatalog';
import './GameBadgeNotice.css';

/** Displays only newly awarded server-confirmed badge events. */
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
      timer.current = badge ? window.setTimeout(next, 2600) : undefined;
    };
    const onEarned = (event: Event) => {
      const detail = (event as CustomEvent<{ slugs?: unknown; snapshot?: { badges?: Array<{ slug: string; earned_at?: string | null }> } }>).detail;
      if (!Array.isArray(detail?.slugs) || !Array.isArray(detail.snapshot?.badges)) return;
      for (const slug of detail.slugs) {
        if (typeof slug !== 'string' || seen.current.has(slug) || !detail.snapshot.badges.some(b => b.slug === slug && b.earned_at)) continue;
        const artwork = badgeArtworkByRuleSlug.get(slug);
        if (artwork) { seen.current.add(slug); queue.current.push(artwork); }
      }
      if (timer.current === undefined && queue.current.length) next();
    };
    window.addEventListener('pikipick:badge-earned', onEarned);
    return () => { mounted = false; window.removeEventListener('pikipick:badge-earned', onEarned); window.clearTimeout(timer.current); timer.current = undefined; };
  }, []);
  return current ? <aside className="game-badge-notice" role="status" aria-live="polite"><span className="game-badge-notice__glow"><img src={current.imageUrl} alt="" /></span><span><strong>새 배지!</strong><small>{current.name}</small></span></aside> : null;
}
