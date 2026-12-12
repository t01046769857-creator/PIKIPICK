import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { PikiCharacter } from './components/PikiCharacter';
import { PikiIntroScene } from './components/PikiIntroScene';
import { SuccessStars } from './components/SuccessStars';
import { BrandLogo } from './components/BrandLogo';
import { GameBadgeNotice } from './components/GameBadgeNotice';
import { GameRulePractice } from './components/GameRulePractice';
import { PikiOpponent } from './components/PikiOpponent';
import { PikiHand } from './components/PikiHand';
import { ModeCardHands, modeCardExamples } from './components/ModeCardHands';
import { ActivitySelection, ComingSoonNotice, type ActivityItem } from './components/ActivitySelection';
import { ImaginationExpressionPlay } from './components/ImaginationExpressionPlay';
import { LearningGames } from './components/LearningGames';
import { SecretBadgeDetail, type SecretBadge } from './components/SecretLandDashboard';
import { LxpBadgeCollection, LxpBadgeDetail, LxpSecretLandDashboard } from './components/LxpSecretLandDashboard';
import { feedback } from './game/feedback';
import { inputFromButton } from './game/input';
import { installMetricsDevtools, recordMetric } from './game/metrics';
import { gameReducer, initialState, type GameAction, type GameState } from './game/reducer';
import { StoryIcon, StoryNavigation } from './components/StoryNavigation';
import { readSavedRecords, saveRecords } from './game/records';
import { useGameRecording } from './game/useGameRecording';
import { gestureLabel } from './game/rules';
import { playCelebrationChime, playChoiceRhythm } from './game/rhythm';
import type { GameInput, GameMode, Gesture, Phase } from './game/types';
import { isLearningGameId, type LearningGameId } from './game/learning/types';
import { fetchContentCatalog, type ApiContent } from './game/contentCatalog';
import { readLastLearningGame } from './game/learning/storage';
import './styles.css';

const modes: { id: GameMode; title: string; description: string }[] = [
  { id: 'WIN', title: '이기기', description: '피키를 이겨 보자!' },
  { id: 'LOSE', title: '지기', description: '피키에게 져 보자!' },
  { id: 'DRAW', title: '비기기', description: '피키와 똑같이 내 보자!' },
];
const gestures: Gesture[] = ['ROCK', 'SCISSORS', 'PAPER'];
const devMode = import.meta.env.DEV;

export function phaseForPlayPath(pathname: string, search = ''): Phase {
  if (pathname === '/play/world') return 'SECRET_LAND';
  if (pathname === '/play/games') return 'ACTIVITY_SELECT';
  if (pathname === '/play/imagination') return 'IMAGINATION_EXPRESSION';
  if (pathname === '/play/learning') {
    const game = new URLSearchParams(search).get('game');
    return isLearningGameId(game) ? 'LEARNING_PLAY' : 'ACTIVITY_SELECT';
  }
  return 'START';
}

export default function App({ initialPhase = 'START', initialLearningGameId }: { initialPhase?: Phase; initialLearningGameId?: LearningGameId }) {
  const [state, dispatch] = useReducer(gameReducer, initialState, (baseState) => {
    const savedRecords = readSavedRecords();
    return { ...baseState, ...(savedRecords ?? {}), phase: initialPhase, learningGameId: initialLearningGameId ?? null };
  });
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [imaginationMenuActive, setImaginationMenuActive] = useState(initialPhase === 'IMAGINATION_EXPRESSION');
  const [comingSoonActivity, setComingSoonActivity] = useState<ActivityItem | null>(null);
  const [selectedSecretBadge, setSelectedSecretBadge] = useState<SecretBadge | null>(null);
  const [routeCatalog, setRouteCatalog] = useState<ApiContent[] | null>(null);
  const [routeCatalogResolved, setRouteCatalogResolved] = useState(false);
  const navigationId = useRef(crypto.randomUUID());
  const navigationDepth = useRef(0);
  const pendingScreen = useRef(false);
  const pendingBack = useRef(false);
  const imaginationBack = useRef<(() => boolean) | null>(null);
  const layerRef = useRef<string | null>(null);
  const closeLayerRef = useRef<() => void>(() => {});
  const childOverlayClose = useRef<(() => void) | null>(null);
  const measuredInputId = useRef(0);
  const measuredAdvanceId = useRef(0);
  const feedbackTimer = useRef<number | null>(null);
  const gameScreen = state.phase === 'PLAYING' || state.phase === 'RESULT';
  const partyMoment = state.phase === 'RESULT' && state.result?.success === true && state.successCount > 0 && state.successCount % 5 === 0;
  useGameRecording(state);

  useEffect(() => {
    if (devMode) installMetricsDevtools();
  }, []);

  useEffect(() => {
    saveRecords(state);
  }, [state.successCount, state.partyCount]);

  useLayoutEffect(() => {
    const screen = { phase: state.phase === 'RESULT' ? 'PLAYING' : state.phase, mode: state.mode,
      learningGameId: state.learningGameId, opponent: state.opponent, result: null };
    const entry = window.history.state?.pikipickNavigation;
    if (!entry || entry.id !== navigationId.current || pendingScreen.current) {
      window.history.replaceState({ ...window.history.state, pikipickNavigation: {
        id: navigationId.current, depth: navigationDepth.current, screen,
      } }, '', window.location.href);
      pendingScreen.current = false;
    }
  }, [state.phase, state.mode, state.learningGameId, state.opponent]);

  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      pendingBack.current = false;
      const entry = event.state?.pikipickNavigation;
      if (!entry || entry.id !== navigationId.current) return;
      navigationDepth.current = entry.depth;
      if (layerRef.current) {
        closeLayerRef.current();
        layerRef.current = entry.layer ?? null;
        return;
      }
      layerRef.current = entry.layer ?? null;
      setConfirmingReset(false);
      setComingSoonActivity(null);
      setSelectedSecretBadge(null);
      setImaginationMenuActive(entry.screen.phase === 'IMAGINATION_EXPRESSION');
      dispatch({ type: 'RESTORE_SCREEN', screen: entry.screen });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const needsCatalog = state.phase === 'LEARNING_PLAY' || state.phase === 'IMAGINATION_EXPRESSION';
    if (!needsCatalog) {
      setRouteCatalog(null);
      setRouteCatalogResolved(false);
      return undefined;
    }
    let active = true;
    setRouteCatalogResolved(false);
    void fetchContentCatalog().then(catalog => {
      if (!active) return;
      setRouteCatalog(catalog ?? []);
      setRouteCatalogResolved(true);
    });
    return () => { active = false; };
  }, [state.phase, state.learningGameId]);

  useEffect(() => {
    const path = state.phase === 'START' ? '/play' : state.phase === 'SECRET_LAND' ? '/play/world'
      : state.phase === 'ACTIVITY_SELECT' ? '/play/games' : state.phase === 'IMAGINATION_EXPRESSION' ? '/play/imagination'
        : state.phase === 'LEARNING_PLAY' ? `/play/learning?game=${encodeURIComponent(state.learningGameId ?? 'MUK_JJI_PPA')}` : null;
    if (path && `${window.location.pathname}${window.location.search}` !== path) window.history.replaceState(window.history.state, '', path);
  }, [state.phase, state.learningGameId]);

  useEffect(() => {
    if (state.phase !== 'PLAYING' || !soundEnabled) return undefined;
    return playChoiceRhythm();
  }, [state.phase, state.roundId, soundEnabled]);

  useEffect(() => {
    if (state.phase !== 'RESULT' || !state.result?.success) return undefined;
    // 성공 결과를 충분히 보여 준 뒤에만 다음 문제로 진행한다.
    feedbackTimer.current = window.setTimeout(() => {
      const requestedAt = devMode ? performance.now() : undefined;
      dispatch({ type: 'NEXT_ROUND', requestedAt });
      feedbackTimer.current = null;
    }, 2500);
    return () => {
      if (feedbackTimer.current !== null) window.clearTimeout(feedbackTimer.current);
      feedbackTimer.current = null;
    };
  }, [state.phase, state.inputSequence, state.result?.success]);

  useEffect(() => {
    if (!partyMoment || !soundEnabled) return undefined;
    return playCelebrationChime();
  }, [partyMoment, soundEnabled]);

  useLayoutEffect(() => {
    const timing = state.lastInputTiming;
    if (!devMode || !timing || measuredInputId.current === timing.id || state.phase !== 'RESULT') return undefined;
    measuredInputId.current = timing.id;
    recordMetric('ruleDecision', timing.decidedAt - timing.startedAt);
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => recordMetric('resultPaint', performance.now() - timing.startedAt));
    });
    return () => { window.cancelAnimationFrame(firstFrame); window.cancelAnimationFrame(secondFrame); };
  }, [state.lastInputTiming, state.phase]);

  useLayoutEffect(() => {
    const timing = state.lastAdvanceTiming;
    if (!devMode || !timing || measuredAdvanceId.current === timing.id || state.phase !== 'PLAYING') return undefined;
    measuredAdvanceId.current = timing.id;
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => recordMetric('roundAdvancePaint', performance.now() - timing.startedAt));
    });
    return () => { window.cancelAnimationFrame(firstFrame); window.cancelAnimationFrame(secondFrame); };
  }, [state.lastAdvanceTiming, state.phase]);

  // 버튼과 향후 AI 입력은 모두 GameInput으로 통일해 같은 reducer 규칙을 통과한다.
  const submitInput = (input: GameInput) => dispatch({ type: 'SUBMIT_INPUT', input, requestedAt: devMode ? performance.now() : undefined });
  const clearRecords = () => {
    dispatch({ type: 'CLEAR_RECORDS' });
    setConfirmingReset(false);
  };

  const navigate = (action: GameAction) => {
    navigationDepth.current += 1;
    pendingScreen.current = true;
    layerRef.current = null;
    window.history.pushState({ ...window.history.state, pikipickNavigation: {
      id: navigationId.current, depth: navigationDepth.current,
      screen: { phase: state.phase, mode: state.mode, learningGameId: state.learningGameId, opponent: state.opponent, result: null },
    } }, '', window.location.href);
    setConfirmingReset(false);
    setComingSoonActivity(null);
    setSelectedSecretBadge(null);
    setImaginationMenuActive(action.type === 'OPEN_IMAGINATION_EXPRESSION');
    dispatch(action);
  };
  const pushLayer = (layer: string) => {
    navigationDepth.current += 1;
    layerRef.current = layer;
    window.history.pushState({ ...window.history.state, pikipickNavigation: {
      ...window.history.state.pikipickNavigation, depth: navigationDepth.current, layer,
    } }, '', window.location.href);
  };
  closeLayerRef.current = () => {
    if (layerRef.current === 'imagination') imaginationBack.current?.();
    else if (layerRef.current === 'child-overlay') { childOverlayClose.current?.(); childOverlayClose.current = null; }
    else { setSelectedSecretBadge(null); setComingSoonActivity(null); setConfirmingReset(false); }
  };
  const goBack = () => {
    if (pendingBack.current) return;
    if (layerRef.current) { pendingBack.current = true; window.history.back(); return; }
    if (selectedSecretBadge) { setSelectedSecretBadge(null); return; }
    if (comingSoonActivity) { setComingSoonActivity(null); return; }
    if (confirmingReset) { setConfirmingReset(false); return; }
    if (state.phase === 'IMAGINATION_EXPRESSION' && imaginationBack.current?.()) return;
    setConfirmingReset(false);
    setImaginationMenuActive(false);
    if (navigationDepth.current > 0) { pendingBack.current = true; window.history.back(); }
    else if (import.meta.env.MODE === 'isolated' && state.phase === 'ACTIVITY_SELECT') {
      const previous = sessionStorage.getItem('pikipick.isolated-review-return.v1');
      if (previous && /^\/__review\/teacher\/[0-9a-f-]{36}$/i.test(previous)) window.location.assign(previous);
      else dispatch({ type: 'RESTART' });
    } else dispatch({ type: 'RESTART' });
  };
  const navigation = <StoryNavigation soundEnabled={soundEnabled} onSound={() => {
    if (soundEnabled && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    setSoundEnabled(value => !value);
  }} onNavigate={destination => {
    const phase = { home: 'START', play: 'ACTIVITY_SELECT', practice: 'RULE_PRACTICE', secret: 'SECRET_LAND', imagination: 'IMAGINATION_EXPRESSION' } as const;
    if (phase[destination] !== state.phase) navigate({ type: 'NAVIGATE', phase: phase[destination] });
  }}/>;

  if (state.phase === 'START') return <PikiIntroScene soundEnabled={soundEnabled} navigation={navigation} onBegin={() => navigate({ type: 'NAVIGATE', phase: 'ACTIVITY_SELECT' })} />;

  const resultMessage = state.result
    ? (state.result.success ? feedback.success : feedback.retry)[state.roundId % (state.result.success ? feedback.success.length : feedback.retry.length)]
    : '';

  const learningGameId: LearningGameId = state.learningGameId ?? readLastLearningGame() ?? 'MUK_JJI_PPA';

  const routeSlug = state.phase === 'IMAGINATION_EXPRESSION'
    ? 'imagination-expression'
    : ({ MUK_JJI_PPA: 'muk-jji-ppa', COUNTING: 'finger-count', NUMBER: 'number-play', PATTERN: 'pattern-order' } as const)[learningGameId];
  const routeContent = routeCatalog?.find(content => content.slug === routeSlug);
  const routeUnavailable = (state.phase === 'LEARNING_PLAY' || state.phase === 'IMAGINATION_EXPRESSION')
    && (!routeCatalogResolved || routeContent?.status !== 'PLAYABLE');

  if (routeUnavailable) {
    const message = routeCatalogResolved
      ? '이 놀이는 아직 준비 중이에요.'
      : '놀이 정보를 확인하고 있어요.';
    return <main className="app-shell app-shell--game-flow"><section className="play-card"><div className="center-panel" role="status">
      <PikiCharacter expression="curious" size="medium" />
      <h2>{message}</h2>
      <p>{routeCatalogResolved ? '놀이 고르기에서 이용할 수 있는 놀이를 선택해 주세요.' : '잠시만 기다려 주세요.'}</p>
      {routeCatalogResolved && <button type="button" className="primary" onClick={() => navigate({ type: 'NAVIGATE', phase: 'ACTIVITY_SELECT' })}>놀이 고르기</button>}
    </div></section></main>;
  }

  const isImaginationMenu = state.phase === 'IMAGINATION_EXPRESSION' && imaginationMenuActive;

  return <main className={`app-shell app-shell--game-flow ${gameScreen ? 'app-shell--game' : ''} ${state.phase === 'SECRET_LAND' ? 'app-shell--secret-land' : ''} ${isImaginationMenu ? 'app-shell--imagination' : ''}`}>
    <GameBadgeNotice />
    <header className={`topbar ${state.phase === 'BADGE_COLLECTION' ? 'topbar--badge-collection' : ''}`}>
      <div className="app-brand"><BrandLogo />{state.phase === 'SECRET_LAND' ? <div className="secret-land-header-title"><h1>피키픽 비밀나라</h1><p>다섯 테마 탐험길</p></div> : isImaginationMenu ? <div className="imagination-header-title"><h1>상상표현놀이</h1><p>고르고, 만들고, 마음껏 표현해요</p></div> : <h1>{state.phase === 'BADGE_COLLECTION' ? '피키픽 비밀나라' : state.phase === 'IMAGINATION_EXPRESSION' ? '상상표현놀이' : state.phase === 'ACTIVITY_SELECT' ? '피키픽 놀이마을' : state.phase === 'LEARNING_PLAY' ? '함께 배우는 놀이' : '피키와 가위바위보'}</h1>}</div>
      <div className="game-header-tools">
        {state.phase !== 'MODE_SELECT' && state.phase !== 'SECRET_LAND' && state.phase !== 'BADGE_COLLECTION' && !isImaginationMenu && <SuccessStars count={state.successCount} partyCount={state.partyCount} roundId={state.roundId} celebrating={partyMoment} />}
        {(state.phase === 'BADGE_COLLECTION' || state.phase === 'SECRET_LAND' || isImaginationMenu) && <button type="button" className="story-round-button story-back-inline" aria-label="이전 화면" onClick={goBack}><StoryIcon name="back"/></button>}
        {navigation}
      </div>
    </header>

    {state.phase !== 'BADGE_COLLECTION' && state.phase !== 'SECRET_LAND' && !isImaginationMenu && <div className="story-back-row"><button type="button" className="story-round-button" aria-label="이전 화면" onClick={goBack}><StoryIcon name="back"/></button></div>}
    <section className={`play-card ${gameScreen ? 'play-card--game' : ''} ${state.phase === 'SECRET_LAND' || state.phase === 'BADGE_COLLECTION' ? 'play-card--secret-land' : ''} ${isImaginationMenu ? 'play-card--imagination' : ''}`}>
      {state.phase === 'RECORDS' && <div className="story-records">
        <StoryIcon name="stars"/><h2>내 별</h2>
        <dl><div><dt>모은 별</dt><dd>{state.successCount}</dd></div><div><dt>별 파티</dt><dd>{state.partyCount}</dd></div></dl>
        <button type="button" className="secondary-action" onClick={() => { pushLayer('modal'); setConfirmingReset(true); }}>기록 설정</button>
      </div>}
      {state.phase === 'MODE_SELECT' && <div className="center-panel">
        <PikiCharacter expression="curious" size="medium" />
        <h2>어떤 놀이를 할까?</h2>
        <div className="mode-grid">
          {modes.map(mode => <button type="button" className="mode-card" data-mode={mode.id} key={mode.id} aria-label={`${mode.title}: ${mode.description} 왼쪽 피키 ${gestureLabel[modeCardExamples[mode.id].piki]}, 오른쪽 나 ${gestureLabel[modeCardExamples[mode.id].child]}`} onClick={() => navigate({ type: 'SELECT_MODE', mode: mode.id })}>
            <ModeCardHands mode={mode.id}/>
            <strong>{mode.title}</strong>
          </button>)}
          <button type="button" className="mode-card" data-mode="PRACTICE" aria-label="규칙 연습: 손 그림을 누르며 배워 보자!" onClick={() => navigate({ type: 'OPEN_RULE_PRACTICE' })}><ModeCardHands/><strong>규칙 연습</strong></button>
        </div>
      </div>}

      {state.phase === 'ACTIVITY_SELECT' && <ActivitySelection onSelect={activity => {
        if (activity.status !== 'READY') {
          pushLayer('modal');
          setComingSoonActivity(activity);
          return;
        }
        if (activity.id === 'RPS') navigate({ type: 'OPEN_RPS_MODE_SELECT' });
        else if (activity.id === 'IMAGINATION') navigate({ type: 'OPEN_IMAGINATION_EXPRESSION' });
        else if (activity.id === 'MUK_JJI_PPA') navigate({ type: 'OPEN_LEARNING_GAME', gameId: 'MUK_JJI_PPA' });
        else if (activity.id === 'FINGER_COUNT') navigate({ type: 'OPEN_LEARNING_GAME', gameId: 'COUNTING' });
        else if (activity.id === 'NUMBER') navigate({ type: 'OPEN_LEARNING_GAME', gameId: 'NUMBER' });
        else if (activity.id === 'PATTERN') navigate({ type: 'OPEN_LEARNING_GAME', gameId: 'PATTERN' });
        else setComingSoonActivity(activity);
      }} />}

      {state.phase === 'IMAGINATION_EXPRESSION' && <ImaginationExpressionPlay onBack={goBack} onMenuStateChange={setImaginationMenuActive} onEnterStep={() => pushLayer('imagination')} registerBack={handler => { imaginationBack.current = handler; }} />}

      {state.phase === 'LEARNING_PLAY' && <LearningGames gameId={learningGameId} onBack={goBack} />}

      {state.phase === 'SECRET_LAND' && <LxpSecretLandDashboard
        successCount={state.successCount}
        partyCount={state.partyCount}
        roundCount={state.roundId}
        openOverlay={close => { childOverlayClose.current = close; pushLayer('child-overlay'); }}
        closeOverlay={goBack}
        onBack={goBack}
        onBadges={() => navigate({ type: 'NAVIGATE', phase: 'BADGE_COLLECTION' })}
        onPlay={() => navigate({ type: 'NAVIGATE', phase: 'ACTIVITY_SELECT' })}
      />}

      {state.phase === 'BADGE_COLLECTION' && <LxpBadgeCollection
        successCount={state.successCount}
        openOverlay={close => { childOverlayClose.current = close; pushLayer('child-overlay'); }}
        closeOverlay={goBack}
        onSelect={badge => { pushLayer('modal'); setSelectedSecretBadge(badge); }}
        onPlay={() => navigate({ type: 'NAVIGATE', phase: 'ACTIVITY_SELECT' })}
      />}

      {state.phase === 'RULE_PRACTICE' && <GameRulePractice
        onComplete={() => { navigate({ type: 'NAVIGATE', phase: 'MODE_SELECT' }); }} />}

      {gameScreen && <div className="game-panel">
        <div className="opponent-area">
          <div className="game-current-rule">{modes.find(mode => mode.id === state.mode)?.title}</div>
          <PikiOpponent key={state.celebrationId} gesture={state.opponent} celebrating={partyMoment}
            result={state.phase === 'RESULT' ? (state.result?.success ? 'success' : 'retry') : undefined}/>
          {state.phase === 'RESULT' && <div className={`piki-feedback ${state.result?.success ? 'success' : 'retry'}`} role="status" aria-live="polite">
            {partyMoment && <span className="party-banner">★ 별 5개 완성! 피키 파티! ★</span>}
            <h2>{resultMessage}</h2>
            <p>{state.result?.success ? '별 하나를 받았어요!' : '다시 골라 볼까요?'}</p>
            {!state.result?.success && <button type="button" className="game-retry-button" onClick={() => dispatch({ type: 'RETRY_ROUND', requestedAt: devMode ? performance.now() : undefined })}>다시 하기</button>}
          </div>}
        </div>
        <div className={`player-choice ${state.phase === 'PLAYING' ? 'player-choice--waiting' : ''}`}>
          <div className="gesture-grid" aria-label="가위바위보 선택">
            {gestures.map(gesture => <button key={gesture} disabled={state.phase === 'RESULT'} className={`gesture-button gesture-button--${gesture.toLowerCase()}`} onClick={() => submitInput(inputFromButton(gesture))}>
              <span className="gesture-icon" aria-hidden="true"><PikiHand gesture={gesture} decorative/></span>
              <span>{gestureLabel[gesture]}</span>
            </button>)}
          </div>
        </div>
      </div>}
    </section>
    {comingSoonActivity && <ComingSoonNotice activity={comingSoonActivity} onClose={goBack} />}
    {selectedSecretBadge && <LxpBadgeDetail badge={selectedSecretBadge} onClose={goBack} />}
    {confirmingReset && <div className="record-confirm" role="alertdialog" aria-modal="true" aria-label="기록 초기화 확인">
      <p>별과 성공 기록을 모두 지울까요?</p>
      <div><button type="button" className="secondary-action" onClick={goBack}>취소</button><button type="button" className="primary" onClick={() => { clearRecords(); if (layerRef.current) window.history.back(); }}>기록 지우기</button></div>
    </div>}
  </main>;
}
