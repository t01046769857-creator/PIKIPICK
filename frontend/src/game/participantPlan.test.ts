import { afterEach, expect, it, vi } from 'vitest';
import { readParticipantDailyPlan, readParticipantGuidance, recordParticipantGuidance, requestNextPlanActivity } from './participantPlan';
import type { InstitutionPlayHandoff } from './institutionPlay';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('validates the server plan before exposing its confirmed problem', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T03:00:00Z'));
  const planId = '11111111-1111-4111-8111-111111111111';
  const playerId = '22222222-2222-4222-8222-222222222222';
  const itemId = '44444444-4444-4444-8444-444444444444';
  const versionId = '55555555-5555-4555-8555-555555555555';
  const handoff = { planId, planItemId: itemId, playerId, activitySlug: 'finger-count',
    token: 'token', expiresAt: '2026-12-15T00:00:00Z' } as InstitutionPlayHandoff;
  const problem = { round_id: '66666666-6666-4666-8666-666666666666', round_ordinal: 2,
    level: 2, problem_index: 0, decision_id: '77777777-7777-4777-8777-777777777777', activity_version_id: versionId,
    personal_time_baseline_ms: 22000, personal_time_sample_count: 6,
    help_state: { help_requested: true, consecutive_valid_errors: 2, actual_hint_shown: true,
      hint_open: true, post_hint_valid_errors: 0, hint_emphasis_due: true, help_review_due: false,
      answer_revealed: false, answer_reveal_suggested: false, active_elapsed_ms: 3210,
      time_quality: 'client_monotonic_foreground' } };
  const plan = { id: planId, player_id: playerId, institution_id: '33333333-3333-4333-8333-333333333333',
    local_date: '2026-12-14', version: 1, data_origin: 'synthetic', max_child_added: 0,
    allowed_activity_version_ids: [], items: [{ id: itemId, activity_version_id: versionId,
      configuration: { current_problem: problem }, position: 0, origin: 'teacher_planned', status: 'in_progress', revision: 2,
      round_progress: { confirmed: 4, completed: 1, remaining: 3 } }] };
  const activities = { activities: [{ slug: 'finger-count', title: '수 세기', versions: [{ id: versionId, version: '1.0.0' }] }] };
  const fetcher = vi.fn(async (input: string | URL | Request) => new Response(JSON.stringify(
    String(input).includes('/api/activities') ? activities : plan), { status: 200 }));
  const result = await readParticipantDailyPlan(handoff, fetcher);
  expect(result.items[0].currentProblem).toMatchObject({ ordinal: 2, level: 2, problemIndex: 0,
    personalTimeBaselineMs: 22000, personalTimeSampleCount: 6,
    helpState: { consecutiveValidErrors: 2, helpRequested: true, actualHintShown: true, hintOpen: true,
      hintEmphasisDue: true, helpReviewDue: false, answerRevealed: false, activeElapsedMs: 3210,
      timeQuality: 'client_monotonic_foreground' } });
  expect(result.items[0].roundProgress).toEqual({ confirmed: 4, completed: 1, remaining: 3 });
  expect(result.items[0].activityVersion).toBe('1.0.0');
  const invalid = vi.fn(async (input: string | URL | Request) => new Response(JSON.stringify(
    String(input).includes('/api/activities') ? activities : { ...plan, institution_id: 'invalid' }), { status: 200 }));
  await expect(readParticipantDailyPlan(handoff, invalid)).rejects.toThrow('PLAN_RESPONSE_INVALID');
});

it('uses the published content title for assigned play when the activity row title is corrupted', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T03:00:00Z'));
  const planId = '11111111-1111-4111-8111-111111111111';
  const playerId = '22222222-2222-4222-8222-222222222222';
  const itemId = '44444444-4444-4444-8444-444444444444';
  const versionId = '55555555-5555-4555-8555-555555555555';
  const handoff = { planId, planItemId: itemId, playerId, activitySlug: 'finger-count',
    token: 'token', expiresAt: '2026-12-15T00:00:00Z' } as InstitutionPlayHandoff;
  const plan = { id: planId, player_id: playerId, institution_id: '33333333-3333-4333-8333-333333333333',
    local_date: '2026-12-14', version: 1, data_origin: 'synthetic', max_child_added: 0,
    allowed_activity_version_ids: [], items: [{ id: itemId, activity_version_id: versionId,
      configuration: {}, position: 0, origin: 'teacher_planned', status: 'pending', revision: 1 }] };
  const activities = { activities: [{ slug: 'finger-count', title: '???', versions: [{ id: versionId, version: '1.0.0' }] }] };
  const catalog = { contents: [{ id: 'FINGER_COUNT', slug: 'finger-count', title: '손가락 수 세기',
    status: 'PLAYABLE', metric_keys: [], book_topic: null }] };
  const fetcher = vi.fn(async (input: string | URL | Request) => {
    const path = String(input);
    const body = path.includes('/api/content-catalog') ? catalog
      : path.includes('/api/activities') ? activities : plan;
    return new Response(JSON.stringify(body), { status: 200 });
  });

  const result = await readParticipantDailyPlan(handoff, fetcher);

  expect(result.dataOrigin).toBe('synthetic');
  expect(result.items[0].title).toBe('손가락 수 세기');
});

it('reads guidance from the server for the matched child, activity and version', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T03:00:00Z'));
  const handoff = { planId: '11111111-1111-4111-8111-111111111111',
    planItemId: '44444444-4444-4444-8444-444444444444', playerId: '22222222-2222-4222-8222-222222222222',
    activitySlug: 'finger-count', token: 'x'.repeat(43), expiresAt: '2026-12-15T00:00:00Z' } as InstitutionPlayHandoff;
  const fetcher = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => new Response(JSON.stringify({ player_id: handoff.playerId,
    feature: 'finger-count', version: '1.0.0', participation_days: 3, tutorial_completed: true,
    guidance_level: 'partial', timezone: 'Asia/Seoul' }), { status: 200 }));

  const result = await readParticipantGuidance(handoff, 'finger-count', '1.0.0', fetcher);

  expect(result.guidance_level).toBe('partial');
  expect(String(fetcher.mock.calls[0][0])).toContain('/guidance/finger-count/1.0.0');
  expect(fetcher.mock.calls[0][1]?.headers).toMatchObject({ 'X-Institution-Play-Token': handoff.token });
});

it('does not claim a guidance event was saved without a matching server receipt', async () => {
  const handoff = { planId: '11111111-1111-4111-8111-111111111111',
    planItemId: '44444444-4444-4444-8444-444444444444', playerId: '22222222-2222-4222-8222-222222222222',
    activitySlug: 'finger-count', token: 'x'.repeat(43), expiresAt: '2026-12-15T00:00:00Z' } as InstitutionPlayHandoff;
  const eventId = '88888888-8888-4888-8888-888888888888';
  const fetcher = vi.fn(async () => new Response(JSON.stringify({ id: '99999999-9999-4999-8999-999999999999', recorded: true }),
    { status: 200 }));

  await expect(recordParticipantGuidance(handoff, 'finger-count', '1.0.0', 'tutorial_completed', eventId, fetcher))
    .rejects.toThrow('GUIDANCE_RECEIPT_INVALID');
});

it('allows a confirmed completed item to be read without treating it as executable', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T03:00:00Z'));
  const ids = { plan: '11111111-1111-4111-8111-111111111111', player: '22222222-2222-4222-8222-222222222222',
    first: '44444444-4444-4444-8444-444444444444', second: '55555555-5555-4555-8555-555555555555',
    version: '66666666-6666-4666-8666-666666666666' };
  const handoff = { planId: ids.plan, planItemId: ids.first, playerId: ids.player, activitySlug: 'finger-count',
    token: 'x'.repeat(43), expiresAt: '2026-12-15T00:00:00Z' } as InstitutionPlayHandoff;
  const plan = { id: ids.plan, player_id: ids.player, institution_id: '33333333-3333-4333-8333-333333333333',
    local_date: '2026-12-14', version: 1, data_origin: 'synthetic', max_child_added: 0,
    allowed_activity_version_ids: [], items: [
      { id: ids.first, activity_version_id: ids.version, configuration: {}, position: 0,
        origin: 'teacher_planned', status: 'completed', revision: 4,
        round_progress: { confirmed: 1, completed: 1, remaining: 0 } },
      { id: ids.second, activity_version_id: '77777777-7777-4777-8777-777777777777', configuration: {},
        position: 1, origin: 'teacher_planned', status: 'pending', revision: 1 },
    ] };
  const activities = { activities: [
    { slug: 'finger-count', title: '수 세기', versions: [{ id: ids.version, version: '1.0.0' }] },
    { slug: 'number-play', title: '숫자 놀이', versions: [{ id: '77777777-7777-4777-8777-777777777777', version: '1.0.0' }] },
  ] };
  const fetcher = vi.fn(async (input: string | URL | Request) => new Response(JSON.stringify(
    String(input).includes('/api/activities') ? activities : plan), { status: 200 }));
  const result = await readParticipantDailyPlan(handoff, fetcher);
  expect(result.items[0].status).toBe('completed');
  expect(result.items[0].roundProgress?.remaining).toBe(0);
  expect(result.items[1].status).toBe('pending');
});

it('stores the next handoff only after a validated server response', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T03:00:00Z'));
  const values = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { setItem: (key: string, value: string) => values.set(key, value),
    getItem: (key: string) => values.get(key) ?? null, removeItem: (key: string) => values.delete(key) });
  const handoff = { planId: '11111111-1111-4111-8111-111111111111',
    planItemId: '44444444-4444-4444-8444-444444444444', playerId: '22222222-2222-4222-8222-222222222222',
    activitySlug: 'finger-count', token: 'x'.repeat(43), expiresAt: '2026-12-15T00:00:00Z',
    pendingHandoff: { requestId: '88888888-8888-4888-8888-888888888888', leaseToken: 'y'.repeat(43) } } as InstitutionPlayHandoff;
  const next = { id: '55555555-5555-4555-8555-555555555555',
    activity_version_id: '66666666-6666-4666-8666-666666666666', activity_slug: 'number-play', title: '숫자 놀이' };
  const fetcher = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
    expect(JSON.parse(String(init?.body))).toEqual({ request_id: handoff.pendingHandoff!.requestId,
      next_lease_token: handoff.pendingHandoff!.leaseToken });
    return new Response(JSON.stringify({ completed: true, recovered: true, next_item: next,
      institution_play_token: 'z'.repeat(43), expires_at: '2026-12-14T23:00:00Z' }), { status: 200 });
  });
  const result = await requestNextPlanActivity(handoff, '99999999-9999-4999-8999-999999999999', 's'.repeat(64), fetcher);
  expect(result.nextItem).toMatchObject({ id: next.id, activitySlug: 'number-play' });
  expect(JSON.parse(values.get('pikipick.institution-play.v1') ?? 'null')).toMatchObject({
    planItemId: next.id, activitySlug: 'number-play', token: 'z'.repeat(43),
  });
});
