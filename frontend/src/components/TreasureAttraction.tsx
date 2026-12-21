import { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import closedMaster from '../assets/treasure/chest-attraction-v1/chest-master-closed.png';
import chestBody from '../assets/treasure/chest-attraction-v1/chest-body.png';
import chestInterior from '../assets/treasure/chest-attraction-v1/chest-interior.png';
import chestLidOpen from '../assets/treasure/chest-attraction-v1/chest-lid-open.png';
import chestOpeningVfx from '../assets/treasure/chest-attraction-v1/chest-opening-vfx.png';
import { badgeArtworkByRuleSlug } from '../game/rewards/badgeImageCatalog';
import { markBadgeAnimation, takePendingAwardedBadges } from '../game/rewards/rewardEventBuffer';
import { guideComplete } from './FirstRewardTutorial';
import { audioManager } from '../game/audioManager';
import type { ChestAttractionPixi } from './chestAttractionPixi';
import './TreasureAttraction.css';

function transferBadgeToBook(badge: HTMLElement, imageUrl: string): Promise<boolean> {
  const slotImage = [...document.querySelectorAll<HTMLImageElement>('.lxp-secret__badge-book-art img')]
    .find(image => new URL(image.src, window.location.href).href === new URL(imageUrl, window.location.href).href);
  const target = slotImage ?? document.querySelector<HTMLElement>('.lxp-secret__badge-book-art');
  if (!target) return Promise.resolve(false);

  const from = badge.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  if (!from.width || !to.width) return Promise.resolve(false);
  const previousOpacity = slotImage?.style.opacity;
  if (slotImage) slotImage.style.opacity = '0';
  // The idle bob and the flight must not write the same transform.
  gsap.killTweensOf(badge);
  Object.assign(badge.style, {
    position: 'fixed', left: '0', top: '0', right: 'auto', bottom: 'auto',
    width: `${from.width}px`, height: `${from.height}px`, zIndex: '250', margin: '0',
    transform: 'none', visibility: 'visible', pointerEvents: 'none',
  });
  // A transformed ancestor can be the fixed containing block. Both measured
  // endpoints are viewport coordinates, so subtract its actual origin.
  const origin = badge.getBoundingClientRect();
  badge.style.left = `${from.left - origin.left}px`;
  badge.style.top = `${from.top - origin.top}px`;
  const finalScale = slotImage ? Math.min(to.width / from.width, to.height / from.height) : 0.48;
  const progress = { value: 0 };
  const startX = from.left + from.width / 2;
  const startY = from.top + from.height / 2;
  const endX = to.left + to.width / 2;
  const endY = to.top + to.height / 2;
  const controlX = (startX + endX) / 2;
  const controlY = Math.max(16, Math.min(startY, endY) - Math.min(130, window.innerHeight * 0.16));
  return new Promise(resolve => {
    gsap.to(progress, { value: 1, duration: 1.35, ease: 'sine.inOut', onUpdate: () => {
      const inverse = 1 - progress.value;
      const x = inverse * inverse * startX + 2 * inverse * progress.value * controlX + progress.value * progress.value * endX;
      const y = inverse * inverse * startY + 2 * inverse * progress.value * controlY + progress.value * progress.value * endY;
      badge.style.left = `${x - origin.left - origin.width / 2}px`;
      badge.style.top = `${y - origin.top - origin.height / 2}px`;
      badge.style.transform = `scale(${inverse + progress.value * finalScale}) rotate(${progress.value * 360}deg)`;
    }, onComplete: () => {
      // GSAP's last update and onComplete run before the same paint. Show the
      // actual landing frame before swapping the flying badge for its slot.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        badge.removeAttribute('style');
        if (slotImage) slotImage.style.opacity = previousOpacity ?? '';
        resolve(true);
      }));
    } });
  });
}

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
    let sceneSettled = false;
    const sceneInitTimer = window.setTimeout(() => {
      if (sceneSettled || disposed) return;
      sceneSettled = true;
      playNext();
    }, 4000);
    let fallbackTimeline: gsap.core.Timeline | undefined;
    const queue: string[] = [];
    const seen = new Set<string>();
    let playing = false;
    const enqueue = (values: unknown[]) => {
      let added = 0;
      for (const value of values) {
        if (typeof value !== 'string' || !badgeArtworkByRuleSlug.has(value) || seen.has(value)) continue;
        seen.add(value);
        queue.push(value);
        added += 1;
      }
      return added;
    };
    const playNext = () => {
      if (disposed || !sceneSettled || playing || queue.length === 0 || !guideComplete('treasure')) return;
      const slug = queue.shift()!;
      const artwork = badgeArtworkByRuleSlug.get(slug);
      const image = badge.querySelector<HTMLImageElement>('img');
      if (!artwork || !image) { playNext(); return; }
      playing = true;
      markBadgeAnimation(slug, 'playing');
      void audioManager.play('chestOpen');
      image.src = artwork.imageUrl;
      image.alt = artwork.name;
      const finishAwardAnimation = () => {
        if (disposed) return;
        scene?.setPose('open', true);
        void transferBadgeToBook(badge, artwork.imageUrl).then(transferred => {
          if (disposed) return;
          if (transferred) markBadgeAnimation(slug, 'complete');
          playing = false;
          playNext();
        });
      };
      if (scene) {
        scene.playOpening(badge, finishAwardAnimation, true);
      } else {
        const closed = element.querySelector<HTMLElement>('.treasure-attraction__fallback');
        const body = element.querySelector<HTMLElement>('.treasure-attraction__fallback-body');
        const interior = element.querySelector<HTMLElement>('.treasure-attraction__fallback-interior');
        const openLid = element.querySelector<HTMLElement>('.treasure-attraction__fallback-lid');
        const light = element.querySelector<HTMLElement>('.treasure-attraction__fallback-vfx');
        if (!closed || !body || !interior || !openLid || !light) { playing = false; return; }
        fallbackTimeline?.kill();
        gsap.set([body, interior, openLid, light], { autoAlpha: 0 });
        fallbackTimeline = gsap.timeline({ onComplete: finishAwardAnimation })
          .to(element, { scale: 1.08, y: -4, duration: 0.32, yoyo: true, repeat: 1, ease: 'back.out(1.7)', transformOrigin: '50% 80%' }, 0)
          .to(light, { autoAlpha: 0.9, duration: 0.4, ease: 'sine.out' }, 0.28)
          .to(closed, { autoAlpha: 0, duration: 0.16 }, 0.82)
          .to([body, interior, openLid], { autoAlpha: 1, duration: 0.2, ease: 'sine.out' }, 0.82)
          .fromTo(openLid, { y: 12, rotation: -4 }, { y: -4, rotation: 0, duration: 0.45, ease: 'back.out(1.2)' }, 0.88)
          .to(badge, { autoAlpha: 1, yPercent: -4, scale: 1.04, duration: 0.55, ease: 'back.out(1.5)' }, 1.12)
          .to(badge, { yPercent: 0, scale: 1, duration: 0.42, ease: 'bounce.out' }, 1.67)
          .to(light, { autoAlpha: 0.18, duration: 0.6, ease: 'sine.inOut' }, 1.7);
      }
    };
    const onBadgeEarned = (event: Event) => {
      const detail = (event as CustomEvent<{ slugs?: unknown }>).detail;
      const pending = takePendingAwardedBadges();
      const added = enqueue(pending) + enqueue(Array.isArray(detail?.slugs) ? detail.slugs : []);
      if (added > 0) void audioManager.play('chestAppear');
      playNext();
    };
    window.addEventListener('pikipick:badge-earned', onBadgeEarned);
    window.addEventListener('pikipick:reward-treasure-tutorial-completed', playNext);
    if (enqueue(takePendingAwardedBadges()) > 0) void audioManager.play('chestAppear');
    void import('./chestAttractionPixi').then(({ ChestAttractionPixi }) => ChestAttractionPixi.create(element, {
      fitMode: 'closed-alpha',
      closedAlphaWidth: 127,
      closedAlphaBottomInset: 10.3,
    })).then(created => {
      if (disposed || sceneSettled) { created.destroy(); return; }
      window.clearTimeout(sceneInitTimer);
      scene = created;
      sceneSettled = true;
      created.setPose('closed');
      setReady(true);
      playNext();
    }).catch(() => {
      window.clearTimeout(sceneInitTimer);
      if (!sceneSettled) {
        sceneSettled = true;
        playNext();
      }
    });
    return () => {
      disposed = true;
      window.clearTimeout(sceneInitTimer);
      queue.length = 0;
      window.removeEventListener('pikipick:badge-earned', onBadgeEarned);
      window.removeEventListener('pikipick:reward-treasure-tutorial-completed', playNext);
      fallbackTimeline?.kill();
      scene?.destroy();
    };
  }, []);
  return <span ref={host} className="treasure-attraction" aria-hidden="true">
    {!ready && <img className="treasure-attraction__fallback" src={closedMaster} alt="" />}
    {!ready && <>
      <img className="treasure-attraction__fallback-body" src={chestBody} alt="" />
      <img className="treasure-attraction__fallback-interior" src={chestInterior} alt="" />
      <img className="treasure-attraction__fallback-lid" src={chestLidOpen} alt="" />
      <img className="treasure-attraction__fallback-vfx" src={chestOpeningVfx} alt="" />
    </>}
    <span ref={badgeHost} className="chest-attraction-lab__badge-popup is-enhanced" aria-hidden="true">
      <span className="chest-attraction-lab__badge-halo" />
      <span className="chest-attraction-lab__badge-orbit is-back"><i /><i /><i /></span>
      <img alt="" />
      <span className="chest-attraction-lab__badge-orbit is-front"><i /><i /><i /></span>
    </span>
  </span>;
}
