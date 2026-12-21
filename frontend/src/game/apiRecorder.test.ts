import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameApiRecorder, outboxKey } from './apiRecorder';
import { readInstitutionPlay, saveInstitutionPlay } from './institutionPlay';
import { initialState, type GameState } from './reducer';
import type { GameMode } from './types';

const serverId = '11111111-1111-4111-8111-111111111111';
const guestId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const eventId = '22222222-2222-4222-8222-222222222222';
function storage() {
  const values = new Map<string, string>();
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
}
function playing(mode: GameMode = 'WIN'): GameState {
  return { ...initialState, phase: 'PLAYING', mode, opponent: 'ROCK', roundId: 1 };
}
function result(mode: GameMode = 'WIN'): GameState {
  return { ...playing(mode), phase: 'RESULT', inputSequence: 1, successCount: 1,
    result: { mode, player: mode === 'WIN' ? 'PAPER' : mode === 'LOSE' ? 'SCISSORS' : 'ROCK', opponent: 'ROCK', success: true } };
}
const successTransport = () => vi.fn(async (url: string, init: RequestInit) => {
  if (url.endsWith('/api/guest/session')) {
    return new Response(JSON.stringify({ player_id: guestId, environment: 'HOME_GUEST' }));
  }
  const body = JSON.parse(init.body as string);
  return new Response(JSON.stringify(url.endsWith('/events') ? { id: eventId, client_event_id: body.client_event_id } : { id: serverId }), { status: 201 });
});

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('optional API recording', () => {
  it('sends one keepalive on guest departure and replays the same end event on reload', async () => {
    const local = storage();
    const transport = successTransport();
    const recorder = new GameApiRecorder('http://localhost:8000', local, transport);
    recorder.observe(playing());
    recorder.observe(result());
    await recorder.flush();
    recorder.closeGuestOnPageHide();
    recorder.closeGuestOnPageHide();
    const posts = () => transport.mock.calls.filter(([url]) => url.endsWith('/events'));
    expect(posts()).toHaveLength(2);
    const end = posts()[1][1];
    expect(end.keepalive).toBe(true);
    expect(JSON.parse(String(end.body))).toMatchObject({ sequence: 2, event_type: 'session_ended' });
    const restored = new GameApiRecorder('http://localhost:8000', local, transport);
    await restored.flush(true);
    expect(posts()).toHaveLength(3);
    expect(posts()[2][1].body).toBe(end.body);
    expect(JSON.parse(local.getItem(outboxKey)!)).toEqual([]);
  });

  it('does not send an end ahead of a guest result awaiting acknowledgement', async () => {
    const local = storage();
    const transport = successTransport();
    const recorder = new GameApiRecorder('http://localhost:8000', local, transport);
    recorder.observe(playing());
    await recorder.flush();
    recorder.observe(result());
    recorder.closeGuestOnPageHide();
    expect(transport.mock.calls.some(([, init]) => init.keepalive)).toBe(false);
    await recorder.flush();
    expect(transport.mock.calls.filter(([url]) => url.endsWith('/events'))
      .map(([, init]) => JSON.parse(String(init.body)).event_type)).toEqual(['round_result', 'session_ended']);
  });

  it('links an assigned activity session to its formal daily plan before uploading events', async () => {
    const values = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    });
    const child = '20000000-0000-4000-8000-000000000002';
    const planId = '33333333-3333-4333-8333-333333333333';
    const itemId = '44444444-4444-4444-8444-444444444444';
    saveInstitutionPlay({ token: 'b'.repeat(40), playerId: child,
      expiresAt: new Date(Date.now() + 60_000).toISOString(), planId, planItemId: itemId,
      activitySlug: 'rock-paper-scissors' });
    const transport = successTransport();
    const recorder = new GameApiRecorder('http://localhost:8000', storage(), transport);
    recorder.observe(playing()); recorder.observe(result()); await recorder.flush();
    const urls = transport.mock.calls.map(([url]) => url);
    const linkIndex = urls.findIndex(url => url.includes(`/api/v1/daily/children/${child}/plans/${planId}/items/${itemId}/start`));
    const eventIndex = urls.findIndex(url => url.endsWith('/events'));
    expect(linkIndex).toBeGreaterThan(urls.findIndex(url => url.endsWith('/api/sessions')));
    expect(eventIndex).toBeGreaterThan(linkIndex);
    expect(transport.mock.calls[linkIndex][1].headers).toMatchObject({ 'X-Institution-Play-Token': 'b'.repeat(40) });
    expect(JSON.parse(transport.mock.calls[linkIndex][1].body as string)).toEqual({ session_id: serverId });
  });

  it('retains the assigned child for an institution request after the handoff is cleared', async () => {
    const local = storage();
    const child = '20000000-0000-4000-8000-000000000002';
    local.setItem(outboxKey, JSON.stringify([{ request: {
      activity_slug: 'rock-paper-scissors', activity_version: '1.0.0', client_session_id: serverId,
      player_id: child, session_token: 'a'.repeat(64), institution_play_token: 'b'.repeat(40), mode: 'WIN',
    }, nextSequence: 1, closed: true, events: [] }]));
    const transport = successTransport();
    const recorder = new GameApiRecorder('http://localhost:8000', local, transport);
    await recorder.flush();
    expect(transport.mock.calls.some(([url]) => url.endsWith('/api/guest/session'))).toBe(false);
    const posted = JSON.parse(transport.mock.calls.find(([url]) => url.endsWith('/api/sessions'))![1].body as string);
    expect(posted.player_id).toBe(child);
    expect(recorder.status).toBe('synced');
  });

  it('keeps an institution plan capability after the RPS session-end event is queued', async () => {
    const values = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    });
    const capability = { token: 'b'.repeat(43), playerId: '20000000-0000-4000-8000-000000000002',
      expiresAt: new Date(Date.now() + 60_000).toISOString(), planId: '33333333-3333-4333-8333-333333333333',
      planItemId: '44444444-4444-4444-8444-444444444444', activitySlug: 'rock-paper-scissors' };
    saveInstitutionPlay(capability);
    const transport = successTransport();
    const recorder = new GameApiRecorder('http://localhost:8000', storage(), transport);
    recorder.observe(playing());
    await recorder.flush();
    recorder.closeGuestOnPageHide();
    expect(transport.mock.calls.some(([, init]) => init.keepalive)).toBe(false);
    expect(readInstitutionPlay()).toMatchObject(capability);
    recorder.observe({ ...initialState, phase: 'MODE_SELECT', inputSequence: 1 });
    await recorder.flush(true);
    expect(transport.mock.calls.some(([url, init]) => url.endsWith('/events')
      && JSON.parse(init.body as string).event_type === 'session_ended')).toBe(true);
    expect(readInstitutionPlay()).toMatchObject(capability);
  });

  it('hands an officially completed RPS plan item to the next scoped lease before ending the session', async () => {
    const values = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    });
    const versionId = '55555555-5555-4555-8555-555555555555';
    const planId = '33333333-3333-4333-8333-333333333333';
    const itemId = '44444444-4444-4444-8444-444444444444';
    const nextItemId = '66666666-6666-4666-8666-666666666666';
    const capability = { token: 'b'.repeat(43), playerId: '20000000-0000-4000-8000-000000000002',
      expiresAt: new Date(Date.now() + 60_000).toISOString(), planId, planItemId: itemId,
      activitySlug: 'rock-paper-scissors' };
    saveInstitutionPlay(capability);
    const transport = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/api/sessions')) return new Response(JSON.stringify({ id: serverId }), { status: 201 });
      if (url.includes(`/items/${itemId}/start`)) return new Response('{}', { status: 200 });
      if (url.endsWith('/events')) {
        const body = JSON.parse(init.body as string);
        return new Response(JSON.stringify({ id: eventId, client_event_id: body.client_event_id }), { status: 201 });
      }
      if (url.includes('/plans/')) return new Response(JSON.stringify({ id: planId, local_date: new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()),
        data_origin: 'synthetic', institution_id: '77777777-7777-4777-8777-777777777777', player_id: capability.playerId,
        version: 1, allowed_activity_version_ids: [], max_child_added: 0, items: [{ id: itemId,
          activity_version_id: versionId, position: 0, revision: 1, origin: 'teacher_planned', status: 'completed',
          round_progress: { confirmed: 1, completed: 1, remaining: 0 } }] }), { status: 200 });
      if (url.endsWith('/api/activities')) return new Response(JSON.stringify({ activities: [
        { slug: 'rock-paper-scissors', title: '가위바위보', versions: [{ id: versionId, version: '1.0.0' }] },
      ] }), { status: 200 });
      if (url.endsWith('/handoff')) return new Response(JSON.stringify({ completed: true, recovered: false,
        next_item: { id: nextItemId, activity_version_id: versionId, activity_slug: 'rock-paper-scissors', title: '가위바위보' },
        institution_play_token: 'c'.repeat(43), expires_at: capability.expiresAt }), { status: 200 });
      throw new Error(`Unexpected recording request: ${url}`);
    });
    const recorder = new GameApiRecorder('http://localhost:8000', storage(), transport);
    recorder.observe(playing()); recorder.observe(result());
    await recorder.flush(true);
    const handed = await recorder.handoffCompletedPlanIfReady();
    expect(handed?.nextItem?.id).toBe(nextItemId);
    expect(readInstitutionPlay()).toMatchObject({ token: 'c'.repeat(43), planItemId: nextItemId });
    expect(transport.mock.calls.filter(([url]) => url.endsWith('/handoff'))).toHaveLength(1);
    expect(recorder.status).toBe('synced');
  });

  it('recovers an RPS handoff after a lost response with the same request and token candidate', async () => {
    const sessionValues = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => sessionValues.get(key) ?? null,
      setItem: (key: string, value: string) => { sessionValues.set(key, value); },
      removeItem: (key: string) => { sessionValues.delete(key); },
    });
    const local = storage();
    const versionId = '55555555-5555-4555-8555-555555555555';
    const planId = '33333333-3333-4333-8333-333333333333';
    const itemId = '44444444-4444-4444-8444-444444444444';
    const nextItemId = '66666666-6666-4666-8666-666666666666';
    const capability = { token: 'b'.repeat(43), playerId: '20000000-0000-4000-8000-000000000002',
      expiresAt: new Date(Date.now() + 60_000).toISOString(), planId, planItemId: itemId,
      activitySlug: 'rock-paper-scissors' };
    saveInstitutionPlay(capability);
    const handoffBodies: Array<{ request_id: string; next_lease_token: string }> = [];
    const transport = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/api/sessions')) return new Response(JSON.stringify({ id: serverId }), { status: 201 });
      if (url.includes(`/items/${itemId}/start`)) return new Response('{}', { status: 200 });
      if (url.endsWith('/events')) {
        const body = JSON.parse(init.body as string);
        return new Response(JSON.stringify({ id: eventId, client_event_id: body.client_event_id }), { status: 201 });
      }
      if (url.includes('/plans/')) return new Response(JSON.stringify({ id: planId, local_date: new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()),
        data_origin: 'synthetic', institution_id: '77777777-7777-4777-8777-777777777777', player_id: capability.playerId,
        version: 1, allowed_activity_version_ids: [], max_child_added: 0, items: [{ id: itemId,
          activity_version_id: versionId, position: 0, revision: 1, origin: 'teacher_planned', status: 'completed',
          round_progress: { confirmed: 1, completed: 1, remaining: 0 } }] }), { status: 200 });
      if (url.endsWith('/api/activities')) return new Response(JSON.stringify({ activities: [
        { slug: 'rock-paper-scissors', title: '가위바위보', versions: [{ id: versionId, version: '1.0.0' }] },
      ] }), { status: 200 });
      if (url.endsWith('/handoff')) {
        const body = JSON.parse(init.body as string) as { request_id: string; next_lease_token: string };
        handoffBodies.push(body);
        if (handoffBodies.length === 1) throw new TypeError('committed but response lost');
        return new Response(JSON.stringify({ completed: true, recovered: true,
          next_item: { id: nextItemId, activity_version_id: versionId, activity_slug: 'rock-paper-scissors', title: '가위바위보' },
          institution_play_token: body.next_lease_token, expires_at: capability.expiresAt }), { status: 200 });
      }
      throw new Error(`Unexpected recording request: ${url}`);
    });
    const first = new GameApiRecorder('http://localhost:8000', local, transport);
    first.observe(playing()); first.observe(result());
    await first.flush(true);
    await expect(first.handoffCompletedPlanIfReady()).rejects.toThrow();
    expect(readInstitutionPlay()?.pendingHandoff).toBeDefined();

    const resumed = new GameApiRecorder('http://localhost:8000', local, transport);
    expect(JSON.parse(local.getItem(outboxKey) ?? '[]')[0].closed).toBe(false);
    const recovered = await resumed.handoffCompletedPlanIfReady();
    expect(recovered?.nextItem?.id).toBe(nextItemId);
    expect(handoffBodies).toHaveLength(2);
    expect(handoffBodies[1]).toEqual(handoffBodies[0]);
    expect(readInstitutionPlay()?.pendingHandoff).toBeUndefined();
  });
  it.each(['WIN', 'LOSE', 'DRAW'] as const)('records %s results once without changing game or local rewards', async mode => {
    const local = storage();
    local.setItem('pikipick.records.v1', '{"successCount":8,"partyCount":1}');
    const transport = successTransport();
    const recorder = new GameApiRecorder('http://localhost:8000', local, transport);
    const state = result(mode);
    const before = structuredClone(state);
    recorder.observe(playing(mode));
    recorder.observe(state);
    recorder.observe(state); // StrictMode 또는 반복 렌더링 상황
    await recorder.flush();
    expect(transport.mock.calls).toHaveLength(3);
    expect(transport.mock.calls[0][0]).toBe('http://localhost:8000/api/guest/session');
    expect(transport.mock.calls[0][1].credentials).toBe('include');
    const session = JSON.parse(transport.mock.calls[1][1].body as string);
    const saved = JSON.parse(transport.mock.calls[2][1].body as string);
    expect(session.player_id).toBe(guestId);
    expect(session.mode).toBe(mode);
    expect(session.activity_slug).toBe('rock-paper-scissors');
    expect(saved.details).toMatchObject({ mode, player: state.result!.player, opponent: state.result!.opponent });
    expect(saved.round_index).toBe(1);
    expect(saved.success).toBe(true);
    expect(transport.mock.calls[2][1].headers).toMatchObject({ Authorization: `Bearer ${session.session_token}` });
    expect(state).toEqual(before);
    expect(local.getItem('pikipick.records.v1')).toBe('{"successCount":8,"partyCount":1}');
    expect(recorder.status).toBe('synced');
  });

  it('retains offline events and resends the same identifiers after a lost acknowledgment', async () => {
    const local = storage();
    let loseResponse = true;
    const transport = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/api/guest/session')) {
        return new Response(JSON.stringify({ player_id: guestId, environment: 'HOME_GUEST' }));
      }
      const body = JSON.parse(init.body as string);
      if (url.endsWith('/events') && loseResponse) { loseResponse = false; throw new TypeError('network unavailable'); }
      return new Response(JSON.stringify(url.endsWith('/events') ? { id: eventId, client_event_id: body.client_event_id } : { id: serverId }));
    });
    const recorder = new GameApiRecorder('http://localhost:8000', local, transport);
    recorder.observe(playing()); recorder.observe(result());
    await recorder.flush();
    expect(recorder.status).toBe('offline');
    const pending = JSON.parse(local.getItem(outboxKey)!);
    expect(pending[0].events).toHaveLength(1);
    const originalId = pending[0].events[0].client_event_id;
    await recorder.flush(true);
    expect(recorder.status).toBe('synced');
    const retries = transport.mock.calls.filter(([url]) => url.endsWith('/events'));
    expect(retries).toHaveLength(2);
    expect(retries.every(([, init]) => JSON.parse(init.body as string).client_event_id === originalId)).toBe(true);
  });

  it('recovers pending results on reload and does not duplicate restored result screens', async () => {
    const local = storage();
    const offline = new GameApiRecorder('http://localhost:8000', local, async () => { throw new TypeError(); });
    offline.observe(playing()); offline.observe(result()); await offline.flush();
    const queuedId = JSON.parse(local.getItem(outboxKey)!)[0].events[0].client_event_id;
    const transport = successTransport();
    const recovered = new GameApiRecorder('http://localhost:8000', local, transport);
    recovered.observe(initialState); await recovered.flush();
    const events = transport.mock.calls.filter(([url]) => url.endsWith('/events')).map(([, init]) => JSON.parse(init.body as string));
    expect(events[0].client_event_id).toBe(queuedId);
    expect(events[0].event_type).toBe('round_result');
    expect(events[1].event_type).toBe('session_ended');
    expect(JSON.parse(local.getItem(outboxKey)!)).toEqual([]);

    const active = new GameApiRecorder('http://localhost:8000', storage(), transport);
    active.observe(playing()); active.observe(result()); await active.flush();
    active.observe({ ...initialState, phase: 'MODE_SELECT', inputSequence: 1 }); await active.flush();
    const count = transport.mock.calls.length;
    active.observe(result()); await active.flush();
    expect(transport.mock.calls).toHaveLength(count);
  });

  it('never marks an invalid server response as synced and tolerates broken storage', async () => {
    const local = storage(); local.setItem(outboxKey, 'broken-json');
    const recorder = new GameApiRecorder('http://localhost:8000', local, async url => url.endsWith('/api/guest/session')
      ? new Response(JSON.stringify({ player_id: guestId, environment: 'HOME_GUEST' }))
      : new Response('{"id":"invalid"}'));
    recorder.observe(playing()); recorder.observe(result()); await recorder.flush();
    expect(recorder.status).toBe('offline');
    expect(JSON.parse(local.getItem(outboxKey)!)[0].events).toHaveLength(1);
    const deniedStorage = { getItem: () => { throw Error(); }, setItem: () => { throw Error(); } };
    const inMemory = new GameApiRecorder('http://localhost:8000', deniedStorage, successTransport());
    inMemory.observe(playing()); inMemory.observe(result()); await inMemory.flush();
    expect(inMemory.status).toBe('synced');
  });
});
