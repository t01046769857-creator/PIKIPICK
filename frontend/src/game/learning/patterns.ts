import type { LearningLevelConfig } from './types';

export type PatternSymbol = '●' | '■' | '▲' | '★';
export type PatternColor = 'coral' | 'sky' | 'leaf';
export type PatternToken = PatternSymbol | `${PatternColor}|${PatternSymbol}`;
export type PatternCell = PatternToken | null;

export interface PatternProblem {
  id: string;
  level: number;
  ruleId: string;
  sequence: PatternCell[];
  answer: PatternToken;
  answers: PatternToken[];
  options: PatternToken[];
  blankCount: number;
}

export const patternLevels: readonly LearningLevelConfig[] = [
  { id: 1, title: '같은 그림 찾기', ruleId: 'pattern-match', warmup: true },
  { id: 2, title: 'AB 반복', ruleId: 'pattern-ab' },
  { id: 3, title: 'AAB·ABB·ABC', ruleId: 'pattern-abc' },
  { id: 4, title: '색과 모양 순서', ruleId: 'pattern-complex' },
  { id: 5, title: '빈칸 여러 개 채우기', ruleId: 'pattern-memory' },
];

const symbols: readonly PatternSymbol[] = ['●', '■', '▲'];

function uniqueOptions(answer: PatternToken, candidates: PatternToken[]): PatternToken[] {
  return [...new Set([answer, ...candidates])].slice(0, 4);
}

export function patternTokenParts(token: PatternToken): { shape: PatternSymbol; color?: PatternColor } {
  const [color, shape] = token.includes('|') ? token.split('|') : [undefined, token];
  return { shape: shape as PatternSymbol, color: color as PatternColor | undefined };
}

export function patternTokenLabel(token: PatternToken): string {
  const { shape, color } = patternTokenParts(token);
  const shapeLabel: Record<PatternSymbol, string> = { '●': '동그라미', '■': '네모', '▲': '세모', '★': '별' };
  const colorLabel: Record<PatternColor, string> = { coral: '분홍', sky: '파랑', leaf: '초록' };
  return color ? `${colorLabel[color]} ${shapeLabel[shape]}` : shapeLabel[shape];
}

export function createPatternProblem(level: number, index: number): PatternProblem {
  const first = symbols[index % 3];
  const second = symbols[(index + 1) % 3];
  const third = symbols[(index + 2) % 3];
  let sequence: PatternCell[];
  let answers: PatternToken[];

  if (level === 1) {
    sequence = [first, first, null];
    answers = [first];
  } else if (level === 2) {
    sequence = [first, second, first, second, null];
    answers = [first];
  } else if (level === 3) {
    const variant = index % 3;
    if (variant === 0) {
      sequence = [first, first, second, first, first, second, null];
      answers = [first];
    } else if (variant === 1) {
      sequence = [first, second, second, first, second, null];
      answers = [second];
    } else {
      sequence = [first, second, third, first, second, null];
      answers = [third];
    }
  } else if (level === 4) {
    const complexFirst: PatternToken = `coral|${first}`;
    const complexSecond: PatternToken = `sky|${second}`;
    const complexThird: PatternToken = `leaf|${third}`;
    sequence = [complexFirst, complexSecond, complexThird, complexFirst, complexSecond, null];
    answers = [complexThird];
  } else {
    sequence = [first, second, null, second, first, null];
    answers = [first, second];
  }

  const answer = answers[0];
  const options = level === 4
    ? uniqueOptions(answer, [`coral|${first}`, `sky|${second}`, `leaf|${third}`])
    : uniqueOptions(answer, [first, second, third, `coral|${first}`, `sky|${second}`, `leaf|${third}`]);
  return { id: `pattern-${level}-${index}`, level, ruleId: patternLevels[Math.min(level, patternLevels.length) - 1].ruleId,
    sequence, answer, answers, options, blankCount: answers.length };
}

export function isPatternAnswer(problem: PatternProblem, value: PatternToken | PatternToken[]): boolean {
  if (problem.blankCount === 1) return value === problem.answer;
  return Array.isArray(value) && value.length === problem.answers.length
    && value.every((answer, index) => answer === problem.answers[index]);
}
