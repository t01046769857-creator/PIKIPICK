import { isGameMode, isGesture, judgeRound, nextOpponent } from './rules';
import { isLearningGameId, type LearningGameId } from './learning/types';
import type { AdvanceTiming, GameInput, GameMode, Gesture, InputSource, InputTiming, Phase, RoundResult } from './types';

export interface CurrentPlayState {
  phase: Phase;
  mode: GameMode | null;
  learningGameId: LearningGameId | null;
}

export interface CurrentRoundState {
  opponent: Gesture | null;
  result: RoundResult | null;
  roundId: number;
}

export interface CumulativeRecords {
  successCount: number;
  partyCount: number;
  celebrationId: number;
}

export interface GameState extends CurrentPlayState, CurrentRoundState, CumulativeRecords {
  inputSequence: number;
  advanceSequence: number;
  lastInputTiming: InputTiming | null;
  lastAdvanceTiming: AdvanceTiming | null;
}

export const initialState: GameState = {
  phase: 'START', mode: null, learningGameId: null, opponent: null, result: null, successCount: 0, partyCount: 0, celebrationId: 0, roundId: 0,
  inputSequence: 0, advanceSequence: 0, lastInputTiming: null, lastAdvanceTiming: null,
};

export type GameAction =
  | { type: 'NAVIGATE'; phase: 'START' | 'ACTIVITY_SELECT' | 'IMAGINATION_EXPRESSION' | 'LEARNING_PLAY' | 'MODE_SELECT' | 'RULE_PRACTICE' | 'RECORDS' | 'SECRET_LAND' | 'BADGE_COLLECTION' }
  | { type: 'OPEN_LEARNING_GAME'; gameId: LearningGameId }
  | { type: 'RESTORE_SCREEN'; screen: Pick<GameState, 'phase' | 'mode' | 'learningGameId' | 'opponent' | 'result'> }
  | { type: 'BEGIN' }
  | { type: 'OPEN_IMAGINATION_EXPRESSION' }
  | { type: 'OPEN_RPS_MODE_SELECT' }
  | { type: 'SELECT_MODE'; mode: GameMode }
  | { type: 'OPEN_RULE_PRACTICE' }
  | { type: 'TO_INSTRUCTION' }
  | { type: 'TO_READY' }
  | { type: 'START_ROUND' }
  | { type: 'FINISH_INSTRUCTION' }
  | { type: 'SUBMIT_INPUT'; input: GameInput; requestedAt?: number }
  | { type: 'NEXT_ROUND'; requestedAt?: number }
  | { type: 'RETRY_ROUND'; requestedAt?: number }
  | { type: 'CHOOSE_ANOTHER_MODE' }
  | { type: 'CLEAR_RECORDS' }
  | { type: 'RESTART' };

const isInputSource = (value: unknown): value is InputSource => value === 'BUTTON' || value === 'AI';

function advanceTiming(state: GameState, requestedAt: number | undefined, kind: AdvanceTiming['kind']): Pick<GameState, 'advanceSequence' | 'lastAdvanceTiming'> {
  const id = state.advanceSequence + 1;
  return { advanceSequence: id, lastAdvanceTiming: typeof requestedAt === 'number' ? { id, startedAt: requestedAt, kind } : null };
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'NAVIGATE':
      return { ...state, phase: action.phase, mode: null, learningGameId: action.phase === 'LEARNING_PLAY' ? state.learningGameId : null, opponent: null, result: null, lastInputTiming: null, lastAdvanceTiming: null };
    case 'OPEN_LEARNING_GAME':
      return (state.phase === 'ACTIVITY_SELECT' || state.phase === 'LEARNING_PLAY') && isLearningGameId(action.gameId)
        ? { ...state, phase: 'LEARNING_PLAY', learningGameId: action.gameId, mode: null, opponent: null, result: null, lastInputTiming: null, lastAdvanceTiming: null }
        : state;
    case 'RESTORE_SCREEN':
      // 화면 이동만 복원하며, 누적 보상은 되돌리지 않는다.
      return { ...state, ...action.screen, lastInputTiming: null, lastAdvanceTiming: null };
    case 'BEGIN':
      return state.phase === 'START' ? { ...state, phase: 'MODE_SELECT' } : state;
    case 'OPEN_IMAGINATION_EXPRESSION':
      return state.phase === 'ACTIVITY_SELECT'
        ? { ...state, phase: 'IMAGINATION_EXPRESSION', learningGameId: null, mode: null, opponent: null, result: null, lastInputTiming: null, lastAdvanceTiming: null }
        : state;
    case 'OPEN_RPS_MODE_SELECT':
      return state.phase === 'ACTIVITY_SELECT'
        ? { ...state, phase: 'MODE_SELECT', learningGameId: null, mode: null, opponent: null, result: null, lastInputTiming: null, lastAdvanceTiming: null }
        : state;
    case 'SELECT_MODE':
      return state.phase === 'MODE_SELECT' && isGameMode(action.mode)
        ? { ...state, mode: action.mode, learningGameId: null, phase: 'PLAYING', opponent: nextOpponent(), result: null, roundId: state.roundId + 1, lastInputTiming: null } : state;
    case 'OPEN_RULE_PRACTICE':
      return state.phase === 'MODE_SELECT'
        ? { ...state, phase: 'RULE_PRACTICE', learningGameId: null, mode: null, opponent: null, result: null } : state;
    case 'TO_INSTRUCTION':
      return state.mode && state.phase === 'READY' ? { ...state, phase: 'INSTRUCTION' } : state;
    case 'TO_READY':
      return state.mode && state.phase === 'INSTRUCTION' ? { ...state, phase: 'READY' } : state;
    case 'FINISH_INSTRUCTION':
    case 'START_ROUND':
      return state.mode && state.phase === (action.type === 'FINISH_INSTRUCTION' ? 'INSTRUCTION' : 'READY')
        ? { ...state, phase: 'PLAYING', opponent: nextOpponent(), result: null, roundId: state.roundId + 1, lastInputTiming: null } : state;
    case 'SUBMIT_INPUT': {
      // ★ 결과가 이미 있거나 PLAYING 단계가 아니면 같은 입력을 무시해 성공 기록 중복을 막는다.
      if (state.phase !== 'PLAYING' || state.result || !state.mode || !isGesture(state.opponent) || !isGesture(action.input.gesture) || !isInputSource(action.input.source)) return state;
      const result = judgeRound(state.mode, action.input.gesture, state.opponent);
      const id = state.inputSequence + 1;
      const lastInputTiming = typeof action.requestedAt === 'number'
        ? { id, startedAt: action.requestedAt, decidedAt: performance.now() } : null;
      const successCount = state.successCount + (result.success ? 1 : 0);
      const partyCompleted = result.success && successCount % 5 === 0;
      return {
        ...state,
        phase: 'RESULT',
        result,
        successCount,
        partyCount: state.partyCount + (partyCompleted ? 1 : 0),
        celebrationId: state.celebrationId + (partyCompleted ? 1 : 0),
        inputSequence: id,
        lastInputTiming,
      };
    }
    case 'RETRY_ROUND':
      return state.phase === 'RESULT' && state.result && !state.result.success && state.mode && isGesture(state.opponent)
        ? { ...state, phase: 'PLAYING', result: null, lastInputTiming: null, ...advanceTiming(state, action.requestedAt, 'RETRY') } : state;
    case 'NEXT_ROUND':
      return state.phase === 'RESULT' && state.result?.success && state.mode
        ? { ...state, phase: 'PLAYING', opponent: nextOpponent(), result: null, roundId: state.roundId + 1, lastInputTiming: null, ...advanceTiming(state, action.requestedAt, 'NEXT') } : state;
    case 'CHOOSE_ANOTHER_MODE':
      return state.phase !== 'START' ? { ...state, phase: 'MODE_SELECT', learningGameId: null, mode: null, opponent: null, result: null, lastInputTiming: null } : state;
    case 'CLEAR_RECORDS':
      // 기록 초기화는 이 전용 액션에서만 수행한다. 화면/모드 이동은 누적 기록을 지우지 않는다.
      return { ...state, successCount: 0, partyCount: 0, celebrationId: 0 };
    case 'RESTART':
      // 놀이 흐름만 처음으로 돌리고 아이의 누적 기록은 보존한다.
      return { ...initialState, successCount: state.successCount, partyCount: state.partyCount, celebrationId: state.celebrationId };
  }
}
