import { useEffect, useRef, useState } from 'react';
import closedMaster from '../assets/treasure/chest-attraction-v1/chest-master-closed.png';
import { badgeArtworkByRuleSlug } from '../game/rewards/badgeImageCatalog';
import { takePendingAwardedBadges } from '../game/rewards/rewardEventBuffer';
import type { ChestAttractionPixi } from './chestAttractionPixi';
import './TreasureAttraction.css';

/** Server award delivery is intentionally not inferred from local progress. */
export function TreasureAttraction() {
  const host = useRef<HTMLSpanElement>(null);
  const badgeHost = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const element = host.current;
    const badge = badgeHost.current;
    if (!element || !badge) return;
    let disposed = false;
    let scene: ChestAttractionPixi | undefined;
    const queue: string[] = [];
    const seen = new Set<string>();
    let playing = false;
    const enqueue = (values: unknown[]) => {
      for (const value of values) {
        if (typeof value !== 'string' || !badgeArtworkByRuleSlug.has(value) || seen.has(value)) continue;
        seen.add(value);
        queue.push(value);
      }
    };
    const playNext = () => {
      if (disposed || !scene || playing || queue.length === 0) return;
      const slug = queue.shift()!;
      const artwork = badgeArtworkByRuleSlug.get(slug);
      const image = badge.querySelector<HTMLImageElement>('img');
      if (!artwork || !image) { playNext(); return; }
      playing = true;
      image.src = artwork.imageUrl;
      image.alt = artwork.name;
      scene.playOpening(badge, () => {
        if (disposed) return;
        scene?.setPose('open', true);
        playing = false;
        playNext();
      }, true);
    };
    const onBadgeEarned = (event: Event) => {
      const detail = (event as CustomEvent<{ slugs?: unknown }>).detail;
      const pending = takePendingAwardedBadges();
      enqueue(pending.length ? pending : (Array.isArray(detail?.slugs) ? detail.slugs : []));
      playNext();
    };
    window.addEventListener('pikipick:badge-earned', onBadgeEarned);
    enqueue(takePendingAwardedBadges());
    void import('./chestAttractionPixi').then(({ ChestAttractionPixi }) => ChestAttractionPixi.create(element, {
      fitMode: 'closed-alpha',
      closedAlphaWidth: 127,
      closedAlphaBottomInset: 10.3,
    })).then(created => {
      if (disposed) { created.destroy(); return; }
      scene = created;
      created.setPose('closed');
      setReady(true);
      playNext();
    }).catch(() => {
      // Closed master is a static fallback if WebGL initialization fails.
    });
    return () => {
      disposed = true;
      queue.length = 0;
      window.removeEventListener('pikipick:badge-earned', onBadgeEarned);
      scene?.destroy();
    };
  }, []);
  return <span ref={host} className="treasure-attraction" aria-hidden="true">
    {!ready && <img className="treasure-attraction__fallback" src={closedMaster} alt="" />}
    <span ref={badgeHost} className="chest-attraction-lab__badge-popup is-enhanced" aria-hidden="true">
      <span className="chest-attraction-lab__badge-halo" />
      <span className="chest-attraction-lab__badge-orbit is-back"><i /><i /><i /></span>
      <img alt="" />
      <span className="chest-attraction-lab__badge-orbit is-front"><i /><i /><i /></span>
    </span>
  </span>;
}
