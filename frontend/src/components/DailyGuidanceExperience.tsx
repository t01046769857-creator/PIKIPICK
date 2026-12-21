import { useEffect, useRef, useState } from 'react';
import { PikiCharacter } from './PikiCharacter';
import { GameRulePractice } from './GameRulePractice';
import { LearningTutorialPractice } from './LearningGames';
import { ExpressionPractice } from './ImaginationExpressionPlay';
import type { LearningGameId } from '../game/learning/types';
import { apiBase } from '../apiBase';
import { readParticipantDailyPlan, readParticipantGuidance, recordParticipantGuidance } from '../game/participantPlan';
import type { DailyGuidance } from '../game/dailyApiContract';
import type { InstitutionPlayHandoff } from '../game/institutionPlay';
import { guidanceLevel, readGuestGuidanceHistory, recordGuestGuidanceEvent, writeGuestGuidanceHistory, type LocalGuidanceEventKind } from '../game/adaptiveGuidance';
import './DailyGuidanceExperience.css';

type LoadedGuidance = { source: 'institution' | 'guest-local'; playerId: string; feature: string; version: string; title: string; guidance: DailyGuidance };

export type FreePlayGuidanceActivity = { feature: string; version: string; title: string };

const playerIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function guestGuidanceView(playerId: string, feature: string, version: string, history = readGuestGuidanceHistory(playerId)): DailyGuidance {
  const complete = history.completedTutorials.some(item => item.feature === feature && item.version === version);
  return { player_id: playerId, feature, version, participation_days: history.participationDates.length,
    tutorial_completed: complete, guidance_level: guidanceLevel(history, feature, version), timezone: 'Asia/Seoul' };
}

const cues: Record<string, string> = {
  'rock-paper-scissors': '피키와 함께 손을 내고, 내가 고른 손을 눌러요.',
  'muk-jji-ppa': '화면을 보고 피키와 함께 손을 내봐요.',
  'finger-count': '손가락을 세어 보고 알맞은 수를 눌러요.',
  'number-play': '문제를 보고 알맞은 숫자를 골라요.',
  'pattern-order': '그림의 순서를 살펴보고 다음 그림을 골라요.',
  'imagination-expression': '도구를 골라 내 생각을 자유롭게 표현해요.',
};

const learningTutorialGame: Partial<Record<string, LearningGameId>> = {
  'muk-jji-ppa': 'MUK_JJI_PPA',
  'finger-count': 'COUNTING',
  'number-play': 'NUMBER',
  'pattern-order': 'PATTERN',
};

export function guidanceCue(activitySlug: string): string {
  return cues[activitySlug] ?? '화면을 살펴보고 원하는 동작을 눌러요.';
}

function clientEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  throw new Error('SECURE_EVENT_ID_UNAVAILABLE');
}

/** Uses the assigned-play server contract or the same policy with browser-local guest progress. */
export function DailyGuidanceExperience({ active, handoff, freeActivity }: {
  active: boolean;
  handoff: InstitutionPlayHandoff | null;
  freeActivity?: FreePlayGuidanceActivity | null;
}) {
  const [loaded, setLoaded] = useState<LoadedGuidance | null>(null);
  const [open, setOpen] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shownKeys = useRef(new Set<string>());
  const pendingIds = useRef(new Map<string, string>());

  const planId = handoff?.planId;
  const itemId = handoff?.planItemId;
  const playerId = handoff?.playerId;
  const token = handoff?.token;
  const expiresAt = handoff?.expiresAt;
  const freeFeature = freeActivity?.feature;
  const freeVersion = freeActivity?.version;
  const freeTitle = freeActivity?.title;
  const practiceGame = loaded ? learningTutorialGame[loaded.feature] : undefined;

  useEffect(() => {
    if (!active) {
      setLoaded(null); setOpen(false); setPracticeOpen(false); setError('');
      return;
    }
    let cancelled = false;
    setLoaded(null); setOpen(false); setPracticeOpen(false); setError('');
    void (async () => {
      try {
        if (handoff) {
          if (!planId || !itemId || !playerId || !token || !expiresAt) throw new Error('GUIDANCE_CONTEXT_UNAVAILABLE');
          const plan = await readParticipantDailyPlan(handoff);
          const item = plan.items.find(candidate => candidate.id === itemId);
          if (!item) throw new Error('GUIDANCE_PLAN_ITEM_MISSING');
          const guidance = await readParticipantGuidance(handoff, item.activitySlug, item.activityVersion);
          if (cancelled) return;
          setLoaded({ source: 'institution', playerId, feature: item.activitySlug, version: item.activityVersion, title: item.title, guidance });
          setOpen(guidance.guidance_level === 'full' && !guidance.tutorial_completed);
          return;
        }
        if (!freeFeature || !freeVersion || !freeTitle) throw new Error('GUIDANCE_ACTIVITY_UNAVAILABLE');
        const response = await fetch(`${apiBase}/api/guest/session`, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(4000) });
        if (!response.ok) throw new Error('GUEST_GUIDANCE_IDENTITY_UNAVAILABLE');
        const identity: unknown = await response.json();
        if (!identity || typeof identity !== 'object' || Array.isArray(identity)) throw new Error('GUEST_GUIDANCE_IDENTITY_INVALID');
        const guest = identity as Record<string, unknown>;
        if (typeof guest.player_id !== 'string' || !playerIdPattern.test(guest.player_id) || guest.environment !== 'HOME_GUEST') {
          throw new Error('GUEST_GUIDANCE_IDENTITY_INVALID');
        }
        if (cancelled) return;
        const guidance = guestGuidanceView(guest.player_id, freeFeature, freeVersion);
        setLoaded({ source: 'guest-local', playerId: guest.player_id, feature: freeFeature, version: freeVersion, title: freeTitle, guidance });
        setOpen(guidance.guidance_level === 'full' && !guidance.tutorial_completed);
      } catch {
        if (!cancelled) setError('피키 안내를 불러오지 못했어요. 놀이 기록은 계속 안전하게 저장돼요.');
      }
    })();
    return () => { cancelled = true; };
  }, [active, planId, itemId, playerId, token, expiresAt, freeFeature, freeVersion, freeTitle]);

  const saveGuidanceEvent = async (kind: LocalGuidanceEventKind) => {
    if (!loaded) throw new Error('GUIDANCE_CONTEXT_UNAVAILABLE');
    const key = `${itemId ?? 'guest'}:${loaded.playerId}:${loaded.feature}:${loaded.version}:${kind}`;
    const id = pendingIds.current.get(key) ?? clientEventId();
    pendingIds.current.set(key, id);
    try {
      if (loaded.source === 'institution' && handoff) {
        await recordParticipantGuidance(handoff, loaded.feature, loaded.version, kind, id);
      } else if (loaded.source === 'guest-local') {
        const history = readGuestGuidanceHistory(loaded.playerId);
        const updated = recordGuestGuidanceEvent(history, { id, feature: loaded.feature, version: loaded.version,
          kind, occurredAt: new Date().toISOString() });
        if (!writeGuestGuidanceHistory(loaded.playerId, updated)) throw new Error('GUEST_GUIDANCE_STORAGE_UNAVAILABLE');
        setLoaded(current => current?.source === 'guest-local' && current.playerId === loaded.playerId
          ? { ...current, guidance: guestGuidanceView(loaded.playerId, loaded.feature, loaded.version, updated) }
          : current);
      } else throw new Error('GUIDANCE_CONTEXT_UNAVAILABLE');
      pendingIds.current.delete(key);
    } catch (cause) {
      throw cause;
    }
  };

  useEffect(() => {
    if (!open || !loaded || (loaded.source === 'institution' && !handoff)) return;
    const key = `${loaded.playerId}:${itemId ?? 'guest'}:${loaded.feature}:${loaded.version}`;
    if (shownKeys.current.has(key)) return;
    shownKeys.current.add(key);
    void saveGuidanceEvent('shown').catch(() => setError('안내 기록을 저장하지 못했어요. 놀이 진행은 계속할 수 있어요.'));
  }, [open, loaded, handoff, itemId]);

  if (!active || !loaded) return error && active
    ? <p className="daily-guidance__status" role="status">{error}</p>
    : null;

  const level = loaded.guidance.guidance_level;
  const cue = guidanceCue(loaded.feature);
  const isTutorialComplete = loaded.guidance.tutorial_completed;
  const close = () => { setOpen(false); setPracticeOpen(false); setError(''); };
  const requestHelp = () => {
    if (busy) return;
    setBusy(true); setError('');
    void saveGuidanceEvent('help_requested').catch(() => setError('도움 요청 기록은 저장하지 못했지만 안내는 계속할 수 있어요.'))
      .finally(() => { setOpen(true); setBusy(false); });
  };
  const finish = () => {
    if (busy) return;
    if (loaded.feature === 'rock-paper-scissors' || loaded.feature === 'imagination-expression') {
      setError('');
      setOpen(false);
      setPracticeOpen(true);
      return;
    }
    if (practiceGame) {
      setError('');
      setOpen(false);
      setPracticeOpen(true);
      return;
    }
    if (isTutorialComplete) { close(); return; }
    setBusy(true); setError('');
    void saveGuidanceEvent('tutorial_completed').then(() => setOpen(false))
      .catch(() => setError('안내 완료를 저장하지 못했어요. 연결을 확인한 뒤 다시 눌러 주세요.'))
      .finally(() => setBusy(false));
  };
  const completePractice = () => {
    if (busy) return;
    if (isTutorialComplete) { close(); return; }
    setBusy(true); setError('');
    void saveGuidanceEvent('tutorial_completed').then(() => {
      setLoaded(current => current ? { ...current, guidance: { ...current.guidance, tutorial_completed: true } } : current);
      setPracticeOpen(false);
      setOpen(false);
    }).catch(() => setError('연습 완료를 저장하지 못했어요. 연결을 확인한 뒤 다시 눌러 주세요.'))
      .finally(() => setBusy(false));
  };

  return <>
    {!practiceOpen && <button type="button" className="daily-guidance__help" data-feature={loaded.feature} onClick={requestHelp} disabled={busy}
      aria-label="피키에게 다시 도움 요청">피키 도움</button>
    }
    {open && <div className="daily-guidance" role="presentation">
      <section className="daily-guidance__panel" role="dialog" aria-modal="true"
        aria-labelledby="daily-guidance-title" data-guidance-level={level}>
        <PikiCharacter expression={level === 'full' ? 'curious' : 'encourage'} size="large" />
        <p className="daily-guidance__kicker">{loaded.title}</p>
        <h2 id="daily-guidance-title">{level === 'full' ? '피키와 같이 해볼까?' : '피키가 도와줄게!'}</h2>
        <p className="daily-guidance__cue">{cue}</p>
        {error && <p className="daily-guidance__error" role="alert">{error}</p>}
        <div className="daily-guidance__actions">
          <button type="button" onClick={close} disabled={busy}>나중에</button>
          <button type="button" className="primary" onClick={finish} disabled={busy}>
            {busy ? '저장 중…' : '시작할래요'}
          </button>
        </div>
      </section>
    </div>}
    {practiceOpen && <div className="daily-guidance daily-guidance--practice" role="presentation">
      <section className="daily-guidance__practice" role="dialog" aria-modal="true"
        aria-label={loaded.feature === 'rock-paper-scissors' ? '피키와 가위바위보 규칙 연습' : `피키와 ${loaded.title} 체험 연습`}>
        {loaded.feature === 'imagination-expression'
          ? <ExpressionPractice onComplete={completePractice} onSkip={close} disabled={busy} />
          : practiceGame
          ? <LearningTutorialPractice gameId={practiceGame} onComplete={completePractice}
              onSkip={() => { if (!busy) close(); }} disabled={busy} />
          : <GameRulePractice onComplete={completePractice} onSkip={() => { if (!busy) close(); }} disabled={busy} />}
        {busy && <p className="daily-guidance__practice-saving" role="status">연습을 기억하고 있어요.</p>}
        {error && <p className="daily-guidance__error" role="alert">{error}</p>}
      </section>
    </div>}
  </>;
}
