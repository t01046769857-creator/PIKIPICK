import { beforeEach, describe, expect, it, vi } from 'vitest';
import { activeRewardPlayerId, markBadgeAnimation, publishAwardedBadges, readRewardSession, receiptBadges,
  rememberRewardSession, takePendingAwardedBadges } from './rewardEventBuffer';

function fakeStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
    clear: () => values.clear(),
  };
}

describe('server reward animation queue', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', fakeStorage());
    vi.stubGlobal('sessionStorage', fakeStorage());
  });

  it('recovers a lost receipt without replaying a completed slot or a second grant', () => {
    const player = crypto.randomUUID();
    const receipt = { reward_delta: { awarded_badges: [] }, session_awarded_badges: ['old', 'lost'] };
    publishAwardedBadges(['old'], player);
    markBadgeAnimation('old', 'complete', player);
    publishAwardedBadges(receiptBadges(receipt), player);
    publishAwardedBadges(receiptBadges(receipt), player);
    expect(takePendingAwardedBadges(player)).toEqual(['lost']);
    markBadgeAnimation('lost', 'complete', player);
    publishAwardedBadges(receiptBadges(receipt), player);
    expect(takePendingAwardedBadges(player)).toEqual([]);
    expect(() => receiptBadges({ session_awarded_badges: [''] })).toThrow();
  });

  it('matches guest awards to the acknowledged player without overwriting the local profile', () => {
    localStorage.setItem('pikipick.api.player.v1', 'profile');
    rememberRewardSession({ serverId: 'play', playerId: 'guest', token: 'mock' }, false, localStorage);
    publishAwardedBadges(['earned'], 'guest');
    expect(takePendingAwardedBadges()).toEqual(['earned']);
    expect(localStorage.getItem('pikipick.api.player.v1')).toBe('profile');
    markBadgeAnimation('earned', 'complete');
    publishAwardedBadges(['earned'], 'guest');
    expect(takePendingAwardedBadges()).toEqual([]);
  });

  it('isolates institution results across handoffs and retains the final reward in this tab', () => {
    const first = crypto.randomUUID();
    const second = crypto.randomUUID();
    const enter = (playerId: string) => sessionStorage.setItem('pikipick.institution-play.v1',
      JSON.stringify({ playerId, token: 'x'.repeat(40), expiresAt: new Date(Date.now() + 60000).toISOString() }));
    enter(first);
    rememberRewardSession({ serverId: 'first', playerId: first, token: 'mock' }, true, localStorage);
    publishAwardedBadges(['first-only'], first);
    expect(localStorage.getItem('pikipick.learning.api.last-session.v1')).toBeNull();
    sessionStorage.removeItem('pikipick.institution-play.v1');
    expect(takePendingAwardedBadges()).toEqual(['first-only']);
    enter(second);
    rememberRewardSession({ serverId: 'late', playerId: first, token: 'mock' }, true, localStorage);
    expect(activeRewardPlayerId()).toBe(second);
    expect(readRewardSession()).toBeUndefined();
    expect(takePendingAwardedBadges()).toEqual([]);
    rememberRewardSession({ serverId: 'second', playerId: second, token: 'mock' }, true, localStorage);
    expect(readRewardSession()?.serverId).toBe('second');
  });

  it('keeps awards per child and retries an interrupted animation after reload', () => {
    publishAwardedBadges(['badge-one'], 'child-one');
    publishAwardedBadges(['badge-one', 'badge-two'], 'child-one');
    publishAwardedBadges(['badge-one'], 'child-two');

    expect(takePendingAwardedBadges('child-one')).toEqual(['badge-one', 'badge-two']);
    markBadgeAnimation('badge-one', 'playing', 'child-one');
    expect(takePendingAwardedBadges('child-one')).toEqual(['badge-one', 'badge-two']);
    markBadgeAnimation('badge-one', 'complete', 'child-one');
    expect(takePendingAwardedBadges('child-one')).toEqual(['badge-two']);
    expect(takePendingAwardedBadges('child-two')).toEqual(['badge-one']);
  });
});
