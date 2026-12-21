import { apiBase } from '../apiBase';
export type TeacherChild = { id: string; age_band: number | null; assigned_at: string };
export type IsolatedReviewProfile = {
  key: 'fresh' | 'unlocked' | 'handoff' | 'contract-repro' | 'help-policy-repro' | 'stabilization-repro' | 'stabilization-final' | 'stabilization-interaction' | 'support-persistence' | 'support-persistence-final';
  label: string;
  description: string;
  player_id: string;
  badge_count: number;
  unlocked_themes: string[];
  unlocked_theme_count: number;
};
export type InstitutionChildDashboard = {
  child: { id: string; age_band: number | null };
  period_days: number;
  summary: {
    participations: number;
    attempts: number;
    target_choices: number;
    target_misses: number;
  };
  activities: {
    activity: string;
    activity_slug: string;
    participations: number;
    attempts: number;
    target_choices: number;
    target_misses: number;
  }[];
  trend?: TeacherDashboardData['trend'];
  recent_sessions: {
    date: string;
    activity: string;
    activity_slug: string;
    rule: string | null;
    attempts: number;
    target_choices: number;
    target_misses: number;
    status: string;
  }[];
  content_metrics?: TeacherDashboardData['content_metrics'];
  execution_evidence?: TeacherDashboardData['execution_evidence'];
  recommendations?: TeacherDashboardData['recommendations'];
  recommendation_basis?: string;
  book_recommendation_topic?: string | null;
  book_recommendations?: TeacherDashboardData['book_recommendations'];
};
export type TeacherDashboardData = {
  child: { id: string; age_band: number | null };
  scope: 'HOME_PLAY_HISTORY' | 'INSTITUTION_PLAY_HISTORY';
  shared_from: string | null;
  session_count: number;
  period_days: number;
  summary: { participations: number; attempts: number; target_choices: number; target_misses: number; retry_count: number | null; retry_supported: boolean };
  activities: { activity: string; activity_slug: string; participations: number; attempts: number; target_choices: number; target_misses: number }[];
  trend: { date: string; participations: number; attempts: number; target_choices: number }[];
  recent_sessions: { date: string; activity: string; activity_slug: string; rule: string | null; attempts: number; target_choices: number; target_misses: number; status: string }[];
  weekday_distribution: { weekday: number; participations: number; attempts: number }[];
  rule_distribution: { rule: string; attempts: number; target_choices: number; target_misses: number }[];
  gesture_distribution: { gesture: string; count: number }[];
  recent_events: { id: string; session_id: string; occurred_at: string | null; event_type: string; round_index: number | null; success: boolean | null; details: { mode?: string; player?: string; opponent?: string } }[];
  execution_evidence?: { available: boolean; items: TeacherExecutionEvidenceItem[] };
  metric_evidence: { activity_slug: string; period_days: number; event_count: number; formula: string; data_version: string; limitations: string[]; metrics: { key: string; value: number; definition: string }[] }[];
  content_metrics: { activity_slug: string; metrics: { key: string; value: number; definition: string }[]; unsupported: boolean; unavailable_metrics?: string[] }[];
  education_evidence: { status: 'unsupported'; reason: string };
  recommendation_basis: string;
  book_recommendation_topic: string | null;
  recommendations: { kind: string; title: string; reason: string; action: string; available_path: string | null }[];
  book_recommendations: { status: string; reason: string };
};

export type TeacherExecutionEvidenceItem = {
  plan_id: string; plan_version: number; plan_date: string; data_origin: 'actual' | 'synthetic';
  item_id: string; position: number; origin: 'teacher_planned' | 'child_added' | 'free_play';
  activity_slug: string; activity_title: string;
  status: 'pending' | 'in_progress' | 'completed' | 'paused' | 'cancelled';
  confirmed_rounds: number | null; completed_rounds: number; remaining_rounds: number | null;
  attempt_count: number; attempt_interval_ms_total: number | null;
  independent_attempt_count: number; help_assisted_attempt_count: number; unclassified_attempt_count: number;
  round_active_elapsed_ms: number | null; timed_round_count: number; unmeasured_round_count: number;
  time_measurement: 'unavailable' | 'checkpointed_foreground' | 'checkpointed_foreground_partial';
  hint_round_count: number; answer_revealed_round_count: number;
  support_event_count: number; timed_help_event_count: number;
  decisions: { decision_id: string; round_ordinal?: number; level?: number; problem_index?: number;
    policy_version?: string; applied?: boolean; applied_event_id?: string }[];
  recommendation: { policy_version?: string; reason?: string; recommended_level?: number;
    round_limit?: number; applied?: boolean } | null;
};

const tokenKey = 'pikipick.teacher.access-token.v1';

function token() { return sessionStorage.getItem(tokenKey); }

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token() ? { Authorization: `Bearer ${token()}` } : {}), ...init.headers },
  });
  if (response.status === 404 && path.includes('/plans/')) {
    const body: unknown = await response.json().catch(() => null);
    if (body && typeof body === 'object' && 'detail' in body && body.detail === 'Plan not found') {
      throw new Error('NOT_FOUND');
    }
  }
  if (!response.ok) throw new Error(response.status === 401 ? 'AUTH_REQUIRED' : response.status === 403 ? 'CHILD_FORBIDDEN' : 'REQUEST_FAILED');
  return response.json() as Promise<T>;
}

export async function loginTeacher(email: string, password: string) {
  const response = await fetch(`${apiBase}/api/teacher/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  if (!response.ok) throw new Error('LOGIN_FAILED');
  const payload = await response.json() as { access_token: string };
  sessionStorage.setItem(tokenKey, payload.access_token);
}

export function clearTeacherSession() { sessionStorage.removeItem(tokenKey); }
export async function logoutTeacher(): Promise<void> {
  const currentToken = token();
  if (!currentToken) return;
  const response = await fetch(`${apiBase}/api/teacher/auth/logout`, {
    method: 'POST', headers: { Authorization: `Bearer ${currentToken}` },
  });
  if (response.status !== 204 && response.status !== 401) throw new Error('LOGOUT_FAILED');
  clearTeacherSession();
}
export function hasTeacherSession() { return Boolean(token()); }
export const getTeacherChildren = () => request<{ children: TeacherChild[] }>('/api/teacher/children');
export const getIsolatedReviewProfiles = () => request<{ profiles: IsolatedReviewProfile[] }>(
  '/api/__isolated/review/profiles');
export const getInstitutionChildDashboard = (id: string, days = 30) => request<InstitutionChildDashboard>(
  `/api/teacher/children/${encodeURIComponent(id)}/dashboard?days=${days}`);
export async function getTeacherDashboard(id: string, days: number): Promise<TeacherDashboardData> {
  const result = await getInstitutionChildDashboard(id, days);
  return {
    child: result.child, scope: 'INSTITUTION_PLAY_HISTORY', shared_from: null,
    session_count: result.summary.participations, period_days: result.period_days,
    summary: { ...result.summary, retry_count: null, retry_supported: false },
    activities: result.activities, trend: result.trend ?? [],
    recent_sessions: result.recent_sessions, weekday_distribution: [], rule_distribution: [],
    gesture_distribution: [], recent_events: [], metric_evidence: [],
    execution_evidence: result.execution_evidence,
    content_metrics: result.content_metrics ?? [],
    education_evidence: { status: 'unsupported', reason: '기관 놀이 기록에 검증된 누리과정 매핑이 없어 교육 점수를 표시하지 않습니다.' },
    recommendation_basis: result.recommendation_basis ?? '기관 놀이 기록을 기준으로 확인합니다. 기록을 발달 수준으로 해석하지 않습니다.',
    book_recommendation_topic: result.book_recommendation_topic ?? null,
    recommendations: result.recommendations ?? [],
    book_recommendations: result.book_recommendations ?? { status: 'unavailable', reason: '검증된 도서 추천 자료가 없습니다.' },
  };
}
export const issueInstitutionPlay = (id: string) => request<{ institution_play_token: string; player_id: string; expires_at: string }>(
  `/api/teacher/children/${encodeURIComponent(id)}/institution-play`, { method: 'POST', body: JSON.stringify({}) });

export type ActivityVersionOption = { id: string; version: string; config: Record<string, unknown> };
export type TeacherActivityOption = { id: string; slug: string; title: string; versions: ActivityVersionOption[] };
export const getTeacherActivities = () => request<{ activities: TeacherActivityOption[] }>('/api/activities');

export type DailyPlanItem = {
  id: string; activity_version_id: string; configuration: Record<string, unknown>; position: number;
  origin: 'teacher_planned' | 'child_added' | 'free_play';
  status: 'pending' | 'in_progress' | 'completed' | 'paused' | 'cancelled'; revision: number;
};
export type DailyPlan = {
  id: string; player_id: string; institution_id: string; local_date: string; version: number;
  data_origin: 'actual' | 'synthetic'; max_child_added: number;
  allowed_activity_version_ids: string[]; items: DailyPlanItem[];
};
export const getDailyPlan = (id: string, date: string) => request<DailyPlan>(
  `/api/v1/daily/children/${encodeURIComponent(id)}/plans/${encodeURIComponent(date)}`);
export type DailyPlanReadiness = { ready: boolean; missing_tables: string[]; migration_recorded: boolean };
export async function getDailyPlanReadiness(): Promise<DailyPlanReadiness> {
  const value = await request<unknown>('/api/v1/daily/readiness');
  if (typeof value !== 'object' || value === null || !('ready' in value)
      || typeof value.ready !== 'boolean' || !('missing_tables' in value)
      || !Array.isArray(value.missing_tables) || !value.missing_tables.every(item => typeof item === 'string')
      || !('migration_recorded' in value) || typeof value.migration_recorded !== 'boolean') {
    throw new Error('Invalid daily-plan readiness response');
  }
  return { ready: value.ready, missing_tables: value.missing_tables, migration_recorded: value.migration_recorded };
}
export const createDailyPlan = (id: string, payload: {
  plan_id: string; local_date: string; max_child_added: number;
  allowed_activity_version_ids: string[];
  activities: { activity_version_id: string; configuration: Record<string, unknown> }[];
}) => request<DailyPlan>(`/api/v1/daily/children/${encodeURIComponent(id)}/plans`, {
  method: 'POST', body: JSON.stringify(payload),
});
export const reviseDailyPlan = (id: string, planId: string, payload: {
  plan_id: string; local_date: string; expected_version: number; max_child_added: number;
  allowed_activity_version_ids: string[];
  activities: { activity_version_id: string; configuration: Record<string, unknown> }[];
}) => request<DailyPlan>(`/api/v1/daily/children/${encodeURIComponent(id)}/plans/${encodeURIComponent(planId)}`, {
  method: 'PUT', body: JSON.stringify(payload),
});

export type DailyReviewPlan = {
  id: string; player_id: string; local_date: string; version: number; max_child_added: number; allowed_activity_version_ids: string[];
  items: { id: string; activity_version_id: string; slug: string; position: number;
    origin: 'teacher_planned' | 'child_added' | 'free_play'; level: number; review_rounds: number;
    status: 'pending' | 'in_progress' | 'completed' | 'paused' | 'cancelled'; session_id: string | null }[];
};
export const getDailyReviewPlan = (id: string, date: string) => request<DailyReviewPlan>(
  `/api/__isolated/daily/children/${encodeURIComponent(id)}/plans/${encodeURIComponent(date)}`);
export const createDailyReviewPlan = (id: string, payload: {
  local_date: string; max_child_added: number; allowed_activities: ('rock-paper-scissors' | 'finger-count')[];
  activities: { activity: 'rock-paper-scissors' | 'finger-count'; level: number; review_rounds: number }[];
}) => request<{ id: string }>(`/api/__isolated/daily/children/${encodeURIComponent(id)}/plans`, {
  method: 'POST', body: JSON.stringify(payload),
});
