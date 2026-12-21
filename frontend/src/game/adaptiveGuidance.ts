/** Guidance records represent interaction experience, never developmental ability. */
export type GuidanceLevel = 'full' | 'partial' | 'independent' | 'on_demand';
export type GuidanceHistory = {
  participationDates: readonly string[];
  completedTutorials: readonly { feature: string; version: string }[];
  events?: readonly LocalGuidanceEvent[];
};

export type LocalGuidanceEventKind = 'shown' | 'help_requested' | 'independent' | 'tutorial_completed';
export type LocalGuidanceEvent = {
  id: string;
  feature: string;
  version: string;
  kind: LocalGuidanceEventKind;
  occurredAt: string;
};

type LocalStorageLike = Pick<Storage, 'getItem' | 'setItem'>;
const guestHistoryPrefix = 'pikipick.guidance.guest-local.v1:';
const guestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const eventIdPattern = guestIdPattern;
const featurePattern = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const versionPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;
const eventKinds: readonly LocalGuidanceEventKind[] = ['shown', 'help_requested', 'independent', 'tutorial_completed'];

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Caller supplies the local date of a real play event, not login or a wall-clock guess. */
export function recordParticipation(history: GuidanceHistory, date: string): GuidanceHistory {
  if (!isDate(date) || history.participationDates.includes(date)) return history;
  return { ...history, participationDates: [...history.participationDates, date].sort() };
}

export function completeTutorial(history: GuidanceHistory, feature: string, version: string): GuidanceHistory {
  if (!feature || !version || history.completedTutorials.some(item => item.feature === feature && item.version === version)) return history;
  return { ...history, completedTutorials: [...history.completedTutorials, { feature, version }] };
}

export function guidanceLevel(history: GuidanceHistory, feature: string, version: string): GuidanceLevel {
  if (!history.completedTutorials.some(item => item.feature === feature && item.version === version)) return 'full';
  const days = new Set(history.participationDates.filter(isDate)).size;
  if (days <= 2) return 'full';
  if (days <= 4) return 'partial';
  if (days <= 6) return 'independent';
  return 'on_demand';
}

function guestHistoryStorageKey(playerId: string): string | null {
  return guestIdPattern.test(playerId) ? `${guestHistoryPrefix}${playerId}` : null;
}

function browserStorage(): LocalStorageLike | undefined {
  try { return typeof window === 'undefined' ? undefined : window.localStorage; }
  catch { return undefined; }
}

function validLocalEvent(value: unknown): value is LocalGuidanceEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const row = value as Partial<LocalGuidanceEvent>;
  return typeof row.id === 'string' && eventIdPattern.test(row.id)
    && typeof row.feature === 'string' && featurePattern.test(row.feature)
    && typeof row.version === 'string' && versionPattern.test(row.version)
    && typeof row.kind === 'string' && eventKinds.includes(row.kind as LocalGuidanceEventKind)
    && typeof row.occurredAt === 'string' && Number.isFinite(Date.parse(row.occurredAt));
}

/** Guest-only local progress. It is never sent to the teacher API or learner statistics. */
export function readGuestGuidanceHistory(playerId: string, storage = browserStorage()): GuidanceHistory {
  const key = guestHistoryStorageKey(playerId);
  if (!key || !storage) return { participationDates: [], completedTutorials: [], events: [] };
  try {
    const raw = storage.getItem(key);
    if (!raw || raw.length > 65536) return { participationDates: [], completedTutorials: [], events: [] };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { participationDates: [], completedTutorials: [], events: [] };
    const record = parsed as Record<string, unknown>;
    if (record.scope !== 'guest-local-v1' || !Array.isArray(record.participationDates)
        || !Array.isArray(record.completedTutorials) || !Array.isArray(record.events)) {
      return { participationDates: [], completedTutorials: [], events: [] };
    }
    const participationDates = record.participationDates.filter((date): date is string => typeof date === 'string' && isDate(date));
    const completedTutorials = record.completedTutorials.filter((item): item is { feature: string; version: string } => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
      const tutorial = item as Record<string, unknown>;
      return typeof tutorial.feature === 'string' && featurePattern.test(tutorial.feature)
        && typeof tutorial.version === 'string' && versionPattern.test(tutorial.version);
    });
    const events = record.events.filter(validLocalEvent).slice(-500);
    return { participationDates: [...new Set(participationDates)].sort(), completedTutorials, events };
  } catch { return { participationDates: [], completedTutorials: [], events: [] }; }
}

export function writeGuestGuidanceHistory(playerId: string, history: GuidanceHistory, storage = browserStorage()): boolean {
  const key = guestHistoryStorageKey(playerId);
  if (!key || !storage) return false;
  try {
    storage.setItem(key, JSON.stringify({
      scope: 'guest-local-v1',
      participationDates: [...new Set(history.participationDates.filter(isDate))].sort().slice(-366),
      completedTutorials: history.completedTutorials.filter(item => featurePattern.test(item.feature)
        && versionPattern.test(item.version)).slice(-200),
      events: (history.events ?? []).filter(validLocalEvent).slice(-500),
    }));
    return true;
  } catch { return false; }
}

export function recordGuestGuidanceEvent(history: GuidanceHistory, event: LocalGuidanceEvent): GuidanceHistory {
  if (!validLocalEvent(event) || history.events?.some(item => item.id === event.id)) return history;
  const events = [...(history.events ?? []), event].slice(-500);
  const next = { ...history, events };
  return event.kind === 'tutorial_completed'
    ? completeTutorial(next, event.feature, event.version)
    : next;
}

export function kstParticipationDate(value: string): string | null {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    const result = `${values.year}-${values.month}-${values.day}`;
    return isDate(result) ? result : null;
  } catch { return null; }
}

/** Call only after the guest play event has been acknowledged as stored by the API. */
export function recordConfirmedGuestParticipation(playerId: string, activitySlug: string, receivedAt: string): boolean {
  if (!guestIdPattern.test(playerId) || !featurePattern.test(activitySlug)) return false;
  const date = kstParticipationDate(receivedAt);
  if (!date) return false;
  const history = readGuestGuidanceHistory(playerId);
  const next = recordParticipation(history, date);
  if (next === history || !writeGuestGuidanceHistory(playerId, next)) return false;
  window.dispatchEvent(new CustomEvent('pikipick:guest-guidance-updated', { detail: { playerId, activitySlug } }));
  return true;
}
