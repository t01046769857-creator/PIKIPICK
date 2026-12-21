import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDailyPlanReadiness, getTeacherDashboard, logoutTeacher } from './teacherApi';

describe('teacher dashboard data scope', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads institution-assigned play through the teacher endpoint, not HOME manager access', async () => {
    vi.stubGlobal('sessionStorage', { getItem: () => 'fixture-token' });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({
      child: { id: 'child-1', age_band: 5 }, period_days: 30,
      summary: { participations: 1, attempts: 2, target_choices: 1, target_misses: 1 },
      activities: [{ activity: '가위바위보', activity_slug: 'rock-paper-scissors',
        participations: 1, attempts: 2, target_choices: 1, target_misses: 1 }],
      recent_sessions: [{ date: '2026-12-15T10:00:00Z', activity: '가위바위보',
        activity_slug: 'rock-paper-scissors', rule: 'WIN', attempts: 2,
        target_choices: 1, target_misses: 1, status: 'completed' }],
    }) });
    vi.stubGlobal('fetch', fetchMock);

    const dashboard = await getTeacherDashboard('child-1', 30);

    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/teacher/children/child-1/dashboard?days=30');
    expect(String(fetchMock.mock.calls[0][0])).not.toContain('/api/manager/');
    expect(dashboard.scope).toBe('INSTITUTION_PLAY_HISTORY');
    expect(dashboard.summary.attempts).toBe(2);
    expect(dashboard.recent_sessions[0].status).toBe('completed');
    expect(dashboard.recent_events).toEqual([]);
  });

  it('validates plan readiness before exposing write controls', async () => {
    vi.stubGlobal('sessionStorage', { getItem: () => 'fixture-token' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true,
      json: async () => ({ ready: false, missing_tables: ['phase01_plans'], migration_recorded: false }) }));
    await expect(getDailyPlanReadiness()).resolves.toEqual({
      ready: false, missing_tables: ['phase01_plans'], migration_recorded: false,
    });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true,
      json: async () => ({ ready: 'yes', missing_tables: [], migration_recorded: true }) }));
    await expect(getDailyPlanReadiness()).rejects.toThrow('Invalid daily-plan readiness response');
  });

  it('revokes the server teacher session before clearing its browser token', async () => {
    const stored = new Map([['pikipick.teacher.access-token.v1', 'session-token']]);
    vi.stubGlobal('sessionStorage', { getItem: (key: string) => stored.get(key) ?? null,
      removeItem: (key: string) => stored.delete(key) });
    const fetchMock = vi.fn().mockResolvedValue({ status: 204 });
    vi.stubGlobal('fetch', fetchMock);

    await logoutTeacher();

    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/teacher/auth/logout'), {
      method: 'POST', headers: { Authorization: 'Bearer session-token' },
    });
    expect(stored.has('pikipick.teacher.access-token.v1')).toBe(false);
  });

  it('keeps the local teacher token when server revocation cannot be confirmed', async () => {
    const stored = new Map([['pikipick.teacher.access-token.v1', 'session-token']]);
    vi.stubGlobal('sessionStorage', { getItem: (key: string) => stored.get(key) ?? null,
      removeItem: (key: string) => stored.delete(key) });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 503 }));

    await expect(logoutTeacher()).rejects.toThrow('LOGOUT_FAILED');
    expect(stored.get('pikipick.teacher.access-token.v1')).toBe('session-token');
  });
});
