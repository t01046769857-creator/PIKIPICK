
import { apiBase } from '../../apiBase';
import type { LearningGameId } from './types';
import type { MukTurn } from './mukJjiPpa';
import { institutionPlanLink, readInstitutionPlay, type InstitutionPlanLink } from '../institutionPlay';
import { readParticipantDailyPlan, requestNextPlanActivity } from '../participantPlan';
import { type AwardReceipt, activeRewardPlayerId, publishAwardedBadges, receiptBadges, readRewardSession, rememberRewardSession } from '../rewards/rewardEventBuffer';
import { parseSupportInteractionReceipt, parseSupportInteractionRequest,
  type SupportInteractionReceipt, type SupportInteractionRequest } from '../dailyApiContract';
import { recordConfirmedGuestParticipation } from '../adaptiveGuidance';

const API_BASE = apiBase;

const ENABLED =
  import.meta.env.VITE_LEARNING_API_RECORDING_ENABLED === 'true';

const PLAYER_KEY = 'pikipick.api.player.v1';
const OUTBOX_KEY = 'pikipick.learning.api.outbox.v1';
const SUPPORT_EVENT_PREFIX = 'pikipick.learning.support-event.v1';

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
  durationMs?: number;
  roundActiveElapsedMs?: number;
  helpStage?: 'hint' | 'answer_revealed';
}

interface ApiEvent {
  client_event_id: string;
  sequence: number;
  event_type: 'round_result' | 'muk_turn' | 'session_ended' | 'creative_activity_started' | 'creative_work_saved' | 'creative_work_completed';
  occurred_at: string;
  round_index?: number;
  success?: boolean;
  duration_ms?: number;
  details: Record<string, unknown>;
}

interface PendingJob {
  clientId: string;
  playerId: string;
  gameId: RecordingGameId;
  token: string;
  institutionToken?: string;
  planLink?: InstitutionPlanLink;
  planLinked?: boolean;
  firstProblem?: PlannedFirstProblem;
  serverId?: string;
  closed: boolean;
  mukMatch?: boolean;
  nextSequence: number;
  events: ApiEvent[];
}

interface ApiResponse extends AwardReceipt {
  id: string;
  client_event_id?: string;
  configuration?: Record<string, unknown>;
  received_at?: string;
}

export interface PlannedHelpState {
  helpRequested: boolean;
  consecutiveValidErrors: number;
  actualHintShown: boolean;
  hintOpen: boolean;
  postHintValidErrors: number;
  hintEmphasisDue: boolean;
  helpReviewDue: boolean;
  answerRevealed: boolean;
  answerRevealSuggested: boolean;
  activeElapsedMs: number | null;
  timeQuality: 'client_monotonic_foreground' | 'unavailable';
}

export interface PlannedFirstProblem {
  round_id: string;
  round_ordinal: number;
  level: number;
  problem_index: number;
  activity_version_id: string;
  personal_time_baseline_ms?: number | null;
  personal_time_sample_count?: number;
  helpState?: PlannedHelpState;
}
export type PlannedActivityStart = PlannedFirstProblem | { completed: true };

export type PlannedSupportKind = SupportInteractionRequest['kind'];
export type PlannedSupportReceipt = SupportInteractionReceipt;

function parseFirstProblem(value: unknown): PlannedFirstProblem {
  if (!value || typeof value !== 'object') throw new Error('FIRST_PROBLEM_MISSING');
  const row = value as Partial<PlannedFirstProblem>;
  if (!row.round_id || !uuidPattern.test(row.round_id) || !row.activity_version_id || !uuidPattern.test(row.activity_version_id)
      || !Number.isInteger(row.round_ordinal) || (row.round_ordinal ?? 0) < 1 || !Number.isInteger(row.level) || (row.level ?? 0) < 1
      || !Number.isInteger(row.problem_index) || (row.problem_index ?? -1) < 0) throw new Error('FIRST_PROBLEM_INVALID');
  if (row.personal_time_baseline_ms !== undefined && row.personal_time_baseline_ms !== null
      && (typeof row.personal_time_baseline_ms !== 'number' || !Number.isFinite(row.personal_time_baseline_ms)
        || row.personal_time_baseline_ms <= 0)) throw new Error('FIRST_PROBLEM_INVALID');
  if (row.personal_time_sample_count !== undefined
      && (!Number.isInteger(row.personal_time_sample_count) || (row.personal_time_sample_count ?? -1) < 0)) {
    throw new Error('FIRST_PROBLEM_INVALID');
  }
  const rawHelp = (value as Record<string, unknown>).help_state ?? row.helpState;
  let helpState: PlannedHelpState | undefined;
  if (rawHelp !== undefined) {
    if (!rawHelp || typeof rawHelp !== 'object' || Array.isArray(rawHelp)) throw new Error('FIRST_PROBLEM_INVALID');
    const help = rawHelp as Record<string, unknown>;
    const errors = help.consecutive_valid_errors ?? help.consecutiveValidErrors;
    const hinted = help.actual_hint_shown ?? help.actualHintShown;
    const postHint = help.post_hint_valid_errors ?? help.postHintValidErrors;
    const emphasis = help.hint_emphasis_due ?? help.hintEmphasisDue;
    const answerRevealed = help.answer_revealed ?? help.answerRevealed;
    const reveal = help.answer_reveal_suggested ?? help.answerRevealSuggested;
    const requested = help.help_requested ?? help.helpRequested ?? hinted;
    const hintOpen = help.hint_open ?? help.hintOpen ?? false;
    const helpReviewDue = help.help_review_due ?? help.helpReviewDue ?? false;
    const activeElapsed = help.active_elapsed_ms ?? help.activeElapsedMs ?? null;
    const timeQuality = help.time_quality ?? help.timeQuality ?? 'unavailable';
    if (!Number.isInteger(errors) || Number(errors) < 0 || typeof hinted !== 'boolean'
        || !Number.isInteger(postHint) || Number(postHint) < 0
        || typeof emphasis !== 'boolean' || typeof answerRevealed !== 'boolean' || typeof reveal !== 'boolean'
        || typeof requested !== 'boolean' || typeof hintOpen !== 'boolean' || typeof helpReviewDue !== 'boolean'
        || (activeElapsed !== null && (!Number.isSafeInteger(activeElapsed) || Number(activeElapsed) < 0))
        || !['client_monotonic_foreground', 'unavailable'].includes(String(timeQuality))) throw new Error('FIRST_PROBLEM_INVALID');
    helpState = { helpRequested: requested, consecutiveValidErrors: Number(errors), actualHintShown: hinted,
      hintOpen,
      postHintValidErrors: Number(postHint), hintEmphasisDue: emphasis,
      helpReviewDue, answerRevealed, answerRevealSuggested: reveal,
      activeElapsedMs: activeElapsed as number | null,
      timeQuality: timeQuality as PlannedHelpState['timeQuality'] };
  }
  return { ...row, ...(helpState ? { helpState } : {}) } as PlannedFirstProblem;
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
      event.event_type === 'muk_turn' ||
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
    (job.institutionToken === undefined || (typeof job.institutionToken === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(job.institutionToken))) &&
    (job.planLink === undefined || (!!job.planLink && uuidPattern.test(job.planLink.playerId)
      && uuidPattern.test(job.planLink.planId) && uuidPattern.test(job.planLink.itemId)
      && typeof job.planLink.token === 'string' && job.planLink.token.length >= 32)) &&
    (job.planLinked === undefined || typeof job.planLinked === 'boolean') &&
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
    if (answer.durationMs !== undefined) event.duration_ms = answer.durationMs;

    event.details = {
      problem_id: answer.problemId,
      level: answer.level,
      attempt_index: answer.attemptIndex,
      rule_id: answer.ruleId,
      used_hint: answer.usedHint,
      ...(answer.helpStage ? { help_stage: answer.helpStage } : {}),
      ...(answer.roundActiveElapsedMs !== undefined ? {
        round_active_elapsed_ms: answer.roundActiveElapsedMs,
        time_quality: 'client_monotonic_foreground',
      } : {}),
      ...(answer.durationMs !== undefined ? { duration_measure: 'visible_problem_attempt_interval' } : {}),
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

  private inFlight: Promise<boolean> | undefined;

  private retryAt = 0;

  private supportRequests = new Map<string, Promise<PlannedSupportReceipt>>();

  private warned = false;

  public status: LearningRecordingStatus =
    ENABLED ? 'idle' : 'disabled';

  constructor() {
    if (!ENABLED || typeof window === 'undefined') {
      return;
    }

    this.queue = readQueue();

    // Restore only the same still-authorized plan; do not revive ended jobs.
    const currentPlan = institutionPlanLink(readInstitutionPlay());
    for (const job of this.queue) {
      if (!job.closed) {
        if (job.planLink && currentPlan && job.planLink.playerId === currentPlan.playerId
            && job.planLink.planId === currentPlan.planId && job.planLink.itemId === currentPlan.itemId
            && job.planLink.token === currentPlan.token && !this.active.has(job.gameId)) {
          this.active.set(job.gameId, job);
        } else {
          this.finish(job);
        }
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

  public async preparePlannedActivity(gameId: LearningGameId): Promise<PlannedActivityStart> {
    const handoff = institutionPlanLink(readInstitutionPlay());
    if (!handoff) throw new Error('PLAN_HANDOFF_MISSING');
    const job = this.getOrCreateJob(gameId);
    if (!job?.planLink || job.planLink.itemId !== handoff.itemId) throw new Error('PLAN_JOB_UNAVAILABLE');
    this.persist();
    const flushed = await this.flush(true);
    if (!flushed) throw new Error('PLAN_EVENTS_NOT_CONFIRMED');
    if (!job.planLinked && this.status !== 'offline') {
      const retried = await this.flush(true);
      if (!retried) throw new Error('PLAN_EVENTS_NOT_CONFIRMED');
    }
    if (!job.planLinked || !job.firstProblem) throw new Error('PLAN_START_UNAVAILABLE');
    const currentHandoff = readInstitutionPlay();
    if (!currentHandoff) throw new Error('PLAN_HANDOFF_MISSING');
    const plan = await readParticipantDailyPlan(currentHandoff);
    const item = plan.items.find(value => value.id === handoff.itemId);
    if (!item) throw new Error('PLAN_ITEM_UNAVAILABLE');
    if (item.status === 'completed' && item.roundProgress?.remaining === 0) return { completed: true };
    if (item.currentProblem) return parseFirstProblem({
      round_id: item.currentProblem.roundId, round_ordinal: item.currentProblem.ordinal,
      level: item.currentProblem.level, problem_index: item.currentProblem.problemIndex,
      activity_version_id: item.activityVersionId,
      personal_time_baseline_ms: item.currentProblem.personalTimeBaselineMs,
      personal_time_sample_count: item.currentProblem.personalTimeSampleCount,
      help_state: item.currentProblem.helpState,
    });
    return parseFirstProblem(job.firstProblem);
  }

  private getOrCreateJob(gameId: RecordingGameId): PendingJob | null {
    const active = this.active.get(gameId);
    if (active) return active;
    let playerId: string | null = null;
    const institution = readInstitutionPlay();
    try {
      playerId = institution?.playerId ?? window.localStorage.getItem(PLAYER_KEY);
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
      ...(institution ? { institutionToken: institution.token } : {}),
      ...(institutionPlanLink(institution) ? { planLink: institutionPlanLink(institution) } : {}),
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
      (answer.durationMs !== undefined && (!Number.isSafeInteger(answer.durationMs) || answer.durationMs < 0 || answer.durationMs > 2147483647)) ||
      (answer.roundActiveElapsedMs !== undefined && (!Number.isSafeInteger(answer.roundActiveElapsedMs) || answer.roundActiveElapsedMs < 0 || answer.roundActiveElapsedMs > 2147483647)) ||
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

  /** Persist a planned-round support transition before exposing it in the UI. */
  public recordPlannedSupport(gameId: LearningGameId, roundId: string, kind: PlannedSupportKind,
                              activeElapsedMs?: number): Promise<PlannedSupportReceipt> {
    if (!ENABLED || typeof window === 'undefined') return Promise.reject(new Error('PLAN_RECORDING_DISABLED'));
    if (!uuidPattern.test(roundId) || (activeElapsedMs !== undefined
        && (!Number.isSafeInteger(activeElapsedMs) || activeElapsedMs < 0 || activeElapsedMs > 2147483647))) {
      return Promise.reject(new Error('SUPPORT_EVENT_INVALID'));
    }
    const handoff = readInstitutionPlay();
    const link = institutionPlanLink(handoff);
    const job = this.active.get(gameId);
    if (!handoff || !link || !job?.serverId || !job.planLinked || !job.planLink
        || job.planLink.itemId !== link.itemId || job.planLink.planId !== link.planId
        || job.planLink.playerId !== link.playerId || job.institutionToken !== handoff.token) {
      return Promise.reject(new Error('PLAN_SESSION_UNAVAILABLE'));
    }
    const key = `${job.serverId}:${roundId}:${kind}`;
    const existingRequest = this.supportRequests.get(key);
    if (existingRequest) return existingRequest;
    const request = (async () => {
      // Drain queued round results first so the server-owned event sequence
      // cannot collide with the browser outbox sequence.
      const flushed = await this.flush(true);
      if (!flushed || job.events.length || this.status === 'offline') throw new Error('PLAN_EVENTS_NOT_CONFIRMED');
      const storageKey = `${SUPPORT_EVENT_PREFIX}:${key}`;
      let clientEventId: string | null = null;
      let requestElapsedMs = activeElapsedMs;
      try {
        const saved = window.localStorage.getItem(storageKey);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const record = parsed as Record<string, unknown>;
            if (typeof record.client_event_id === 'string' && uuidPattern.test(record.client_event_id)
                && record.kind === kind && record.round_id === roundId
                && (record.active_elapsed_ms === undefined || Number.isSafeInteger(record.active_elapsed_ms))) {
              clientEventId = record.client_event_id;
              requestElapsedMs = record.active_elapsed_ms as number | undefined;
            }
          }
        }
        if (!clientEventId) {
          clientEventId = crypto.randomUUID();
          window.localStorage.setItem(storageKey, JSON.stringify({ client_event_id: clientEventId, kind,
            round_id: roundId, ...(activeElapsedMs !== undefined ? { active_elapsed_ms: activeElapsedMs } : {}) }));
        }
      } catch {
        throw new Error('SUPPORT_RETRY_ID_UNAVAILABLE');
      }
      const body = parseSupportInteractionRequest({ client_event_id: clientEventId, kind,
        ...(requestElapsedMs !== undefined ? { active_elapsed_ms: requestElapsedMs } : {}) });
      const rawResponse = await this.post(
        `/api/v1/daily/children/${encodeURIComponent(link.playerId)}/plans/${encodeURIComponent(link.planId)}` +
        `/items/${encodeURIComponent(link.itemId)}/rounds/${encodeURIComponent(roundId)}/support`,
        body, undefined, job.institutionToken,
      );
      let receipt: PlannedSupportReceipt;
      try {
        receipt = parseSupportInteractionReceipt(rawResponse);
      } catch {
        throw new Error('SUPPORT_EVENT_ACK_INVALID');
      }
      if (receipt.sequence < 1 || receipt.client_event_id !== clientEventId || receipt.round_id !== roundId) {
        throw new Error('SUPPORT_EVENT_ACK_INVALID');
      }
      job.nextSequence = Math.max(job.nextSequence, receipt.sequence + 1);
      window.localStorage.removeItem(storageKey);
      this.persist();
      return receipt;
    })().finally(() => this.supportRequests.delete(key));
    this.supportRequests.set(key, request);
    return request;
  }

  /** One free match per session. A retry flushes the same queued id, never another turn. */
  public async recordMukTurn(turn: MukTurn, sequence: number): Promise<boolean> {
    if (!ENABLED) return true;
    if (readInstitutionPlay()) throw new Error('FREE_MATCH_REQUIRED');
    const game = 'MUK_JJI_PPA';
    const job = this.getOrCreateJob(game);
    if (!job || job.closed || job.institutionToken || job.nextSequence !== sequence ||
        (sequence > 1 && !job.mukMatch) || totalPendingEvents(this.queue) >= MAX_TOTAL_EVENTS - 1) {
      throw new Error('MATCH_NOT_QUEUED');
    }
    job.mukMatch = true;
    job.events.push({ client_event_id: crypto.randomUUID(), sequence: job.nextSequence++,
      event_type: 'muk_turn', occurred_at: new Date().toISOString(), details: { ...turn } });
    if (turn.winner) {
      this.finish(job);
      this.active.delete(game);
    }
    this.persist();
    return this.confirmMukTurn();
  }

  public async confirmMukTurn(): Promise<boolean> {
    if (!await this.flush(true)) return false;
    // A preceding practice session may have been draining a different queue snapshot.
    if (this.queue.some(job => job.mukMatch && job.events.length)) await this.flush(true);
    return !this.queue.some(job => job.mukMatch && job.events.length);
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

  /** Finalizes a completed planned session and atomically hands off its next item. */
  public async handoffCompletedPlan(gameId: RecordingGameId) {
    if (!ENABLED || typeof window === 'undefined') throw new Error('PLAN_RECORDING_DISABLED');
    const handoff = readInstitutionPlay();
    const link = institutionPlanLink(handoff);
    const job = this.active.get(gameId) ?? [...this.queue].reverse().find(candidate =>
      candidate.gameId === gameId && candidate.planLink?.itemId === link?.itemId && !candidate.closed);
    if (!handoff || !link || !job || !job.serverId || !job.planLinked
        || job.planLink?.playerId !== link.playerId || job.planLink.planId !== link.planId
        || job.planLink.itemId !== link.itemId) throw new Error('PLAN_SESSION_UNAVAILABLE');
    const flushed = await this.flush(true);
    if (!flushed || job.events.length || this.status === 'offline') throw new Error('PLAN_EVENTS_NOT_CONFIRMED');
    const result = await requestNextPlanActivity(handoff, job.serverId, job.token);
    this.active.delete(gameId);
    this.queue = this.queue.filter(candidate => candidate !== job);
    this.persist();
    return result;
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
    institutionToken?: string,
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
          ...(institutionToken ? { 'X-Institution-Play-Token': institutionToken } : {}),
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

  private latestServerSession(): Pick<PendingJob, 'serverId' | 'token'> | undefined {
    const value = readRewardSession();
    if (typeof value?.serverId === 'string' && uuidPattern.test(value.serverId)
      && typeof value.token === 'string' && tokenPattern.test(value.token)) {
      return { serverId: value.serverId, token: value.token };
    }
    const owner = activeRewardPlayerId();
    return [...this.queue].reverse().find(job => job.serverId && job.token && job.playerId === owner);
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

  public flush(force = false): Promise<boolean> {
    if (
      !ENABLED ||
      typeof window === 'undefined'
    ) {
      return Promise.resolve(true);
    }

    if (this.inFlight) {
      return this.inFlight;
    }

    if (
      this.queue.length === 0 ||
      (!force && Date.now() < this.retryAt)
    ) {
      return Promise.resolve(this.queue.length === 0);
    }

    this.status = 'pending';

    this.inFlight = this.sendPending()
      .then(() => true)
      .catch(error => {
        this.retryAt = Date.now() + RETRY_DELAY_MS;

        this.warnOffline();

        console.warn(
          '학습 놀이 DB 동기화 대기:',
          error,
        );
        return false;
      })
      .finally(() => {
        this.inFlight = undefined;
        this.persist();
      });

    return this.inFlight;
  }

  private async sendPending(): Promise<void> {
    let guestPlayerId: string | undefined;
    if (this.queue.some(job => !job.serverId && !job.institutionToken)) {
      const guest = await fetch(`${API_BASE}/api/guest/session`, { credentials: 'include', signal: AbortSignal.timeout(8000) });
      if (!guest.ok) throw new Error('Guest session unavailable');
      guestPlayerId = (await guest.json() as { player_id?: string }).player_id;
      if (!guestPlayerId || !uuidPattern.test(guestPlayerId)) throw new Error('Invalid guest session');
    }
    for (const job of [...this.queue]) {
      if (!job.serverId && !job.institutionToken) job.playerId = guestPlayerId!;
      const contract = contracts[job.gameId];

      if (!contract) {
        throw new Error(
          `Unknown learning game: ${job.gameId}`,
        );
      }

      if (!job.serverId) {
        const session = await this.post(
          '/api/sessions',
          {
            activity_slug: contract.slug,
            activity_version: contract.version,
            client_session_id: job.clientId,
            player_id: job.playerId,
            session_token: job.token,
            ...(job.institutionToken ? { institution_play_token: job.institutionToken } : {}),
            ...(job.planLink ? { plan_id: job.planLink.planId, plan_item_id: job.planLink.itemId } : {}),
            mode: contract.mode,
            details: job.mukMatch ? { play_kind: 'muk_match' } : {},
          },
        );

        if (!uuidPattern.test(session.id)) {
          throw new Error(
            'Invalid session acknowledgement',
          );
        }

        job.serverId = session.id;
        if (job.planLink) {
          if (job.gameId !== 'EXPRESSION') job.firstProblem = parseFirstProblem(session.configuration?.first_problem);
          job.planLinked = true;
        }
        try {
          rememberRewardSession({ serverId: job.serverId, token: job.token, playerId: job.playerId },
            Boolean(job.institutionToken), window.localStorage);
        } catch {
          this.warnOffline();
        }
        this.persist();
      }

      if (job.planLink && !job.planLinked) {
        const linked = await this.post(
          `/api/v1/daily/children/${job.planLink.playerId}/plans/${job.planLink.planId}/items/${job.planLink.itemId}/start`,
          { session_id: job.serverId },
          undefined,
          job.planLink.token,
        );
        if (linked.configuration?.first_problem) job.firstProblem = parseFirstProblem(linked.configuration.first_problem);
        job.planLinked = true;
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

        const participationEvidence = event.event_type === 'round_result'
          || event.event_type === 'muk_turn'
          || event.event_type === 'creative_work_saved'
          || event.event_type === 'creative_work_completed';
        if (!job.institutionToken && participationEvidence && stored.received_at) {
          recordConfirmedGuestParticipation(job.playerId, contracts[job.gameId].slug, stored.received_at);
        }

        const awarded = receiptBadges(stored);
        const unlocked = stored.reward_delta?.unlocked_themes ?? [];
        if (awarded.length) publishAwardedBadges(awarded, job.playerId);
        if ((awarded.length || unlocked.length) && job.playerId === activeRewardPlayerId()) {
          const snapshot = await this.readRewards();
          if (snapshot && job.playerId === activeRewardPlayerId()) {
            window.dispatchEvent(new CustomEvent('pikipick:rewards-updated', { detail: snapshot }));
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
