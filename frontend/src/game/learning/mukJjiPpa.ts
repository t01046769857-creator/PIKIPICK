import type { Gesture } from '../types';
import type { LearningLevelConfig } from './types';

export type MukPhase = 'RPS' | 'ATTACK' | 'MATCH' | 'DUEL';
export interface MukProblem {
  id: string;
  level: number;
  ruleId: string;
  phase: MukPhase;
  opponent: Gesture;
  attacker: 'CHILD' | 'PIKI';
}

export const mukLevels: readonly LearningLevelConfig[] = [
  { id: 1, title: '이기는 손 찾기', ruleId: 'muk-rps', warmup: true },
  { id: 2, title: '공격권 알아보기', ruleId: 'muk-attack' },
  { id: 3, title: '같은 손이면 승리', ruleId: 'muk-match' },
  { id: 4, title: '대결 연습', ruleId: 'muk-duel' },
];

const gestures: readonly Gesture[] = ['ROCK', 'SCISSORS', 'PAPER'];
const beats: Record<Gesture, Gesture> = { ROCK: 'SCISSORS', SCISSORS: 'PAPER', PAPER: 'ROCK' };
const attackScenarios: readonly [Gesture, Gesture][] = [
  ['ROCK', 'SCISSORS'],
  ['PAPER', 'SCISSORS'],
  ['SCISSORS', 'PAPER'],
  ['ROCK', 'PAPER'],
  ['PAPER', 'ROCK'],
  ['SCISSORS', 'ROCK'],
];

/** 주어진 손을 이기는 손을 반환한다. */
export function winningGestureAgainst(opponent: Gesture): Gesture {
  return gestures.find(gesture => beats[gesture] === opponent) ?? 'PAPER';
}

export function createMukProblem(level: number, index: number): MukProblem {
  const [childGesture, pikiGesture] = attackScenarios[Math.abs(index) % attackScenarios.length];
  const opponent = pikiGesture;
  const phase: MukPhase = level === 1 ? 'RPS' : level === 2 ? 'ATTACK' : level === 3 ? 'MATCH' : 'DUEL';
  const attacker = beats[childGesture] === pikiGesture ? 'CHILD' : 'PIKI';
  return { id: `muk-${level}-${index}`, level, ruleId: mukLevels[Math.min(level, mukLevels.length) - 1].ruleId, phase, opponent, attacker };
}

export function correctMukChoice(problem: MukProblem): Gesture {
  if (problem.phase === 'MATCH' || problem.phase === 'DUEL') {
    // 내가 공격권을 가지면 같은 손으로 승리하고, 피키가 공격권을 가지면
    // 피키의 손을 이겨 공격권을 가져오는 선택을 연습한다.
    return problem.attacker === 'CHILD' ? problem.opponent : winningGestureAgainst(problem.opponent);
  }
  return winningGestureAgainst(problem.opponent);
}

export function judgeMukProblem(problem: MukProblem, choice: Gesture): boolean {
  return choice === correctMukChoice(problem);
}

export function gestureName(gesture: Gesture): string {
  return gesture === 'ROCK' ? '바위' : gesture === 'SCISSORS' ? '가위' : '보';
}

export type MukSide = MukProblem['attacker'];
export interface MukTurn {
  player: Gesture;
  opponent: Gesture;
  attacker: MukSide | null;
  next_attacker: MukSide | null;
  winner: MukSide | null;
  used_hint: boolean;
}

/** No attacker yet means opening rock-paper-scissors. A tie then replays the opening. */
export function playMukTurn(attacker: MukSide | null, player: Gesture, opponent: Gesture, usedHint: boolean): MukTurn {
  const same = player === opponent;
  return {
    attacker, player, opponent, used_hint: usedHint,
    next_attacker: same ? null : beats[player] === opponent ? 'CHILD' : 'PIKI',
    winner: same ? attacker : null,
  };
}
