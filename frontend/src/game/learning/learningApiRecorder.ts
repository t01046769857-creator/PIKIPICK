
import { apiBase } from '../../apiBase';
import type { LearningGameId } from './types';
import { readInstitutionPlay } from '../institutionPlay';
import { publishAwardedBadges } from '../rewards/rewardEventBuffer';

const API_BASE = apiBase;

const ENABLED =
  import.meta.env.VITE_LEARNING_API_RECORDING_ENABLED === 'true';

const PLAYER_KEY = 'pikipick.api.player.v1';
const OUTBOX_KEY = 'pikipick.learning.api.outbox.v1';
const LAST_SESSION_KEY = 'pikipick.learning.api.last-session.v1';

const MAX_SESSIONS = 100;
const MAX_EVENTS_PER_SESSION = 500;
const MAX_TOTAL_EVENTS = 500;
const RETRY_DELAY_MS = 10000;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const tokenPattern = /^[a-f0-9]{64}$/;

interface LearningContract {
  slug: string;
  mode: string;
  version: string;
}

// LearningGameId 네 종류와 정확히 대응하는 타입
type RecordingGameId = LearningGameId | 'EXPRESSION';
const contracts: Record<RecordingGameId, LearningContract> = {
  MUK_JJI_PPA: {
    slug: 'muk-jji-ppa',
    mode: 'ATTACK',
    version: '1.0.0',
  },
  COUNTING: {
    slug: 'finger-count',
    mode: 'COUNT',
    version: '1.0.0',
  },
  NUMBER: {
    slug: 'number-play',
    mode: 'ADD',
    version: '1.0.0',
  },
  PATTERN: {
    slug: 'pattern-order',
    mode: 'PATTERN',
    version: '1.0.0',
  },
  EXPRESSION: {
    slug: 'imagination-expression',
    mode: 'CREATE',
    version: '1.0.0',
  },
};

export type CreativeActivityEventId =
  | 'number-paint'
  | 'shape-invention'
  | 'mirror-drawing'
  | 'pattern-workshop'
  | 'magic-garden'
  | 'block-workshop';

export interface LearningAnswerRecord {
  problemId: string;
  level: number;
  roundIndex: number;
  attemptIndex: number;
  ruleId: string;
  correct: boolean;
  usedHint: boolean;
  touchEvents: number;
  selectedAnswer: string | number | string[];
}

interface ApiEvent {
  client_event_id: string;
  sequence: number;
  event_type: 'round_result' | 'session_ended' | 'creative_activity_started' | 'creative_work_saved' | 'creative_work_completed';
  occurred_at: string;
  round_index?: number;
  success?: boolean;
  details: Record<string, unknown>;
}

interface PendingJob {
  clientId: string;
  playerId: string;
  gameId: RecordingGameId;
  token: string;
  serverId?: string;
  closed: boolean;
  nextSequence: number;
  events: ApiEvent[];
}

interface ApiResponse {
  id: string;
  client_event_id?: string;
  reward_delta?: { awarded_badges?: string[]; unlocked_themes?: string[] };
}

export type LearningRecordingStatus =
  | 'disabled'
  | 'idle'
  | 'pending'
  | 'synced'
  | 'offline';

export interface RewardSnapshot {
  schema_ready: boolean;
  earned_badge_count?: number;
  badges?: Array<{
    id?: string;
    slug: string;
    title: string;
    description?: string | null;
    category?: string;
    earned_at?: string | null;
  }>;
  themes?: Array<{
    theme_slug: string;
    theme_name?: string;
    theme_order?: number;
    required_badges?: number | null;
    is_active?: boolean;
    unlocked: boolean;
    unlocked_at?: string | null;
    discovered_at?: string | null;
  }>;
}

function isRecordingGameId(
  value: unknown,
): value is RecordingGameId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(contracts, value)
  );
}

function isValidEvent(value: unknown): value is ApiEvent {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const event = value as Partial<ApiEvent>;

  return (
    typeof event.client_event_id === 'string' &&
    uuidPattern.test(event.client_event_id) &&
    Number.isInteger(event.sequence) &&
    (event.sequence ?? 0) > 0 &&
    (
      event.event_type === 'round_result' ||
      event.event_type === 'session_ended' ||
      event.event_type === 'creative_activity_started' ||
      event.event_type === 'creative_work_saved' ||
      event.event_type === 'creative_work_completed'
    ) &&
    typeof event.occurred_at === 'string' &&
    Number.isFinite(Date.parse(event.occurred_at)) &&
    event.details !== null &&
    typeof event.details === 'object' &&
    !Array.isArray(event.details) &&
    (
      event.success === undefined ||
      typeof event.success === 'boolean'
    )
  );
}

function isValidJob(value: unknown): value is PendingJob {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const job = value as Partial<PendingJob>;

  return (
    typeof job.clientId === 'string' &&
    uuidPattern.test(job.clientId) &&
    typeof job.playerId === 'string' &&
    uuidPattern.test(job.playerId) &&
    isRecordingGameId(job.gameId) &&
    typeof job.token === 'string' &&
    tokenPattern.test(job.token) &&
    (
      job.serverId === undefined ||
      (
        typeof job.serverId === 'string' &&
        uuidPattern.test(job.serverId)
      )
    ) &&
    typeof job.closed === 'boolean' &&
    Number.isInteger(job.nextSequence) &&
    (job.nextSequence ?? 0) > 0 &&
    Array.isArray(job.events) &&
    job.events.length <= MAX_EVENTS_PER_SESSION &&
    job.events.every(isValidEvent)
  );
}

function readQueue(): PendingJob[] {
  try {
    const raw = window.localStorage.getItem(OUTBOX_KEY);

    if (!raw || raw.length > 2_000_000) {
      return [];
    }

    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      return [];
    }

    if (parsed.length > MAX_SESSIONS) {
      return [];
    }

    return parsed.filter(isValidJob);
  } catch {
    return [];
  }
}

function saveQueue(queue: PendingJob[]): boolean {
  try {
    window.localStorage.setItem(
      OUTBOX_KEY,
      JSON.stringify(queue),
    );

    return true;
  } catch {
    console.warn(
      '학습 놀이 전송 대기 기록을 보관하지 못했습니다.',
    );

    return false;
  }
}

function createToken(): string {
  return (
    crypto.randomUUID() + crypto.randomUUID()
  ).replaceAll('-', '');
}

function createEvent(
  sequence: number,
  eventType: ApiEvent['event_type'],
  answer?: LearningAnswerRecord,
): ApiEvent {
  const event: ApiEvent = {
    client_event_id: crypto.randomUUID(),
    sequence,
    event_type: eventType,
    occurred_at: new Date().toISOString(),
    details: {},
  };

  if (eventType === 'round_result' && answer) {
    event.round_index = answer.roundIndex;
    event.success = answer.correct;

    event.details = {
      problem_id: answer.problemId,
      level: answer.level,
      attempt_index: answer.attemptIndex,
      rule_id: answer.ruleId,
      used_hint: answer.usedHint,
      touch_events: answer.touchEvents,
      selected_answer: answer.selectedAnswer,
    };
  }

  return event;
}

function createCreativeEvent(
  sequence: number,
  eventType: Extract<ApiEvent['event_type'], `creative_${string}`>,
  details: Record<string, unknown>,
): ApiEvent {
  return {
    client_event_id: crypto.randomUUID(),
    sequence,
    event_type: eventType,
    occurred_at: new Date().toISOString(),
    details,
  };
}

function totalPendingEvents(queue: PendingJob[]): number {
  return queue.reduce(
    (total, job) => total + job.events.length,
    0,
  );
}

class LearningRecordingService {
  private queue: PendingJob[] = [];

  private active = new Map<RecordingGameId, PendingJob>();

  private inFlight: Promise<void> | undefined;

  private retryAt = 0;

  private warned = false;

  public status: LearningRecordingStatus =
    ENABLED ? 'idle' : 'disabled';

  constructor() {
    if (!ENABLED || typeof window === 'undefined') {
      return;
    }

    this.queue = readQueue();

    // 이전 방문 중 종료되지 않은 놀이 세션 정리
    for (const job of this.queue) {
      if (!job.closed) {
        this.finish(job);
      }
    }

    saveQueue(this.queue);

    void this.flush();

    window.addEventListener('online', () => {
      void this.flush(true);
    });
  }

  private persist(): boolean {
    return saveQueue(this.queue);
  }

  private getOrCreateJob(gameId: RecordingGameId): PendingJob | null {
    const active = this.active.get(gameId);
    if (active) return active;
    let playerId: string | null = null;
    try {
      playerId = readInstitutionPlay()?.playerId ?? window.localStorage.getItem(PLAYER_KEY);
    } catch {
      this.warnOffline();
      return null;
    }
    if (!playerId || !uuidPattern.test(playerId) || this.queue.length >= MAX_SESSIONS) {
      this.warnOffline();
      return null;
    }
    const job: PendingJob = {
      clientId: crypto.randomUUID(), playerId, gameId, token: createToken(),
      nextSequence: 1, closed: false, events: [],
    };
    this.queue.push(job);
    this.active.set(gameId, job);
    return job;
  }

  private finish(job: PendingJob): void {
    if (job.closed) {
      return;
    }

    job.closed = true;

    if (
      job.events.length < MAX_EVENTS_PER_SESSION &&
      totalPendingEvents(this.queue) < MAX_TOTAL_EVENTS
    ) {
      job.events.push(
        createEvent(
          job.nextSequence++,
          'session_ended',
        ),
      );
    } else {
      console.warn(
        '놀이 종료 이벤트를 보관할 공간이 부족합니다.',
      );
    }

    this.persist();
  }

  /**
   * 아이가 문제에 답하여 결과가 확정된 경우에만 실행.
   */
  public record(
    gameId: LearningGameId,
    answer: LearningAnswerRecord,
  ): void {
    if (!ENABLED || typeof window === 'undefined') {
      return;
    }

    if (
      typeof answer.problemId !== 'string' ||
      !answer.problemId ||
      typeof answer.ruleId !== 'string' ||
      !answer.ruleId ||
      !Number.isInteger(answer.level) ||
      answer.level < 1 ||
      !Number.isInteger(answer.roundIndex) ||
      answer.roundIndex < 1 ||
      !Number.isInteger(answer.attemptIndex) ||
      answer.attemptIndex < 1 ||
      typeof answer.correct !== 'boolean' ||
      typeof answer.usedHint !== 'boolean' ||
      !Number.isInteger(answer.touchEvents) ||
      answer.touchEvents < 0
    ) {
      console.warn(
        '학습 놀이 결과 데이터가 올바르지 않습니다.',
      );

      return;
    }

    const job = this.getOrCreateJob(gameId);
    if (!job) return;

    // 같은 세션에서 대기 중인 동일 문제·동일 시도의 중복 전송 방지.
    // 오답 재도전은 같은 problemId를 사용하지만 attemptIndex가 달라야 한다.
    const duplicate = job.events.some(
      event =>
        event.event_type === 'round_result' &&
        event.details.problem_id === answer.problemId &&
        event.details.attempt_index === answer.attemptIndex,
    );

    if (duplicate) {
      return;
    }

    // 세션 종료 이벤트를 저장할 공간을 남겨둠
    if (
      job.events.length >= MAX_EVENTS_PER_SESSION - 1 ||
      totalPendingEvents(this.queue) >= MAX_TOTAL_EVENTS - 1
    ) {
      this.warnOffline();
      return;
    }

    job.events.push(
      createEvent(
        job.nextSequence++,
        'round_result',
        answer,
      ),
    );

    this.persist();
    void this.flush();
  }

  /** Records coarse creation milestones only; pointer samples and artwork data stay local. */
  public recordCreativeEvent(
    eventType: 'creative_activity_started' | 'creative_work_saved' | 'creative_work_completed',
    activityId: CreativeActivityEventId,
    work?: { id: string; revision: number; status: 'draft' | 'completed'; contentCount: number },
  ): void {
    if (!ENABLED || typeof window === 'undefined') return;
    if (!['number-paint', 'shape-invention', 'mirror-drawing', 'pattern-workshop', 'magic-garden', 'block-workshop'].includes(activityId)) return;
    if (eventType === 'creative_activity_started' && work) return;
    if (eventType !== 'creative_activity_started') {
      if (!work || !/^[a-zA-Z0-9_-]{1,120}$/.test(work.id) || !Number.isSafeInteger(work.revision) || work.revision < 0 || !Number.isSafeInteger(work.contentCount) || work.contentCount < 0 || work.contentCount > 10000) return;
      if (eventType === 'creative_work_completed' && work.status !== 'completed') return;
    }
    const job = this.getOrCreateJob('EXPRESSION');
    if (!job || job.closed) return;
    const details: Record<string, unknown> = eventType === 'creative_activity_started'
      ? { activity_id: activityId }
      : { activity_id: activityId, work_id: work!.id, revision: work!.revision, status: work!.status, content_count: work!.contentCount };
    const duplicate = job.events.some(event =>
      event.event_type === eventType &&
      event.details.activity_id === details.activity_id &&
      event.details.work_id === details.work_id &&
      event.details.revision === details.revision,
    );
    if (duplicate || job.events.length >= MAX_EVENTS_PER_SESSION - 1 || totalPendingEvents(this.queue) >= MAX_TOTAL_EVENTS - 1) return;
    job.events.push(createCreativeEvent(job.nextSequence++, eventType, details));
    this.persist();
    void this.flush();
  }

  /**
   * 놀이 화면을 나갈 때 세션 종료.
   */
  public close(gameId: RecordingGameId): void {
    if (!ENABLED) {
      return;
    }

    const job = this.active.get(gameId);

    if (!job) {
      return;
    }

    this.finish(job);
    this.active.delete(gameId);

    void this.flush();
  }

  private warnOffline(): void {
    this.status = 'offline';

    if (!this.warned) {
      console.warn(
        '학습 놀이 DB 연결을 확인하지 못했습니다. ' +
        '기존 로컬 놀이 기록은 유지됩니다.',
      );

      this.warned = true;
    }
  }

  private async post(
    path: string,
    body: unknown,
    token?: string,
  ): Promise<ApiResponse> {
    const response = await fetch(
      API_BASE + path,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(
            token
              ? { Authorization: `Bearer ${token}` }
              : {}
          ),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      },
    );

    if (!response.ok) {
      throw new Error(
        `Recording request rejected: ${response.status}`,
      );
    }

    return response.json() as Promise<ApiResponse>;
  }

  private latestServerSession(): PendingJob | undefined {
    const queued = [...this.queue].reverse().find(job => job.serverId && job.token);
    if (queued) return queued;
    try {
      const value = JSON.parse(window.localStorage.getItem(LAST_SESSION_KEY) ?? 'null') as Partial<PendingJob> | null;
      if (value?.serverId && typeof value.serverId === 'string' && typeof value.token === 'string' && tokenPattern.test(value.token)) {
        return value as PendingJob;
      }
    } catch {
      // Corrupt capability snapshots are ignored; the local learning record remains usable.
    }
    return undefined;
  }

  /** Reads server-owned rewards using the capability token created for a play session. */
  public async readRewards(): Promise<RewardSnapshot | null> {
    if (typeof window === 'undefined') return null;
    const job = this.latestServerSession();
    if (!job?.serverId) return null;
    try {
      const response = await fetch(`${API_BASE}/api/sessions/${job.serverId}/rewards`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${job.token}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return null;
      return await response.json() as RewardSnapshot;
    } catch {
      return null;
    }
  }

  public async markThemeDiscovered(themeSlug: string): Promise<RewardSnapshot | null> {
    if (!ENABLED || typeof window === 'undefined') return null;
    const job = this.latestServerSession();
    if (!job?.serverId) return null;
    try {
      const response = await fetch(`${API_BASE}/api/sessions/${job.serverId}/themes/${encodeURIComponent(themeSlug)}/discover`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${job.token}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return null;
      return await response.json() as RewardSnapshot;
    } catch {
      return null;
    }
  }

  public flush(force = false): Promise<void> {
    if (
      !ENABLED ||
      typeof window === 'undefined'
    ) {
      return Promise.resolve();
    }

    if (this.inFlight) {
      return this.inFlight;
    }

    if (
      this.queue.length === 0 ||
      (!force && Date.now() < this.retryAt)
    ) {
      return Promise.resolve();
    }

    this.status = 'pending';

    this.inFlight = this.sendPending()
      .catch(error => {
        this.retryAt = Date.now() + RETRY_DELAY_MS;

        this.warnOffline();

        console.warn(
          '학습 놀이 DB 동기화 대기:',
          error,
        );
      })
      .finally(() => {
        this.inFlight = undefined;
        this.persist();
      });

    return this.inFlight;
  }

  private async sendPending(): Promise<void> {
    const institution = readInstitutionPlay();
    let guestPlayerId: string | undefined;
    if (!institution) {
      const guest = await fetch(`${API_BASE}/api/guest/session`, { credentials: 'include', signal: AbortSignal.timeout(8000) });
      if (!guest.ok) throw new Error('Guest session unavailable');
      guestPlayerId = (await guest.json() as { player_id?: string }).player_id;
      if (!guestPlayerId || !uuidPattern.test(guestPlayerId)) throw new Error('Invalid guest session');
    }
    for (const job of [...this.queue]) {
      job.playerId = institution?.playerId ?? guestPlayerId!;
      const contract = contracts[job.gameId];

      if (!contract) {
        throw new Error(
          `Unknown learning game: ${job.gameId}`,
        );
      }

      if (!job.serverId) {
        const institution = readInstitutionPlay();
        const session = await this.post(
          '/api/sessions',
          {
            activity_slug: contract.slug,
            activity_version: contract.version,
            client_session_id: job.clientId,
            player_id: job.playerId,
            session_token: job.token,
            ...(institution?.playerId === job.playerId ? { institution_play_token: institution.token } : {}),
            mode: contract.mode,
            details: {},
          },
        );

        if (!uuidPattern.test(session.id)) {
          throw new Error(
            'Invalid session acknowledgement',
          );
        }

        job.serverId = session.id;
        try {
          window.localStorage.setItem(LAST_SESSION_KEY, JSON.stringify({ serverId: job.serverId, token: job.token }));
        } catch {
          this.warnOffline();
        }
        this.persist();
      }

      while (job.events.length > 0) {
        const event = job.events[0];

        const stored = await this.post(
          `/api/sessions/${job.serverId}/events`,
          event,
          job.token,
        );

        if (
          !uuidPattern.test(stored.id) ||
          stored.client_event_id !== event.client_event_id
        ) {
          throw new Error(
            'Invalid event acknowledgement',
          );
        }

        const awarded = stored.reward_delta?.awarded_badges ?? [];
        const unlocked = stored.reward_delta?.unlocked_themes ?? [];
        if (awarded.length > 0 || unlocked.length > 0) {
          const snapshot = await this.readRewards();
          if (snapshot) {
            window.dispatchEvent(new CustomEvent('pikipick:rewards-updated', { detail: snapshot }));
            if (awarded.length > 0) {
              publishAwardedBadges(awarded);
              window.dispatchEvent(new CustomEvent('pikipick:badge-earned', {
                detail: { slugs: awarded, snapshot },
              }));
            }
          }
        }

        job.events.shift();
        this.persist();
      }

      if (job.closed) {
        this.queue = this.queue.filter(
          item => item !== job,
        );

        this.persist();
      }
    }

    this.warned = false;
    this.retryAt = 0;

    this.status = this.queue.some(
      job =>
        !job.serverId ||
        job.events.length > 0,
    )
      ? 'pending'
      : 'synced';
  }
}

export const learningRecordingService =
  new LearningRecordingService();
