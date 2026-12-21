import { describe, expect, it } from 'vitest';
import { playMukTurn } from './mukJjiPpa';

describe('묵찌빠 경기', () => {
  it('첫 가위바위보 무승부는 승자 없이 다시 시작한다', () => {
    expect(playMukTurn(null, 'ROCK', 'ROCK', false)).toMatchObject({ winner: null, next_attacker: null });
  });
  it('서로 다른 손으로 선공을 정하고 유지하거나 넘긴다', () => {
    const opening = playMukTurn(null, 'ROCK', 'SCISSORS', false);
    expect(opening.next_attacker).toBe('CHILD');
    const keep = playMukTurn(opening.next_attacker, 'SCISSORS', 'PAPER', false);
    expect(keep.next_attacker).toBe('CHILD');
    const flip = playMukTurn(keep.next_attacker, 'ROCK', 'PAPER', true);
    expect(flip).toMatchObject({ next_attacker: 'PIKI', winner: null, used_hint: true });
    expect(playMukTurn(flip.next_attacker, 'PAPER', 'ROCK', false).next_attacker).toBe('CHILD');
  });
  it.each(['CHILD', 'PIKI'] as const)('같은 손이면 %s 공격자의 승리로 끝난다', attacker => {
    expect(playMukTurn(attacker, 'PAPER', 'PAPER', false)).toMatchObject({ winner: attacker, next_attacker: null });
  });
});
