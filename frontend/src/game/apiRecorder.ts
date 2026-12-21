import { apiBase } from '../apiBase';
import type { GameState } from './reducer';
import type { GameMode } from './types';
import { clearInstitutionPlay, institutionPlanLink, readInstitutionPlay, type InstitutionPlanLink, type InstitutionPlayHandoff } from './institutionPlay';
import { rockPaperScissorsRuntime, type ContentRuntime } from './contentRuntime';
import { type AwardReceipt, activeRewardPlayerId, publishAwardedBadges, receiptBadges, rememberRewardSession } from './rewards/rewardEventBuffer';
import { readParticipantDailyPlan, requestNextPlanActivity } from './participantPlan';
import type { InstitutionHandoffResult } from './institutionPlay';
import { recordConfirmedGuestParticipation } from './adaptiveGuidance';

export const outboxKey = 'pikipick.api.outbox.v1';
const playerKey = 'pikipick.api.player.v1';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxEvents = 500;
const maxSessions = 100;

interface SessionRequest {
  activity_slug: string; activity_version: string;
  client_session_id: string; player_id: string; session_token: string; mode: GameMode;
  institution_play_token?: string;
}
interface RecordedEvent {
  client_event_id: string; sequence: number; event_type: 'round_result' | 'session_ended';
  occurred_at: string; round_index?: number; success?: boolean; details: Record<string, unknown>;
}
interface PendingSession {
  request: SessionRequest; serverId?: string; planLink?: InstitutionPlanLink; nextSequence: number;
  closed: boolean; events: RecordedEvent[]; plannedItem?: boolean;
}
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;
type Transport = (input: string, init: RequestInit) => Promise<Response>;

function browserStorage(): Storage | undefined {
  try { return typeof window === 'undefined' ? undefined : window.localStorage; }
  catch { return undefined; }
}

function restore(storage: Storage | undefined, runtime: ContentRuntime): PendingSession[] {
  try {
    const raw = storage?.getItem(outboxKey);
    if (!raw || raw.length > 2_000_000) return [];
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value) || value.length > maxSessions) return [];
    return value.filter((item): item is PendingSession => !!item && typeof item === 'object'
      && item.request?.activity_slug === runtime.activitySlug && item.request?.activity_version === runtime.activityVersion
      && uuidPattern.test(item.request?.client_session_id) && uuidPattern.test(item.request?.player_id)
      && typeof item.request?.session_token === 'string' && /^[a-f0-9]{64}$/.test(item.request.session_token)
      && ['WIN', 'LOSE', 'DRAW'].includes(item.request?.mode)
      && (item.serverId === undefined || uuidPattern.test(item.serverId))
      && typeof item.closed === 'boolean'
      && (item.plannedItem === undefined || typeof item.plannedItem === 'boolean')
      && (item.planLink === undefined || (!!item.planLink && uuidPattern.test(item.planLink.playerId)
        && uuidPattern.test(item.planLink.planId) && uuidPattern.test(item.planLink.itemId)
        && typeof item.planLink.token === 'string' && item.planLink.token.length >= 32))
      && Number.isInteger(item.nextSequence) && item.nextSequence > 0
      && Array.isArray(item.events) && item.events.length <= maxEvents
      && item.events.every((event: RecordedEvent) => event && uuidPattern.test(event.client_event_id)
        && Number.isInteger(event.sequence) && event.sequence > 0
        && [runtime.resultEventType, runtime.sessionEndedEventType].includes(event.event_type)
        && typeof event.occurred_at === 'string' && Number.isFinite(Date.parse(event.occurred_at))
        && event.details && typeof event.details === 'object'));
  } catch { return []; }
}

/** 확정된 결과만 기록하며, 게임 액션을 dispatch하거나 로컬 별을 바꾸지 않는다. */
export class GameApiRecorder {
  private queue: PendingSession[];
  private current: PendingSession | undefined;
  private lastInputSequence = 0;
  private inFlight: Promise<void> | undefined;
  private retryAt = 0;
  private warned = false;
  private playerId: string;
  private institutionPlay: InstitutionPlayHandoff | null;
  private handoffInFlight: Promise<InstitutionHandoffResult | null> | undefined;
  status: 'idle' | 'pending' | 'synced' | 'offline' = 'idle';

  constructor(
    private baseUrl = apiBase,
    private storage: Storage | undefined = browserStorage(),
    private transport: Transport = (url, init) => fetch(url, init),
    private runtime: ContentRuntime = rockPaperScissorsRuntime,
  ) {
    this.queue = restore(storage, runtime);
    let savedPlayer: string | null = null;
    try { savedPlayer = storage?.getItem(playerKey) ?? null; } catch { /* 메모리 저장 방식으로 대체 */ }
    this.institutionPlay = readInstitutionPlay();
    this.playerId = this.institutionPlay?.playerId ?? (savedPlayer && uuidPattern.test(savedPlayer) ? savedPlayer : crypto.randomUUID());
    try { storage?.setItem(playerKey, this.playerId); } catch { /* 게임은 계속 진행해야 한다. */ }
    // 이전 페이지 방문은 끝났으므로, 대기 중인 결과는 보존하고 종료 이벤트를 한 번만 추가한다.
    for (const job of this.queue) {
      job.plannedItem ??= Boolean(job.planLink);
      if (!job.closed && !(this.institutionPlay?.pendingHandoff
        && job.request.institution_play_token === this.institutionPlay.token
        && job.request.player_id === this.institutionPlay.playerId)) this.end(job);
    }
  }

  private persist() {
    try { this.storage?.setItem(outboxKey, JSON.stringify(this.queue)); }
    catch { /* 기존 로컬 보상 저장소는 별개이며 건드리지 않는다. */ }
  }

  private end(job: PendingSession) {
    if (job.closed) return;
    job.closed = true;
    if (this.queue.reduce((sum, item) => sum + item.events.length, 0) < maxEvents) {
      job.events.push({ client_event_id: crypto.randomUUID(), sequence: job.nextSequence++,
        event_type: this.runtime.sessionEndedEventType as RecordedEvent['event_type'], occurred_at: new Date().toISOString(), details: {} });
    }
    if (job.request.institution_play_token && !job.plannedItem) {
      clearInstitutionPlay(); this.institutionPlay = null;
    }
  }

  /** A full page departure doesn't dispatch a React screen transition.
   * Keep the exact event in the outbox for acknowledgement on the next visit. */
  closeGuestOnPageHide() {
    const job = this.current;
    if (!job || job.request.institution_play_token || job.plannedItem || job.closed) return;
    this.end(job);
    this.current = undefined;
    this.persist();
    const event = job.events[0];
    // Never overtake a pending result or try to start a new session during unload.
    if (!job.serverId || event?.event_type !== this.runtime.sessionEndedEventType) return;
    void this.post(`/api/sessions/${job.serverId}/events`, event, job.request.session_token, undefined, true)
      .catch(() => { /* sendPending replays the persisted client_event_id. */ });
  }

  /** Finalize an officially completed planned RPS item before ending its single-session lease. */
  public handoffCompletedPlanIfReady(): Promise<InstitutionHandoffResult | null> {
    if (this.handoffInFlight) return this.handoffInFlight;
    this.handoffInFlight = this.performCompletedPlanHandoff().finally(() => { this.handoffInFlight = undefined; });
    return this.handoffInFlight;
  }

  private async performCompletedPlanHandoff(): Promise<InstitutionHandoffResult | null> {
    const handoff = readInstitutionPlay();
    const link = institutionPlanLink(handoff);
    if (!handoff || !link || handoff.activitySlug !== this.runtime.activitySlug) return null;
    await this.flush(true);
    if (this.status === 'offline' || this.queue.some(job => job.events.length)) return null;
    const job = [...this.queue].reverse().find(candidate => candidate.serverId
      && candidate.request.institution_play_token === handoff.token
      && candidate.request.player_id === handoff.playerId);
    if (!job?.serverId) return null;
    const fetcher: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      return this.transport(url, init ?? {});
    };
    const plan = await readParticipantDailyPlan(handoff, fetcher);
    const item = plan.items.find(candidate => candidate.id === handoff.planItemId);
    if (item?.status !== 'completed' || item.roundProgress?.remaining !== 0) return null;
    const result = await requestNextPlanActivity(handoff, job.serverId, job.request.session_token, fetcher);
    this.queue = this.queue.filter(candidate => candidate !== job);
    if (this.current === job) this.current = undefined;
    this.persist();
    this.institutionPlay = readInstitutionPlay();
    return result;
  }

  observe(state: Pick<GameState, 'phase' | 'mode' | 'inputSequence' | 'result' | 'roundId' | 'successCount' | 'partyCount'>) {
    const playing = state.phase === 'PLAYING' || state.phase === 'RESULT';
    if (state.phase === 'START') this.lastInputSequence = state.inputSequence;
    if (!playing || !state.mode) {
      if (this.current) this.end(this.current);
      this.current = undefined;
      this.persist();
      void this.flush();
      return;
    }
    // 이전 RESULT 화면을 복원해도 같은 라운드를 두 번 전송하면 안 된다.
    if (state.phase === 'RESULT' && state.inputSequence <= this.lastInputSequence) return;
    if (!this.current || this.current.request.mode !== state.mode) {
      if (this.current) this.end(this.current);
      if (this.queue.length >= maxSessions) { this.warnOffline(); return; }
      // Another activity may have handed off its lease since this recorder mounted.
      this.institutionPlay = readInstitutionPlay();
      this.current = { request: { activity_slug: this.runtime.activitySlug, activity_version: this.runtime.activityVersion,
        client_session_id: crypto.randomUUID(), player_id: this.institutionPlay?.playerId ?? this.playerId,
        session_token: (crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', ''), mode: state.mode,
        ...(this.institutionPlay ? { institution_play_token: this.institutionPlay.token } : {}) },
        ...(institutionPlanLink(this.institutionPlay) ? { planLink: institutionPlanLink(this.institutionPlay) } : {}),
        plannedItem: Boolean(institutionPlanLink(this.institutionPlay)), nextSequence: 1, closed: false, events: [] };
      this.queue.push(this.current);
    }
    if (state.phase === 'RESULT' && state.result) {
      this.lastInputSequence = state.inputSequence;
      if (this.queue.reduce((sum, job) => sum + job.events.length, 0) >= maxEvents) {
        this.warnOffline(); return;
      }
      this.current.events.push({ client_event_id: crypto.randomUUID(), sequence: this.current.nextSequence++,
        event_type: this.runtime.resultEventType as RecordedEvent['event_type'], occurred_at: new Date().toISOString(), round_index: state.roundId,
        success: state.result.success, details: { mode: state.result.mode, player: state.result.player,
          opponent: state.result.opponent, success_count: state.successCount, party_count: state.partyCount } });
    }
    this.persist();
    void this.flush();
  }

  private warnOffline() {
    this.status = 'offline';
    if (!this.warned) {
      console.warn('놀이 기록 서버에 연결하지 못했습니다. 게임과 로컬 별 기록은 계속 유지됩니다.');
      this.warned = true;
    }
  }

  private async post(path: string, body: unknown, token?: string, institutionToken?: string, keepalive = false) {
    const response = await this.transport(this.baseUrl + path, {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(institutionToken ? { 'X-Institution-Play-Token': institutionToken } : {}) },
      body: JSON.stringify(body), signal: AbortSignal.timeout(4000), keepalive,
    });
    if (!response.ok) throw new Error('Recording request was not accepted');
    return response.json() as Promise<AwardReceipt & { id: string; client_event_id?: string }>;
  }

  flush(force = false): Promise<void> {
    if (this.inFlight) return this.inFlight;
    if (!this.queue.length || !force && Date.now() < this.retryAt) return Promise.resolve();
    this.status = 'pending';
    this.inFlight = this.sendPending().catch(() => {
      this.retryAt = Date.now() + 10000;
      this.warnOffline();
    }).finally(() => { this.inFlight = undefined; this.persist(); });
    return this.inFlight;
  }

  private async sendPending() {
    // 세션·이벤트 요청을 순서대로 처리한다. 고정 UUID로 응답 유실 뒤 재시도해도 안전하다.
    let guestPlayerId: string | undefined;
    if (this.queue.some(job => !job.request.institution_play_token)) {
      const guest = await this.transport(`${this.baseUrl}/api/guest/session`, { method: 'GET', credentials: 'include' });
      if (!guest.ok) throw new Error('Guest session unavailable');
      guestPlayerId = (await guest.json() as { player_id?: string }).player_id;
      if (!guestPlayerId || !uuidPattern.test(guestPlayerId)) throw new Error('Invalid guest session');
    }
    for (const job of [...this.queue]) {
      if (!job.request.institution_play_token) job.request.player_id = guestPlayerId!;
      if (!job.serverId) {
        const session = await this.post('/api/sessions', job.planLink
          ? { ...job.request, plan_id: job.planLink.planId, plan_item_id: job.planLink.itemId }
          : job.request);
        if (!uuidPattern.test(session.id)) throw new Error('Invalid session response');
        job.serverId = session.id;
        // Older servers omit the linked configuration. Only those need /start.
        if ('configuration' in session && session.configuration && typeof session.configuration === 'object') {
          job.planLink = undefined;
        }
        try {
          rememberRewardSession({ serverId: job.serverId, token: job.request.session_token, playerId: job.request.player_id },
            Boolean(job.request.institution_play_token), this.storage);
        } catch { /* The current game remains playable. */ }
        this.persist();
      }
      if (job.planLink) {
        await this.post(`/api/v1/daily/children/${job.planLink.playerId}/plans/${job.planLink.planId}/items/${job.planLink.itemId}/start`,
          { session_id: job.serverId }, undefined, job.planLink.token);
        job.planLink = undefined;
        this.persist();
      }
      while (job.events.length) {
        const event = job.events[0];
        const stored = await this.post(`/api/sessions/${job.serverId}/events`, event, job.request.session_token);
        if (!uuidPattern.test(stored.id) || stored.client_event_id !== event.client_event_id) throw new Error('Invalid event acknowledgment');
        const receivedAt = (stored as typeof stored & { received_at?: string }).received_at;
        if (!job.request.institution_play_token && event.event_type === this.runtime.resultEventType && receivedAt) {
          recordConfirmedGuestParticipation(job.request.player_id, this.runtime.activitySlug, receivedAt);
        }
        const awarded = receiptBadges(stored);
        const unlocked = stored.reward_delta?.unlocked_themes ?? [];
        if (awarded.length && typeof window !== 'undefined') publishAwardedBadges(awarded, job.request.player_id);
        if ((awarded.length || unlocked.length) && typeof window !== 'undefined' && job.request.player_id === activeRewardPlayerId()) {
          try {
            const response = await this.transport(`${this.baseUrl}/api/sessions/${job.serverId}/rewards`, {
              method: 'GET', credentials: 'include', headers: { Authorization: `Bearer ${job.request.session_token}` }, signal: AbortSignal.timeout(4000),
            });
            if (response.ok) {
              const snapshot = await response.json();
              if (job.request.player_id === activeRewardPlayerId()) {
                window.dispatchEvent(new CustomEvent('pikipick:rewards-updated', { detail: snapshot }));
              }
            }
          } catch { /* Award was saved; the snapshot can be retrieved later. */ }
        }
        job.events.shift();
        this.persist();
      }
      if (job.closed) this.queue = this.queue.filter(item => item !== job);
    }
    this.warned = false;
    this.retryAt = 0;
    this.status = this.queue.some(job => !job.serverId || job.events.length) ? 'pending' : 'synced';
  }
}
