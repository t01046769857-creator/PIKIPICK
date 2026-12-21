import { useEffect, useState } from 'react';
import { PikiCharacter } from './PikiCharacter';
import { activeRewardPlayerId, takePendingAwardedBadges } from '../game/rewards/rewardEventBuffer';
import { badgeArtworkByRuleSlug } from '../game/rewards/badgeImageCatalog';
import './FirstRewardTutorial.css';

const steps = [
  { expression: 'successHappy' as const, title: '놀이를 하다 보면', detail: '새 배지를 만날 수 있어요.' },
  { expression: 'curious' as const, title: '새 배지는 비밀나라에서', detail: '기다리고 있어요. 직접 들어와 찾아봐요.' },
  { expression: 'encourage' as const, title: '보물상자가 열리면', detail: '배지가 배지함에 차곡차곡 모여요.' },
  { expression: 'successHappy' as const, title: '배지를 모으면', detail: '새로운 테마를 탐험할 수 있어요.' },
];

const treasureSteps = steps.slice(0, 3);
const dismissed = new Set<string>();
function guideKey(kind: 'treasure' | 'theme') {
  const prefix = kind === 'treasure' ? 'reward-tutorial' : 'reward-first-theme-tutorial';
  return `pikipick.${prefix}.v1.${activeRewardPlayerId()}`;
}
export function guideComplete(kind: 'treasure' | 'theme') {
  const key = guideKey(kind);
  try { return localStorage.getItem(key) === 'complete' || dismissed.has(key); }
  catch { return dismissed.has(key); }
}
function dismissGuide(key: string) {
  try { localStorage.setItem(key, 'complete'); } catch { dismissed.add(key); }
}
export function hasQueuedArtwork() {
  return takePendingAwardedBadges().some(slug => badgeArtworkByRuleSlug.has(slug));
}
const themeUnlockSteps = [steps[3], {
  expression: 'encourage' as const,
  title: '새로 열린 길을 함께 찾아봐요',
  detail: '피키가 도착한 곳을 살펴보고, 열린 테마 안에서 자유롭게 탐험해요.',
}];

/** Separate first-reward walkthrough; its local cache is not 7-day play guidance. */
export function FirstRewardTutorial({ hasRewards }: { hasRewards: boolean }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const key = guideKey('treasure');

  useEffect(() => {
    if (!hasRewards) return;
    if (!guideComplete('treasure')) setOpen(true);
  }, [hasRewards, key]);

  const finish = () => {
    dismissGuide(key);
    setOpen(false);
    setStep(0);
    window.dispatchEvent(new Event('pikipick:reward-treasure-tutorial-completed'));
  };

  return <>
    {hasRewards && <button type="button" className="first-reward-tutorial__replay" onClick={() => { setStep(0); setOpen(true); }}>
      배지 안내 다시 보기
    </button>}
    {open && hasRewards && <div className="first-reward-tutorial" role="presentation">
      <section className="first-reward-tutorial__panel" role="dialog" aria-modal="true" aria-labelledby="first-reward-title">
        <PikiCharacter expression={treasureSteps[step].expression} size="large" />
        <p className="first-reward-tutorial__progress">{step + 1} / {treasureSteps.length}</p>
        <h2 id="first-reward-title">{treasureSteps[step].title}</h2>
        <p>{treasureSteps[step].detail}</p>
        <div className="first-reward-tutorial__actions">
          <button type="button" onClick={finish}>건너뛰기</button>
          {step + 1 < treasureSteps.length
            ? <button type="button" className="primary" onClick={() => setStep(value => value + 1)}>다음</button>
            : <button type="button" className="primary" onClick={finish}>탐험하기</button>}
        </div>
      </section>
    </div>}
  </>;
}

/** First-theme explanation has an independent local state from the treasure walkthrough. */
export function FirstThemeUnlockTutorial({ hasRewards, firstThemeUnlocked }: {
  hasRewards: boolean; firstThemeUnlocked: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const key = guideKey('theme');

  useEffect(() => {
    if (!hasRewards || !firstThemeUnlocked) return;
    const maybeOpen = () => {
      if (guideComplete('treasure') && !guideComplete('theme') && !hasQueuedArtwork()) {
        setStep(0); setOpen(true);
      }
    };
    window.addEventListener('pikipick:reward-treasure-tutorial-completed', maybeOpen);
    window.addEventListener('pikipick:reward-animation-updated', maybeOpen);
    maybeOpen();
    return () => {
      window.removeEventListener('pikipick:reward-treasure-tutorial-completed', maybeOpen);
      window.removeEventListener('pikipick:reward-animation-updated', maybeOpen);
    };
  }, [hasRewards, firstThemeUnlocked, key]);

  const finish = () => {
    dismissGuide(key);
    setOpen(false); setStep(0);
    window.dispatchEvent(new Event('pikipick:reward-animation-updated'));
  };

  return <>
    {hasRewards && firstThemeUnlocked && <button type="button" className="first-reward-tutorial__replay"
      onClick={() => { setStep(0); setOpen(true); }}>새 테마 안내 다시 보기</button>}
    {open && hasRewards && firstThemeUnlocked && <div className="first-reward-tutorial" role="presentation">
      <section className="first-reward-tutorial__panel" role="dialog" aria-modal="true" aria-labelledby="first-theme-title">
        <PikiCharacter expression={themeUnlockSteps[step].expression} size="large" />
        <p className="first-reward-tutorial__progress">{step + 1} / {themeUnlockSteps.length}</p>
        <h2 id="first-theme-title">{themeUnlockSteps[step].title}</h2>
        <p>{themeUnlockSteps[step].detail}</p>
        <div className="first-reward-tutorial__actions">
          <button type="button" onClick={finish}>나중에</button>
          {step + 1 < themeUnlockSteps.length
            ? <button type="button" className="primary" onClick={() => setStep(value => value + 1)}>다음</button>
            : <button type="button" className="primary" onClick={finish}>탐험하기</button>}
        </div>
      </section>
    </div>}
  </>;
}
