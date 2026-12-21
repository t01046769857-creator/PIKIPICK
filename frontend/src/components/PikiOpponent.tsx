import { useEffect, useRef, useState } from 'react';
import type { Gesture } from '../game/types';
import { gestureLabel } from '../game/rules';
import { PikiCharacter } from './PikiCharacter';
import { PikiHand } from './PikiHand';
import './PikiOpponent.css';

export function PikiOpponent({ gesture, result, celebrating, roundKey, onReveal }: {
  gesture: Gesture | null; result?: 'success' | 'retry'; celebrating: boolean;
  roundKey?: string | number;
  onReveal?: (roundKey: string | number) => void;
}) {
  const [revealed, setRevealed] = useState<{ roundKey: string | number; gesture: Gesture } | null>(null);
  const revealCallback = useRef(onReveal);
  revealCallback.current = onReveal;
  const currentRound = roundKey ?? 0;
  const isRevealed = gesture !== null && (result !== undefined || roundKey === undefined
    || (revealed?.roundKey === currentRound && revealed.gesture === gesture));

  useEffect(() => {
    if (!gesture || result !== undefined || roundKey === undefined) return undefined;
    setRevealed(null);
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const timer = window.setTimeout(() => {
      setRevealed({ roundKey: currentRound, gesture });
      revealCallback.current?.(currentRound);
    }, reduceMotion ? 0 : 780);
    return () => window.clearTimeout(timer);
  }, [currentRound, gesture, result, roundKey]);

  return <div className="piki-opponent">
    <div className={`piki-opponent-character ${celebrating ? 'piki-party-dance' : ''}`}>
      {result
        ? <PikiCharacter expression={result === 'success' ? 'successHappy' : 'encourage'} size="large" />
        : <PikiCharacter gesture={isRevealed ? gesture ?? undefined : 'ROCK'} expression="playful" size="large" />}
    </div>
    {gesture && <div className="piki-opponent-move" key={`${currentRound}-${gesture}`} data-phase={isRevealed ? 'revealed' : 'preparing'}
      aria-label={isRevealed ? `피키가 낸 ${gestureLabel[gesture]}` : '피키가 손동작을 준비하고 있어요'}>
      <PikiHand gesture={isRevealed ? gesture : 'ROCK'} label={isRevealed ? `피키가 낸 ${gestureLabel[gesture]}` : '피키가 준비하는 손'}/>
      <span>{isRevealed ? gestureLabel[gesture] : '준비!'}</span>
    </div>}
  </div>;
}
