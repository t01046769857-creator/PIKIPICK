import { apiBase } from '../apiBase';
import { fetchContentCatalog } from './contentCatalog';
import { parseDailyGuidance, parseDailyPlan, parseInstitutionHandoffResponse, type DailyGuidance,
  type InstitutionHandoffResponse } from './dailyApiContract';
import { clearInstitutionPlay, prepareInstitutionHandoff, saveInstitutionPlay,
  type InstitutionHandoffResult, type InstitutionPlayHandoff } from './institutionPlay';

export type ParticipantPlanItem = {
  id: string;
  activitySlug: string;
  activityVersionId: string;
  activityVersion: string;
  title: string;
  position: number;
  status: 'pending' | 'in_progress' | 'completed' | 'paused' | 'cancelled';
  currentProblem?: { roundId: string; ordinal: number; level: number; problemIndex: number; decisionId: string;
    personalTimeBaselineMs?: number | null; personalTimeSampleCount?: number;
    helpState?: { helpRequested: boolean; consecutiveValidErrors: number; actualHintShown: boolean; hintOpen: boolean;
      postHintValidErrors: number; hintEmphasisDue: boolean; helpReviewDue: boolean; answerRevealed: boolean;
      answerRevealSuggested: boolean; activeElapsedMs: number | null;
      timeQuality: 'client_monotonic_foreground' | 'unavailable' } };
  roundProgress?: { confirmed: number; completed: number; remaining: number };
};

export type ParticipantDailyPlan = {
  id: string;
  localDate: string;
  dataOrigin: 'actual' | 'synthetic';
  items: ParticipantPlanItem[];
};

const planStates = new Set(['pending', 'in_progress', 'completed', 'paused', 'cancelled']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function reviewDate(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts();
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export async function readParticipantDailyPlan(
  handoff: InstitutionPlayHandoff,
  fetcher: typeof fetch = fetch,
): Promise<ParticipantDailyPlan> {
  if (!handoff.planId || !handoff.planItemId || !handoff.activitySlug || handoff.expiresAt <= new Date().toISOString()) {
    throw new Error('PLAN_HANDOFF_INVALID');
  }
  const date = reviewDate();
  const [planResponse, activitiesResponse, catalog] = await Promise.all([
    fetcher(`${apiBase}/api/v1/daily/children/${encodeURIComponent(handoff.playerId)}/plans/${date}`, {
      headers: { 'X-Institution-Play-Token': handoff.token }, cache: 'no-store',
    }),
    fetcher(`${apiBase}/api/activities`, { cache: 'no-store' }),
    fetchContentCatalog(fetcher),
  ]);
  if (!planResponse.ok) throw new Error(`PLAN_READ_${planResponse.status}`);
  if (!activitiesResponse.ok) throw new Error(`ACTIVITY_CATALOG_${activitiesResponse.status}`);
  const [planJson, activityValue]: [unknown, unknown] = await Promise.all([
    planResponse.json(), activitiesResponse.json(),
  ]);
  let planValue: unknown;
  try {
    planValue = parseDailyPlan(planJson);
  } catch {
    throw new Error('PLAN_RESPONSE_INVALID');
  }
  if (!isObject(planValue) || planValue.id !== handoff.planId || planValue.local_date !== date
      || !Array.isArray(planValue.items) || !isObject(activityValue)
      || !Array.isArray(activityValue.activities)
      || (planValue.data_origin !== 'actual' && planValue.data_origin !== 'synthetic')) {
    throw new Error('PLAN_RESPONSE_INVALID');
  }

  const slugByVersion = new Map<string, { slug: string; title: string; version: string }>();
  const titleBySlug = new Map((catalog ?? []).map(content => [content.slug, content.title]));
  for (const activity of activityValue.activities) {
    if (!isObject(activity) || typeof activity.slug !== 'string' || typeof activity.title !== 'string'
        || !Array.isArray(activity.versions)) throw new Error('ACTIVITY_CATALOG_INVALID');
    for (const version of activity.versions) {
      if (!isObject(version) || typeof version.id !== 'string' || typeof version.version !== 'string') throw new Error('ACTIVITY_VERSION_INVALID');
      slugByVersion.set(version.id, { slug: activity.slug,
        title: titleBySlug.get(activity.slug) ?? activity.title, version: version.version });
    }
  }

  const items = planValue.items.map((candidate): ParticipantPlanItem => {
    if (!isObject(candidate) || typeof candidate.id !== 'string'
        || typeof candidate.activity_version_id !== 'string'
        || typeof candidate.position !== 'number' || typeof candidate.status !== 'string'
        || !planStates.has(candidate.status)) throw new Error('PLAN_ITEM_INVALID');
    const activity = slugByVersion.get(candidate.activity_version_id);
    if (!activity) throw new Error('PLAN_ACTIVITY_UNAVAILABLE');
    const config = isObject(candidate.configuration) ? candidate.configuration : {};
    const raw = config.current_problem ?? config.first_problem;
    const progress = candidate.round_progress;
    let roundProgress: ParticipantPlanItem['roundProgress'];
    if (progress !== undefined && progress !== null) {
      if (!isObject(progress) || !Number.isInteger(progress.confirmed) || !Number.isInteger(progress.completed)
          || !Number.isInteger(progress.remaining) || Number(progress.confirmed) < 1 || Number(progress.completed) < 0
          || Number(progress.remaining) < 0 || Number(progress.completed) + Number(progress.remaining) !== progress.confirmed) {
        throw new Error('PLAN_PROGRESS_INVALID');
      }
      roundProgress = { confirmed: Number(progress.confirmed), completed: Number(progress.completed), remaining: Number(progress.remaining) };
    }
    let currentProblem: ParticipantPlanItem['currentProblem'];
    if (raw !== undefined) {
      if (!isObject(raw) || typeof raw.round_id !== 'string' || typeof raw.decision_id !== 'string'
          || !Number.isInteger(raw.round_ordinal) || !Number.isInteger(raw.level) || !Number.isInteger(raw.problem_index)
          || Number(raw.round_ordinal) < 1 || Number(raw.level) < 1 || Number(raw.problem_index) < 0
          || raw.activity_version_id !== candidate.activity_version_id) throw new Error('PLAN_PROBLEM_INVALID');
      const baseline = raw.personal_time_baseline_ms;
      const sampleCount = raw.personal_time_sample_count;
      if (baseline !== undefined && baseline !== null
          && (typeof baseline !== 'number' || !Number.isFinite(baseline) || baseline <= 0)) throw new Error('PLAN_PROBLEM_INVALID');
      if (sampleCount !== undefined && (!Number.isInteger(sampleCount) || Number(sampleCount) < 0)) throw new Error('PLAN_PROBLEM_INVALID');
      const rawHelp = raw.help_state;
      let helpState: NonNullable<ParticipantPlanItem['currentProblem']>['helpState'];
      if (rawHelp !== undefined) {
        if (!isObject(rawHelp) || !Number.isInteger(rawHelp.consecutive_valid_errors)
            || Number(rawHelp.consecutive_valid_errors) < 0 || typeof rawHelp.actual_hint_shown !== 'boolean'
            || !Number.isInteger(rawHelp.post_hint_valid_errors) || Number(rawHelp.post_hint_valid_errors) < 0
            || typeof rawHelp.hint_emphasis_due !== 'boolean' || typeof rawHelp.answer_revealed !== 'boolean'
            || typeof rawHelp.answer_reveal_suggested !== 'boolean') {
          throw new Error('PLAN_PROBLEM_INVALID');
        }
        const activeElapsed = rawHelp.active_elapsed_ms;
        const timeQuality = rawHelp.time_quality ?? (activeElapsed === null || activeElapsed === undefined
          ? 'unavailable' : 'client_monotonic_foreground');
        if ((activeElapsed !== null && activeElapsed !== undefined
              && (!Number.isSafeInteger(activeElapsed) || Number(activeElapsed) < 0))
            || !['client_monotonic_foreground', 'unavailable'].includes(String(timeQuality))) {
          throw new Error('PLAN_PROBLEM_INVALID');
        }
        helpState = { consecutiveValidErrors: Number(rawHelp.consecutive_valid_errors),
          helpRequested: rawHelp.help_requested === true || rawHelp.actual_hint_shown === true,
          actualHintShown: rawHelp.actual_hint_shown, postHintValidErrors: Number(rawHelp.post_hint_valid_errors),
          hintOpen: rawHelp.hint_open === true,
          hintEmphasisDue: rawHelp.hint_emphasis_due, answerRevealed: rawHelp.answer_revealed,
          helpReviewDue: rawHelp.help_review_due === true,
          answerRevealSuggested: rawHelp.answer_reveal_suggested,
          activeElapsedMs: activeElapsed === null || activeElapsed === undefined ? null : Number(activeElapsed),
          timeQuality: timeQuality as NonNullable<ParticipantPlanItem['currentProblem']>['helpState'] extends infer State
            ? State extends { timeQuality: infer Quality } ? Quality : never : never };
      }
      currentProblem = { roundId: raw.round_id, ordinal: Number(raw.round_ordinal), level: Number(raw.level),
        problemIndex: Number(raw.problem_index), decisionId: raw.decision_id,
        ...(baseline !== undefined ? { personalTimeBaselineMs: baseline as number | null } : {}),
        ...(sampleCount !== undefined ? { personalTimeSampleCount: Number(sampleCount) } : {}),
        ...(helpState ? { helpState } : {}) };
    }
    return { id: candidate.id, activitySlug: activity.slug, activityVersionId: candidate.activity_version_id,
      activityVersion: activity.version, title: activity.title,
      position: candidate.position, status: candidate.status as ParticipantPlanItem['status'],
      ...(currentProblem ? { currentProblem } : {}), ...(roundProgress ? { roundProgress } : {}) };
  }).sort((left, right) => left.position - right.position);

  const selected = items.find(item => item.id === handoff.planItemId);
  const nextItem = items.find(item => !['completed', 'cancelled'].includes(item.status));
  const completedAndConfirmed = selected?.status === 'completed' && selected.roundProgress?.remaining === 0;
  if (!selected || selected.activitySlug !== handoff.activitySlug
      || !(completedAndConfirmed || (['pending', 'paused', 'in_progress'].includes(selected.status) && nextItem?.id === selected.id))) {
    throw new Error('PLAN_ITEM_NOT_AVAILABLE');
  }
  return { id: planValue.id, localDate: planValue.local_date,
    dataOrigin: planValue.data_origin, items };
}

export async function readParticipantGuidance(
  handoff: InstitutionPlayHandoff,
  feature: string,
  version: string,
  fetcher: typeof fetch = fetch,
): Promise<DailyGuidance> {
  if (!handoff.playerId || handoff.expiresAt <= new Date().toISOString()
      || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(feature)
      || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/.test(version)) {
    throw new Error('GUIDANCE_REQUEST_INVALID');
  }
  const response = await fetcher(`${apiBase}/api/v1/daily/children/${encodeURIComponent(handoff.playerId)}`
    + `/guidance/${encodeURIComponent(feature)}/${encodeURIComponent(version)}`, {
      headers: { 'X-Institution-Play-Token': handoff.token }, cache: 'no-store',
    });
  if (!response.ok) throw new Error(`GUIDANCE_READ_${response.status}`);
  let value: DailyGuidance;
  try { value = parseDailyGuidance(await response.json()); }
  catch { throw new Error('GUIDANCE_RESPONSE_INVALID'); }
  if (value.player_id !== handoff.playerId || value.feature !== feature || value.version !== version) {
    throw new Error('GUIDANCE_RESPONSE_SCOPE_MISMATCH');
  }
  return value;
}

export type GuidanceEventKind = 'shown' | 'help_requested' | 'independent' | 'tutorial_completed';

export async function recordParticipantGuidance(
  handoff: InstitutionPlayHandoff,
  feature: string,
  version: string,
  kind: GuidanceEventKind,
  clientEventId: string,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  if (!uuid.test(clientEventId)) throw new Error('GUIDANCE_EVENT_ID_INVALID');
  const response = await fetcher(`${apiBase}/api/v1/daily/children/${encodeURIComponent(handoff.playerId)}/guidance/events`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Institution-Play-Token': handoff.token },
    body: JSON.stringify({ client_event_id: clientEventId, feature, version, kind }),
  });
  if (!response.ok) throw new Error(`GUIDANCE_WRITE_${response.status}`);
  const receipt: unknown = await response.json();
  if (!isObject(receipt) || receipt.id !== clientEventId || receipt.recorded !== true) {
    throw new Error('GUIDANCE_RECEIPT_INVALID');
  }
}

export async function requestNextPlanActivity(
  handoff: InstitutionPlayHandoff,
  sessionId: string,
  sessionToken: string,
  fetcher: typeof fetch = fetch,
): Promise<InstitutionHandoffResult> {
  if (!handoff.planId || !handoff.planItemId || !uuid.test(sessionId) || sessionToken.length < 32) {
    throw new Error('PLAN_HANDOFF_INVALID');
  }
  const pending = prepareInstitutionHandoff(handoff);
  const request = pending.pendingHandoff;
  if (!request) throw new Error('PLAN_HANDOFF_RETRY_UNAVAILABLE');
  const response = await fetcher(`${apiBase}/api/sessions/${sessionId}/handoff`, {
    method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}`,
      'X-Institution-Play-Token': pending.token },
    body: JSON.stringify({ request_id: request.requestId, next_lease_token: request.leaseToken }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`PLAN_HANDOFF_${response.status}`);
  let value: InstitutionHandoffResponse;
  try { value = parseInstitutionHandoffResponse(await response.json()); }
  catch { throw new Error('PLAN_HANDOFF_RESPONSE_INVALID'); }
  if (value.next_item === null) {
    clearInstitutionPlay();
    return { nextItem: null, recovered: value.recovered };
  }
  if (!value.institution_play_token || !/^[A-Za-z0-9_-]{43,128}$/.test(value.institution_play_token)
      || !value.expires_at) throw new Error('PLAN_HANDOFF_RESPONSE_INVALID');
  const expiresAt = Date.parse(value.expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() || expiresAt > Date.parse(handoff.expiresAt)) {
    throw new Error('PLAN_HANDOFF_EXPIRY_INVALID');
  }
  saveInstitutionPlay({ token: value.institution_play_token, playerId: handoff.playerId,
    expiresAt: new Date(expiresAt).toISOString(), planId: handoff.planId, planItemId: value.next_item.id,
    activitySlug: value.next_item.activity_slug });
  return { nextItem: { id: value.next_item.id, activityVersionId: value.next_item.activity_version_id,
    activitySlug: value.next_item.activity_slug, title: value.next_item.title }, recovered: value.recovered };
}
