import { readInstitutionPlay } from '../institutionPlay';

type AwardState = 'pending' | 'playing' | 'complete';
type StoredAward = { slug: string; state: AwardState };
const storagePrefix = 'pikipick.reward-animation.v1.';
const memory = new Map<string, StoredAward[]>();

const lastSessionKey = 'pikipick.learning.api.last-session.v1';
type RewardSession = { serverId: string; playerId: string; token: string };

// A guest's server ID can differ from the local profile. Keep institution
// capabilities in their own tab, including the end-of-plan reward screen.
export function rememberRewardSession(session: RewardSession, institution: boolean, storage: Pick<Storage, 'setItem'> | undefined) {
  const current = readInstitutionPlay();
  if (institution) {
    if (current?.playerId === session.playerId) sessionStorage.setItem(lastSessionKey, JSON.stringify(session));
  } else if (!current) {
    storage?.setItem(lastSessionKey, JSON.stringify(session));
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(lastSessionKey);
  }
}

export function readRewardSession(): Partial<RewardSession> | undefined {
  try {
    const current = readInstitutionPlay();
    const tab = sessionStorage.getItem(lastSessionKey);
    const value = JSON.parse(tab ?? localStorage.getItem(lastSessionKey) ?? 'null') as Partial<RewardSession> | null;
    if (!value || (current && current.playerId !== value.playerId)) return undefined;
    return value;
  } catch { return undefined; }
}

export function activeRewardPlayerId(): string {
  try {
    const confirmed = readInstitutionPlay()?.playerId ?? readRewardSession()?.playerId;
    if (typeof confirmed === 'string' && confirmed) return confirmed;
    const playerId = localStorage.getItem('pikipick.api.player.v1');
    if (playerId) return playerId;
  } catch { /* Fall back to in-memory scope when storage is unavailable. */ }
  return 'unscoped';
}

function read(playerId: string): StoredAward[] {
  const cached = memory.get(playerId);
  if (cached) return cached;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storagePrefix + playerId) ?? '[]');
    if (Array.isArray(value)) {
      const awards = value.filter((item): item is StoredAward => !!item && typeof item === 'object'
        && typeof (item as StoredAward).slug === 'string'
        && ['pending', 'playing', 'complete'].includes((item as StoredAward).state));
      memory.set(playerId, awards);
      return awards;
    }
  } catch { /* Keep the server award in memory if persistent storage is unavailable. */ }
  const awards: StoredAward[] = [];
  memory.set(playerId, awards);
  return awards;
}

function write(playerId: string, awards: StoredAward[]): void {
  memory.set(playerId, awards);
  try { localStorage.setItem(storagePrefix + playerId, JSON.stringify(awards)); }
  catch { /* Animation recovery is best effort; server-owned rewards remain authoritative. */ }
}

export interface AwardReceipt {
  reward_delta?: { awarded_badges?: string[]; unlocked_themes?: string[] };
  session_awarded_badges?: string[];
}

/** A replay carries a session snapshot, never a second grant. The queue retains completed slugs. */
export function receiptBadges(receipt: AwardReceipt): string[] {
  const slugs = new Set<string>();
  for (const list of [receipt.reward_delta?.awarded_badges, receipt.session_awarded_badges]) {
    if (list === undefined) continue;
    if (!Array.isArray(list) || list.some(slug => typeof slug !== 'string' || !slug.trim())) {
      throw new Error('Invalid session award receipt');
    }
    for (const slug of list) slugs.add(slug);
  }
  return [...slugs];
}

/** Stores a server-confirmed award separately from whether its animation has played. */
export function publishAwardedBadges(slugs: string[], playerId = activeRewardPlayerId()): void {
  const awards = read(playerId);
  const added: string[] = [];
  for (const slug of slugs) {
    if (typeof slug === 'string' && slug && !awards.some(item => item.slug === slug)) {
      awards.push({ slug, state: 'pending' });
      added.push(slug);
    }
  }
  write(playerId, awards);
  if (added.length && typeof window !== 'undefined' && playerId === activeRewardPlayerId()) {
    window.dispatchEvent(new CustomEvent('pikipick:badge-earned', { detail: { slugs: added } }));
  }
}

/** Reads pending animations without consuming the server-confirmed award. */
export function takePendingAwardedBadges(playerId = activeRewardPlayerId()): string[] {
  return read(playerId).filter(item => item.state !== 'complete').map(item => item.slug);
}

export function pendingAwardedBadgeCount(playerId = activeRewardPlayerId()): number {
  return takePendingAwardedBadges(playerId).length;
}

export function markBadgeAnimation(slug: string, state: AwardState, playerId = activeRewardPlayerId()): void {
  const awards = read(playerId);
  const award = awards.find(item => item.slug === slug);
  if (!award || award.state === 'complete') return;
  award.state = state;
  write(playerId, awards);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('pikipick:reward-animation-updated'));
}
