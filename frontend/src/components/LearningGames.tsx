import { useEffect, useMemo, useRef, useState } from 'react';
import { learningRecordingService, type PlannedSupportKind } from '../game/learning/learningApiRecorder';
import { institutionPlanLink, readInstitutionPlay } from '../game/institutionPlay';
import { readParticipantDailyPlan, type ParticipantPlanItem } from '../game/participantPlan';
import { audioManager } from '../game/audioManager';
import { PikiHand } from './PikiHand';
import { PikiCharacter } from './PikiCharacter';
import { PikiOpponent } from './PikiOpponent';
import { MukMatch } from './MukMatch';
import type { Gesture } from '../game/types';
import { chooseLearningLevel, readLearningProgress, saveLearningProgress, suggestNextLevel, updateLearningProgress } from '../game/learning/storage';
import type { LearningGameId, LearningLevelConfig, LearningProgress } from '../game/learning/types';
import { createMukProblem, correctMukChoice, gestureName, judgeMukProblem, mukLevels, type MukProblem } from '../game/learning/mukJjiPpa';
import { createCountingProblem, countingLevels, isCountingAnswer, type CountingProblem } from '../game/learning/counting';
import { createNumberProblem, isNumberAnswer, numberLevels, type NumberProblem } from '../game/learning/numbers';
import { createPatternProblem, isPatternAnswer, patternLevels, patternTokenLabel, patternTokenParts, type PatternProblem, type PatternToken } from '../game/learning/patterns';
import './LearningGames.css';

interface LearningGamesProps { gameId: LearningGameId; onBack: () => void; onNextActivity?: (gameId: LearningGameId | null) => void; }
type LearningProblem = MukProblem | CountingProblem | NumberProblem | PatternProblem;

const gameTitles: Record<LearningGameId, { title: string; subtitle: string; levels: readonly LearningLevelConfig[] }> = {
  MUK_JJI_PPA: { title: '묵찌빠', subtitle: '손을 내고, 공격권의 규칙을 찾아봐요.', levels: mukLevels },
  COUNTING: { title: '수 세기 놀이', subtitle: '사물을 톡톡 눌러 보고 몇 개인지 찾아봐요.', levels: countingLevels },
  NUMBER: { title: '숫자 놀이', subtitle: '숫자의 순서와 관계를 눈으로 살펴봐요.', levels: numberLevels },
  PATTERN: { title: '패턴·순서 놀이', subtitle: '그림이 이어지는 약속을 찾아봐요.', levels: patternLevels },
};

const gestures: readonly Gesture[] = ['ROCK', 'SCISSORS', 'PAPER'];
const gestureLabels: Record<Gesture, string> = { ROCK: '바위', SCISSORS: '가위', PAPER: '보' };

function problemFor(gameId: LearningGameId, level: number, index: number): LearningProblem {
  if (gameId === 'MUK_JJI_PPA') return createMukProblem(level, index);
  if (gameId === 'COUNTING') return createCountingProblem(level, index);
  if (gameId === 'NUMBER') return createNumberProblem(level, index);
  return createPatternProblem(level, index);
}

function answerGuide(problem: LearningProblem): string {
  if ('opponent' in problem) return `피키가 보여 주는 손은 ${gestureName(correctMukChoice(problem))}이에요.`;
  if ('target' in problem) return `사물을 하나씩 세면 ${problem.target}개예요.`;
  if ('answers' in problem) return `빈칸에는 ${problem.answers.map(patternTokenLabel).join('과 ')}이 와요.`;
  if (problem.kind === 'COMPARE') return `더 큰 수는 ${problem.answer}예요.`;
  return `${problem.left} ${problem.operator ?? '와'} ${problem.right}의 답은 ${problem.answer}예요.`;
}

function LevelPicker({ config, currentLevel, onSelect }: { config: readonly LearningLevelConfig[]; currentLevel: number; onSelect: (level: number) => void }) {
  return <div className="learning-level-picker" aria-label="단계 고르기">
    {config.map(level => <button key={level.id} type="button" className={level.id === currentLevel ? 'is-selected' : ''} onClick={() => onSelect(level.id)} aria-label={`${level.id}단계 ${level.title}`}>
      <span>{level.id}</span><small>{level.title}</small>
    </button>)}
  </div>;
}

function LearningFeedback({ message, correct, onNext, nextLevelAvailable, onNextLevel }: { message: string; correct: boolean; onNext: () => void; nextLevelAvailable: boolean; onNextLevel: () => void }) {
  return <div className={`learning-feedback ${correct ? 'is-correct' : 'is-retry'}`} role="status" aria-live="polite">
    <PikiCharacter expression={correct ? 'successHappy' : 'encourage'} size="small" />
    <strong>{correct ? '잘 찾아냈어요!' : '괜찮아요. 다시 살펴봐요.'}</strong>
    <span>{message}</span>
    <div className="learning-feedback__actions">
      <button type="button" className="primary" onClick={onNext}>다음 놀이</button>
      {nextLevelAvailable && <button type="button" className="secondary-action" onClick={onNextLevel}>다음 단계 제안 보기</button>}
    </div>
  </div>;
}

function MukGame({ problem, onAnswer, hint }: { problem: MukProblem; onAnswer: (choice: Gesture) => void; hint: boolean }) {
  const [revealedProblemId, setRevealedProblemId] = useState<string | null>(null);
  const opponentReady = revealedProblemId === problem.id;
  const sameHandWins = (problem.phase === 'MATCH' || problem.phase === 'DUEL') && problem.attacker === 'CHILD';
  return <div className="learning-question learning-question--muk">
    <div className={`learning-character-row${hint ? ' is-hint-target' : ''}`}>
      <PikiOpponent gesture={problem.opponent} celebrating={false} roundKey={problem.id}
        onReveal={roundKey => { if (roundKey === problem.id) setRevealedProblemId(problem.id); }} />
    </div>
    <p className="learning-question__prompt">{sameHandWins ? '내가 공격할 때 같은 손을 내면 이겨요.' : problem.phase === 'MATCH' || problem.phase === 'DUEL' ? '피키가 공격할 때는 피키의 손을 이겨 공격권을 가져와요.' : '피키의 손을 보고 이기는 손을 찾아요.'}</p>
    <p className="learning-attack-note">{problem.phase === 'RPS' ? '먼저 이기는 손부터 알아봐요.' : `공격권: ${problem.attacker === 'CHILD' ? '나' : '피키'}`}</p>
    {hint && <p className="learning-hint">힌트: {sameHandWins ? '피키의 손 모양을 보고 같은 손을 찾아요.' : '피키 손과 공격권 표시를 함께 보고 이기는 손을 찾아요.'}</p>}
    <div className="learning-choice-grid learning-choice-grid--gestures">
      {gestures.map(gesture => <button key={gesture} type="button" disabled={!opponentReady}
        className="learning-choice learning-choice--gesture" onClick={() => onAnswer(gesture)}><PikiHand gesture={gesture} decorative /><strong>{gestureLabels[gesture]}</strong></button>)}
    </div>
  </div>;
}

function CountingGame({ problem, selected, onToggle, onAnswer, hint }: { problem: CountingProblem; selected: Set<number>; onToggle: (id: number) => void; onAnswer: (value: number) => void; hint: boolean }) {
  const nextToCount = problem.items.find(item => !selected.has(item.id))?.id;
  return <div className="learning-question learning-question--counting">
    <p className="learning-question__prompt">사물이 모두 몇 개일까요?</p>
    <p className="learning-attack-note">{problem.usesHands ? '손가락으로 먼저 세어 보아도 좋아요.' : '사물을 하나씩 톡톡 눌러 보세요. 모두 누르지 않아도 답을 골라도 괜찮아요.'}</p>
    {problem.usesHands && <div className="counting-warmup-hand"><PikiHand gesture="PAPER" decorative /><span>손가락과 사물을 함께 세어 봐요</span></div>}
    {hint && <p className="learning-hint">힌트: 반짝이는 사물을 톡톡 눌러 세어 봐요.</p>}
    <div className={`counting-items ${problem.items.length === 0 ? 'is-empty' : ''}`} aria-label={`${problem.target}개의 사물`}>
      {problem.items.length === 0 ? <span>아무것도 없어요 · 0</span> : problem.items.map(item => <button key={item.id} type="button" className={`${selected.has(item.id) ? 'is-selected' : ''}${hint && item.id === nextToCount ? ' is-hint-target' : ''}`} style={{ left: `${item.x}%`, top: `${item.y}%`, backgroundColor: item.color }} onClick={() => onToggle(item.id)} aria-label={`${item.id + 1}번째 사물${selected.has(item.id) ? ' 선택됨' : ''}`} />)}
    </div>
    <div className="learning-number-options" aria-label="개수 선택">
      {problem.options.map(value => <button key={value} type="button" className="learning-choice learning-choice--number" onClick={() => onAnswer(value)}>{value}</button>)}
    </div>
  </div>;
}

function NumberGame({ problem, onAnswer, hint }: { problem: NumberProblem; onAnswer: (value: number) => void; hint: boolean }) {
  const prompt = problem.kind === 'MISSING' ? `${problem.left}  ·  ?  ·  ${problem.right}` : problem.kind === 'COMPARE' ? `${problem.left}과 ${problem.right} 중 더 큰 수` : `${problem.left} ${problem.operator} ${problem.right}`;
  return <div className="learning-question learning-question--number">
    <p className="learning-question__prompt">{problem.kind === 'MISSING' ? '빠진 숫자를 찾아요.' : problem.kind === 'COMPARE' ? '더 큰 수를 찾아요.' : '그림을 보고 계산해 봐요.'}</p>
    <div className="number-equation" aria-label={prompt}>
      {problem.kind === 'ADD' || problem.kind === 'SUBTRACT' || problem.kind === 'MIXED' ? <><span className="number-counters">{'●'.repeat(problem.left)}</span><b>{problem.operator}</b><span className="number-counters">{'●'.repeat(problem.right)}</span><b>=</b><strong>?</strong></> : <><strong>{problem.left}</strong><b>{problem.kind === 'MISSING' ? ' ? ' : '  또는  '}</b><strong>{problem.right}</strong></>}
    </div>
    {hint && <p className="learning-hint">힌트: {problem.kind === 'COMPARE' ? '두 숫자를 하나씩 살펴보고 더 큰 쪽을 찾아요.' : problem.kind === 'MISSING' ? '숫자 순서를 왼쪽에서 오른쪽으로 따라가 봐요.' : '그림의 수량을 하나씩 짚으며 계산해 봐요.'}</p>}
    <div className="learning-number-options">{problem.options.map(value => <button key={value} type="button" className="learning-choice learning-choice--number" onClick={() => onAnswer(value)}>{value}</button>)}</div>
  </div>;
}

function PatternGame({ problem, onAnswer, hint }: { problem: PatternProblem; onAnswer: (value: PatternToken | PatternToken[]) => void; hint: boolean }) {
  const [selectedAnswers, setSelectedAnswers] = useState<PatternToken[]>([]);
  const repeatUnitLength = problem.level === 1 ? 1 : problem.level === 2 || problem.level === 5 ? 2 : 3;
  let blankIndex = 0;
  const colorValues = { coral: '#e88978', sky: '#6fa8cf', leaf: '#72ad82' } as const;
  return <div className="learning-question learning-question--pattern">
    <p className="learning-question__prompt">{problem.blankCount > 1 ? `${problem.blankCount}개의 빈칸을 차례로 채워요.` : '그림의 약속을 보고 빈칸을 채워요.'}</p>
    <div className="pattern-sequence" aria-label="패턴 순서">{problem.sequence.map((token, index) => {
      if (token === null) {
        const selected = selectedAnswers[blankIndex++];
        const parts = selected ? patternTokenParts(selected) : null;
        return <span key={`blank-${index}`} className="is-blank" style={parts?.color ? { color: colorValues[parts.color] } : undefined}>{parts?.shape ?? '?'}</span>;
      }
      const parts = patternTokenParts(token);
      return <span key={`${token}-${index}`} className={hint && index < repeatUnitLength ? 'is-hint-target' : ''} style={parts.color ? { color: colorValues[parts.color] } : undefined}>{parts.shape}</span>;
    })}</div>
    {hint && <p className="learning-hint">힌트: 빈칸 바로 앞의 그림 묶음과 앞쪽 묶음을 비교해 봐요.</p>}
    <div className="learning-choice-grid learning-choice-grid--pattern">{problem.options.map(token => { const parts = patternTokenParts(token); return <button key={token} type="button" className="learning-choice learning-choice--pattern" onClick={() => {
      if (problem.blankCount === 1) onAnswer(token);
      else {
        const next = [...selectedAnswers, token];
        if (next.length >= problem.blankCount) onAnswer(next);
        else setSelectedAnswers(next);
      }
    }} aria-label={patternTokenLabel(token)} style={parts.color ? { color: colorValues[parts.color] } : undefined}>{parts.shape}</button>; })}</div>
  </div>;
}

/** One unrecorded, activity-specific practice item used before formal play. */
export function LearningTutorialPractice({ gameId, onComplete, onSkip, disabled = false }: {
  gameId: LearningGameId;
  onComplete: () => void;
  onSkip: () => void;
  disabled?: boolean;
}) {
  const problem = useMemo(() => problemFor(gameId, 1, 0), [gameId]);
  const [selectedItems, setSelectedItems] = useState<Set<number>>(new Set());
  const [feedback, setFeedback] = useState<'retry' | 'success' | null>(null);
  const [hint, setHint] = useState(false);
  const answer = (correct: boolean) => setFeedback(correct ? 'success' : 'retry');
  if (gameId === 'MUK_JJI_PPA') return <MukMatch practice onComplete={onComplete} disabled={disabled} onExit={onSkip} />;

  return <div className="daily-guidance__trial" aria-label={`${gameTitles[gameId].title} 체험 연습`}>
    <div className="daily-guidance__trial-heading">
      <PikiCharacter expression={feedback === 'success' ? 'successHappy' : 'curious'} size="medium" />
      <h2>{gameTitles[gameId].title} 해보기</h2>
    </div>
    {feedback === 'success'
      ? <p className="daily-guidance__trial-result" role="status">잘 해봤어요!</p>
      : <>
        <fieldset className="daily-guidance__trial-input" disabled={disabled}>
          {gameId === 'COUNTING' && <CountingGame problem={problem as CountingProblem} selected={selectedItems}
            onToggle={id => setSelectedItems(current => {
              const next = new Set(current);
              if (next.has(id)) next.delete(id); else next.add(id);
              return next;
            })} onAnswer={value => answer(isCountingAnswer(problem as CountingProblem, value))} hint={hint} />}
          {gameId === 'NUMBER' && <NumberGame problem={problem as NumberProblem}
            onAnswer={value => answer(isNumberAnswer(problem as NumberProblem, value))} hint={hint} />}
          {gameId === 'PATTERN' && <PatternGame problem={problem as PatternProblem}
            onAnswer={value => answer(isPatternAnswer(problem as PatternProblem, value))} hint={hint} />}
        </fieldset>
        {feedback === 'retry' && <p className="daily-guidance__trial-result" role="status">괜찮아요. 다시 살펴봐요.</p>}
        <button type="button" className="text-action daily-guidance__trial-help" disabled={disabled}
          onClick={() => setHint(value => !value)}>{hint ? '힌트 닫기' : '도움 보기'}</button>
      </>}
    <div className="daily-guidance__actions">
      {feedback === 'success'
        ? <button type="button" className="primary" onClick={onComplete} disabled={disabled}>놀이 시작</button>
        : <button type="button" onClick={onSkip} disabled={disabled}>나중에</button>}
    </div>
  </div>;
}

export function LearningGames({ gameId, onBack, onNextActivity }: LearningGamesProps) {
  const game = gameTitles[gameId];
  const [planned] = useState(() => Boolean(institutionPlanLink(readInstitutionPlay())));
  const [planError, setPlanError] = useState('');
  const [officialProgress, setOfficialProgress] = useState<ParticipantPlanItem['roundProgress']>();
  const [nextPending, setNextPending] = useState(false);
  const [planCompleted, setPlanCompleted] = useState(false);
  const [matchOpen, setMatchOpen] = useState(false);
  const [progress, setProgress] = useState<LearningProgress>(() => readLearningProgress(gameId));
  const [problem, setProblem] = useState<LearningProblem | null>(() => planned ? null : problemFor(gameId, progress.currentLevel, progress.currentProblemIndex));
  const [selectedItems, setSelectedItems] = useState<Set<number>>(new Set());
  const [feedback, setFeedback] = useState<{ correct: boolean; message: string } | null>(null);
  const [hint, setHint] = useState(false);
  const [hintEmphasized, setHintEmphasized] = useState(false);
  const [helpReviewDue, setHelpReviewDue] = useState(false);
  const [answerRevealSuggested, setAnswerRevealSuggested] = useState(false);
  const [answerRevealed, setAnswerRevealed] = useState(false);
  const [supportPending, setSupportPending] = useState(false);
  const [personalBaselineMs, setPersonalBaselineMs] = useState<number | null>(null);
  const [touchEvents, setTouchEvents] = useState(0);
  const answerLock = useRef(false);
  const problemAttemptIndex = useRef(0);
  const plannedRound = useRef(1);
  const plannedRoundId = useRef<string | null>(null);
  const roundHadHint = useRef(false);
  const roundClock = useRef<{ roundId: string; elapsedMs: number; startedAt: number | null; emphasized: boolean;
    reviewDue: boolean; emphasisPending: boolean; reviewPending: boolean;
    emphasisAttempted: boolean; reviewAttempted: boolean } | null>(null);
  const supportPaused = useRef(false);
  const timing = useRef<{ startedAt: number | null; valid: boolean; elapsedMs: number }>({ startedAt: null, valid: false, elapsedMs: 0 });
  const supportActionRef = useRef<(kind: PlannedSupportKind) => Promise<void>>(async () => undefined);

  const readAttemptElapsedMs = () => {
    const current = timing.current;
    const live = current.valid && current.startedAt !== null && !document.hidden
      ? Math.max(0, performance.now() - current.startedAt) : 0;
    return Math.min(2147483647, Math.max(0, Math.round(current.elapsedMs + live)));
  };
  const readRoundElapsedMs = () => {
    const current = roundClock.current;
    if (!current) return undefined;
    const live = !supportPaused.current && !answerLock.current && current.startedAt !== null && !document.hidden
      ? Math.max(0, performance.now() - current.startedAt) : 0;
    return Math.min(2147483647, Math.max(0, Math.round(current.elapsedMs + live)));
  };
  const pauseAttemptClock = () => {
    const current = timing.current;
    if (current.valid && current.startedAt !== null && !document.hidden) {
      current.elapsedMs += Math.max(0, performance.now() - current.startedAt);
    }
    current.startedAt = null;
    current.valid = current.elapsedMs > 0;
  };

  useEffect(() => {
    const next = readLearningProgress(gameId);
    setProgress(next);
    if (planned) {
      let active = true;
      setProblem(null);
      setPlanCompleted(false);
      setPlanError('');
      void learningRecordingService.preparePlannedActivity(gameId).then(async first => {
        if ('completed' in first) {
          if (active) setPlanCompleted(true);
          return;
        }
        const handoff = readInstitutionPlay();
        if (!handoff?.planItemId) throw new Error('PLAN_HANDOFF_MISSING');
        const plan = await readParticipantDailyPlan(handoff);
        const item = plan.items.find(value => value.id === handoff.planItemId);
        if (!item) throw new Error('PLAN_ITEM_UNAVAILABLE');
        if (!active) return;
        setOfficialProgress(item.roundProgress);
        if (item.status === 'completed' && item.roundProgress?.remaining === 0) {
          setPlanCompleted(true);
          return;
        }
        const latest = item.currentProblem;
        const ordinal = latest?.ordinal ?? first.round_ordinal;
        const level = latest?.level ?? first.level;
        const index = latest?.problemIndex ?? first.problem_index;
        const roundId = latest?.roundId ?? first.round_id;
        const baseline = latest?.personalTimeBaselineMs ?? first.personal_time_baseline_ms ?? null;
        const helpState = latest?.helpState ?? first.helpState;
        // These planned problems close on success. On a restored open problem
        // its prior scored attempts are the server-confirmed valid misses.
        problemAttemptIndex.current = helpState?.consecutiveValidErrors ?? 0;
        plannedRound.current = ordinal;
        plannedRoundId.current = roundId;
        roundClock.current = { roundId, elapsedMs: helpState?.activeElapsedMs ?? 0, startedAt: null,
          emphasized: helpState?.hintEmphasisDue ?? false, reviewDue: helpState?.helpReviewDue ?? false,
          emphasisPending: false, reviewPending: false, emphasisAttempted: false, reviewAttempted: false };
        setPersonalBaselineMs(baseline);
        setHintEmphasized(helpState?.hintEmphasisDue ?? false);
        setHelpReviewDue(helpState?.helpReviewDue ?? false);
        setAnswerRevealSuggested(helpState?.answerRevealSuggested ?? false);
        setAnswerRevealed(helpState?.answerRevealed ?? false);
        setHint(helpState?.hintOpen ?? false);
        roundHadHint.current = helpState?.actualHintShown ?? false;
        setProgress(current => ({ ...current, currentLevel: level, currentProblemIndex: index }));
        setProblem(problemFor(gameId, level, index));
      }).catch(() => { if (active) setPlanError('놀이를 준비하지 못했어요. 교사 화면에서 다시 시작해 주세요.'); });
      return () => { active = false; };
    }
    setProblem(problemFor(gameId, next.currentLevel, next.currentProblemIndex));
    answerLock.current = false;
    problemAttemptIndex.current = 0;
    saveLearningProgress(next);
  }, [gameId, planned]);

  useEffect(() => {
    if (!problem) return undefined;
    timing.current = { startedAt: document.hidden ? null : performance.now(), valid: !document.hidden, elapsedMs: 0 };
    const onVisibilityChange = () => {
      if (document.hidden) pauseAttemptClock();
      else if (!answerLock.current && !supportPaused.current) {
        timing.current.startedAt = performance.now();
        timing.current.valid = true;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => { document.removeEventListener('visibilitychange', onVisibilityChange); };
  }, [problem]);

  useEffect(() => {
    return () => {
      if (!planned) learningRecordingService.close(gameId);
    };
  }, [gameId, planned]);

  useEffect(() => {
    const roundId = plannedRoundId.current;
    if (!planned || !problem || !roundId) return undefined;
    const clock = roundClock.current;
    if (!clock || clock.roundId !== roundId) return undefined;
    const hasBaseline = personalBaselineMs !== null && Number.isFinite(personalBaselineMs) && personalBaselineMs > 0;
    const threshold = hasBaseline ? personalBaselineMs * 1.5 : Number.POSITIVE_INFINITY;
    const reviewThreshold = hasBaseline ? personalBaselineMs * 2 : Number.POSITIVE_INFINITY;
    const tick = () => {
      const now = performance.now();
      if (document.hidden || answerLock.current || supportPaused.current) {
        if (clock.startedAt !== null) clock.elapsedMs += Math.max(0, now - clock.startedAt);
        clock.startedAt = null;
        return;
      }
      if (clock.startedAt === null) clock.startedAt = now;
      clock.elapsedMs += Math.max(0, now - clock.startedAt);
      clock.startedAt = now;
      if (!clock.emphasized && !clock.emphasisAttempted && !clock.emphasisPending && clock.elapsedMs >= threshold && !hint) {
        clock.emphasisPending = true;
        clock.emphasisAttempted = true;
        void supportActionRef.current('time_help_emphasis').finally(() => { clock.emphasisPending = false; });
      }
      if (!clock.reviewDue && !clock.reviewAttempted && !clock.reviewPending && clock.elapsedMs >= reviewThreshold) {
        clock.reviewPending = true;
        clock.reviewAttempted = true;
        void supportActionRef.current('time_help_prompt').finally(() => { clock.reviewPending = false; });
      }
    };
    const timer = window.setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    tick();
    return () => {
      tick();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [planned, problem, personalBaselineMs, hint]);

  const nextLevelAvailable = useMemo(() => suggestNextLevel(progress) && progress.currentLevel < game.levels.length, [game.levels.length, progress]);

  const refreshServerHelpState = async (roundId: string) => {
    if (!planned) return;
    try {
      await learningRecordingService.flush(true);
      const handoff = readInstitutionPlay();
      if (!handoff) return;
      const plan = await readParticipantDailyPlan(handoff);
      const item = plan.items.find(value => value.id === handoff.planItemId);
      const state = item?.currentProblem;
      if (!state || state.roundId !== roundId) return;
      if (roundClock.current?.roundId === roundId) {
        roundClock.current.elapsedMs = Math.max(roundClock.current.elapsedMs, state.helpState?.activeElapsedMs ?? 0);
        roundClock.current.emphasized = state.helpState?.hintEmphasisDue ?? false;
        roundClock.current.reviewDue = state.helpState?.helpReviewDue ?? false;
      }
      setHintEmphasized(state.helpState?.hintEmphasisDue ?? false);
      setHelpReviewDue(state.helpState?.helpReviewDue ?? false);
      setHint(state.helpState?.hintOpen ?? false);
      setAnswerRevealSuggested(state.helpState?.answerRevealSuggested ?? false);
      setAnswerRevealed(state.helpState?.answerRevealed ?? false);
      roundHadHint.current = state.helpState?.actualHintShown ?? roundHadHint.current;
    } catch { /* Keep the current confirmed problem and local help controls on transient read failure. */ }
  };
  const performSupportAction = async (kind: PlannedSupportKind) => {
    const roundId = plannedRoundId.current;
    if (!planned || !roundId || feedback || supportPending) return;
    const elapsed = readRoundElapsedMs();
    const clock = roundClock.current;
    if (clock?.roundId === roundId && elapsed !== undefined) clock.elapsedMs = elapsed;
    if (clock?.roundId === roundId) clock.startedAt = null;
    supportPaused.current = true;
    pauseAttemptClock();
    answerLock.current = true;
    setSupportPending(true);
    try {
      await learningRecordingService.recordPlannedSupport(gameId, roundId, kind, elapsed);
      if (kind === 'hint_shown') {
        roundHadHint.current = true;
        setHint(true);
      } else if (kind === 'hint_closed') {
        setHint(false);
      } else if (kind === 'answer_revealed') {
        roundHadHint.current = true;
        setAnswerRevealed(true);
        setAnswerRevealSuggested(false);
        setHint(true);
      } else if (kind === 'time_help_emphasis') {
        if (clock?.roundId === roundId) clock.emphasized = true;
        setHintEmphasized(true);
      } else {
        if (clock?.roundId === roundId) clock.reviewDue = true;
        setHelpReviewDue(true);
      }
      await refreshServerHelpState(roundId);
      setPlanError('');
    } catch {
      setPlanError('도움 상태를 저장하지 못했어요. 연결을 확인한 뒤 다시 눌러 주세요.');
    } finally {
      supportPaused.current = false;
      if (!feedback) {
        answerLock.current = false;
        if (!document.hidden) {
          timing.current.startedAt = performance.now();
          timing.current.valid = true;
          if (clock?.roundId === roundId) clock.startedAt = performance.now();
        }
      }
      setSupportPending(false);
    }
  };
  supportActionRef.current = performSupportAction;
  const allowMatch = gameId === 'MUK_JJI_PPA' && !planned && !readInstitutionPlay();
  if (allowMatch && matchOpen) return <section className="learning-games" aria-label="묵찌빠 실전">
    <MukMatch practice={false} onExit={() => {
      learningRecordingService.close(gameId);
      setMatchOpen(false);
    }} />
    <div className="learning-games__footer"><button type="button" className="secondary-action" onClick={onBack}>놀이 고르기로</button></div>
  </section>;
  if (planned && planCompleted) return <section className="learning-games" aria-live="polite">
    <PikiCharacter expression="basicGreeting" size="large" />
    <h2>오늘의 놀이를 모두 마쳤어요!</h2>
    <p>함께 놀아 줘서 고마워요.</p>
    <button type="button" className="primary" onClick={onBack}>놀이 마치기</button>
  </section>;
  if (!problem) return <section className="learning-games" aria-live="polite">
    <PikiCharacter expression="curious" size="medium" />
    <p>{planError || '오늘의 놀이를 준비하고 있어요.'}</p>
    {planError && <button type="button" className="secondary-action" onClick={onBack}>뒤로 가기</button>}
  </section>;
  const recordAnswer = (
    correct: boolean,
    message: string,
    selectedAnswer: string | number | string[],
  ) => {
    if (feedback || answerLock.current) return;
    const attemptElapsedMs = timing.current.valid ? readAttemptElapsedMs() : undefined;
    const roundActiveElapsedMs = planned ? readRoundElapsedMs() : undefined;
    answerLock.current = true;
    pauseAttemptClock();
    if (roundClock.current) roundClock.current.startedAt = null;
    void audioManager.play(correct ? 'success' : 'retryGentle');
    problemAttemptIndex.current += 1;
    if (!planned) {
      const next = updateLearningProgress(progress, {
        ruleId: problem.ruleId,
        correct,
        usedHint: hint || roundHadHint.current,
        touchEvents,
        problem: { id: problem.id, level: problem.level, ruleId: problem.ruleId },
      });
      setProgress(next);
      saveLearningProgress(next);
    }

    learningRecordingService.record(gameId, {
      problemId: problem.id,
      level: problem.level,
      roundIndex: planned ? plannedRound.current : progress.currentProblemIndex + 1,
      attemptIndex: problemAttemptIndex.current,
      ruleId: problem.ruleId,
      correct,
      usedHint: hint || roundHadHint.current,
      helpStage: answerRevealed ? 'answer_revealed' : (hint || roundHadHint.current) ? 'hint' : undefined,
      touchEvents,
      selectedAnswer,
      ...(attemptElapsedMs !== undefined ? { durationMs: attemptElapsedMs } : {}),
      ...(roundActiveElapsedMs !== undefined ? { roundActiveElapsedMs } : {}),
    });

    setFeedback({ correct, message });
    if (planned && plannedRoundId.current) void refreshServerHelpState(plannedRoundId.current);
  };

  const answerMuk = (choice: Gesture) => {
    const correct = judgeMukProblem(problem as MukProblem, choice);
    recordAnswer(correct, planned && !correct ? '괜찮아요. 다시 천천히 해 봐요.' : `다음에는 ${gestureName(correctMukChoice(problem as MukProblem))}도 살펴봐요.`, choice);
  };
  const answerCounting = (value: number) => {
    const counting = problem as CountingProblem;
    const correct = isCountingAnswer(counting, value);
    recordAnswer(correct, planned && !correct ? '괜찮아요. 사물을 다시 하나씩 살펴봐요.' : `${counting.target}개의 사물을 찾았어요. 다시 세어도 괜찮아요.`, value);
  };
  const answerNumber = (value: number) => {
    const number = problem as NumberProblem;
    const correct = isNumberAnswer(number, value);
    recordAnswer(correct, planned && !correct ? '괜찮아요. 그림과 숫자를 다시 살펴봐요.' : `정답은 ${number.answer}이에요. 숫자와 그림을 함께 봤어요.`, value);
  };
  const answerPattern = (value: PatternToken | PatternToken[]) => {
    const pattern = problem as PatternProblem;
    const answerLabel = pattern.answers.map(patternTokenLabel).join(' → ');
    const correct = isPatternAnswer(pattern, value);
    recordAnswer(correct, planned && !correct ? '괜찮아요. 그림의 순서를 다시 살펴봐요.' : `다음 그림은 ${answerLabel}이에요.`, value);
  };

  const nextProblem = async () => {
    if (planned && feedback?.correct) {
      if (nextPending) return;
      setNextPending(true);
      setPlanError('');
      try {
        if (!(await learningRecordingService.flush(true))) throw new Error('PLAN_EVENTS_NOT_CONFIRMED');
        const handoff = readInstitutionPlay();
        if (!handoff?.planItemId) throw new Error('PLAN_HANDOFF_MISSING');
        const plan = await readParticipantDailyPlan(handoff);
        const item = plan.items.find(value => value.id === handoff.planItemId);
        setOfficialProgress(item?.roundProgress);
        if (item?.status === 'completed' && item.roundProgress?.remaining === 0) {
          const result = await learningRecordingService.handoffCompletedPlan(gameId);
          if (result.nextItem) {
            if (['rock-paper-scissors', 'imagination-expression'].includes(result.nextItem.activitySlug)) {
              onNextActivity?.(null);
              return;
            }
            const nextGame = ({ 'muk-jji-ppa': 'MUK_JJI_PPA', 'finger-count': 'COUNTING',
              'number-play': 'NUMBER', 'pattern-order': 'PATTERN' } as const)[result.nextItem.activitySlug as
                'muk-jji-ppa' | 'finger-count' | 'number-play' | 'pattern-order'];
            if (!nextGame) throw new Error('NEXT_ACTIVITY_NOT_SUPPORTED');
            onNextActivity?.(nextGame);
          } else setPlanCompleted(true);
          return;
        }
        const next = item?.currentProblem;
        if (!next || next.ordinal !== plannedRound.current + 1) throw new Error('NEXT_PROBLEM_NOT_CONFIRMED');
        const generated = problemFor(gameId, next.level, next.problemIndex);
        plannedRound.current = next.ordinal;
        plannedRoundId.current = next.roundId;
        roundClock.current = { roundId: next.roundId, elapsedMs: next.helpState?.activeElapsedMs ?? 0, startedAt: null,
          emphasized: next.helpState?.hintEmphasisDue ?? false, reviewDue: next.helpState?.helpReviewDue ?? false,
          emphasisPending: false, reviewPending: false, emphasisAttempted: false, reviewAttempted: false };
        setPersonalBaselineMs(next.personalTimeBaselineMs ?? null);
        setHintEmphasized(next.helpState?.hintEmphasisDue ?? false);
        setHelpReviewDue(next.helpState?.helpReviewDue ?? false);
        setAnswerRevealSuggested(next.helpState?.answerRevealSuggested ?? false);
        setAnswerRevealed(next.helpState?.answerRevealed ?? false);
        setHint(next.helpState?.hintOpen ?? false);
        roundHadHint.current = next.helpState?.actualHintShown ?? false;
        setProgress(current => ({ ...current, currentLevel: next.level, currentProblemIndex: next.problemIndex }));
        setProblem(generated);
        problemAttemptIndex.current = 0;
        setSelectedItems(new Set()); setFeedback(null); answerLock.current = false; setTouchEvents(0);
      } catch {
        setPlanError('다음 놀이를 준비하지 못했어요. 잠시 후 다시 눌러 주세요.');
      } finally { setNextPending(false); }
      return;
    }
    if (planned) {
      // Retry the exact server-confirmed problem in the same logical round.
      setSelectedItems(new Set());
      setFeedback(null);
      answerLock.current = false;
      setTouchEvents(0);
      // duration_ms is this attempt's active problem interval, not the
      // cumulative logical-round duration. A hidden tab stays unmeasured.
      timing.current = { startedAt: document.hidden ? null : performance.now(), valid: !document.hidden, elapsedMs: 0 };
      return;
    }
    const nextProblemValue = problemFor(gameId, progress.currentLevel, progress.currentProblemIndex);
    if (nextProblemValue.id !== problem.id) {
      problemAttemptIndex.current = 0;
      roundHadHint.current = false;
    }
    setProblem(nextProblemValue);
    setSelectedItems(new Set());
    setFeedback(null);
    answerLock.current = false;
    setHint(false);
    setTouchEvents(0);
  };
  const selectLevel = (level: number) => {
    if (planned) return;
    const next = chooseLearningLevel(progress, level);
    setProgress(next);
    saveLearningProgress(next);
    setProblem(problemFor(gameId, next.currentLevel, next.currentProblemIndex));
    setSelectedItems(new Set());
    roundHadHint.current = false;
    setFeedback(null);
    answerLock.current = false;
    problemAttemptIndex.current = 0;
    setHint(false);
    setTouchEvents(0);
  };
  const selectItem = (id: number) => {
    setSelectedItems(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    setTouchEvents(value => value + 1);
  };

  return <section className="learning-games" aria-labelledby="learning-games-title">
    <header className="learning-games__heading">
      <span className="learning-games__eyebrow">천천히 찾아도 괜찮아요</span>
      <h2 id="learning-games-title">{game.title}</h2>
      {allowMatch ? <button type="button" className="primary muk-match-launch" onClick={() => {
        learningRecordingService.close(gameId);
        setMatchOpen(true);
      }}>피키와 한 판!</button> : <p>{game.subtitle}</p>}
      {allowMatch && <strong>규칙 연습</strong>}
      <div className="learning-progress-summary"><span>{progress.currentLevel}단계 · {progress.currentProblemIndex + 1}번째 놀이</span>{planned && officialProgress ? <span>완료 {officialProgress.completed}/{officialProgress.confirmed}</span> : !planned && <span>혼자 찾아낸 답 {progress.correct}개</span>}</div>
    </header>
    {!planned && <LevelPicker config={game.levels} currentLevel={progress.currentLevel} onSelect={selectLevel} />}
    <div className="learning-games__tools"><button type="button" disabled={supportPending || Boolean(feedback)} className={`text-action${hintEmphasized && !hint ? ' is-help-suggested' : ''}`} onClick={() => {
      if (planned) void performSupportAction(hint ? 'hint_closed' : 'hint_shown');
      else { const opening = !hint; if (opening) roundHadHint.current = true; setHint(opening); }
    }}>{hint ? '힌트 닫기' : '도움 보기'}</button><span>노래가 끝나도 놀이는 계속돼요.</span></div>
    {planned && helpReviewDue && !hint && !feedback && <p className="learning-hint" role="status">도움이 더 필요하면 눌러도 괜찮아요.</p>}
    {answerRevealSuggested && !answerRevealed && !feedback && <button type="button" disabled={supportPending} className="learning-answer-guide-button" onClick={() => {
      if (planned) void performSupportAction('answer_revealed');
    }}>{'정답과 방법 보기'}</button>}
    {answerRevealed && !feedback && <p className="learning-hint learning-answer-guide" role="status">{answerGuide(problem)} 이제 직접 골라 볼까요?</p>}
    {!feedback && <fieldset disabled={supportPending} aria-busy={supportPending} style={{ display: 'contents' }}>
      {gameId === 'MUK_JJI_PPA' && <MukGame problem={problem as MukProblem} onAnswer={answerMuk} hint={hint} />}
      {gameId === 'COUNTING' && <CountingGame problem={problem as CountingProblem} selected={selectedItems} onToggle={selectItem} onAnswer={answerCounting} hint={hint} />}
      {gameId === 'NUMBER' && <NumberGame problem={problem as NumberProblem} onAnswer={answerNumber} hint={hint} />}
      {gameId === 'PATTERN' && <PatternGame key={problem.id} problem={problem as PatternProblem} onAnswer={answerPattern} hint={hint} />}
    </fieldset>}
    {feedback && <LearningFeedback message={feedback.message} correct={feedback.correct} onNext={nextProblem} nextLevelAvailable={!planned && nextLevelAvailable} onNextLevel={() => selectLevel(progress.currentLevel + 1)} />}
    {planned && planError && <p role="alert">{planError}</p>}
    <div className="learning-games__footer"><button type="button" className="secondary-action" onClick={onBack}>놀이 고르기로</button></div>
  </section>;
}
