import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { fetchContentCatalog, type ApiContent } from '../game/contentCatalog';
import { allocateDailyActivityMinutes, DAILY_PLAY_TIME_POLICY, dailyTimePolicyItemConfiguration } from '../game/dailyPlayTimePolicy';
import {
  createDailyPlan, getDailyPlan, getDailyPlanReadiness, getTeacherActivities, reviseDailyPlan,
  issueInstitutionPlay, logoutTeacher,
  type DailyPlan, type TeacherActivityOption,
} from '../teacher/teacherApi';
import { saveInstitutionPlay } from '../game/institutionPlay';

function localDate(): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts();
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function hasRounds(config: Record<string, unknown>): boolean {
  const capabilities = config.capabilities;
  return typeof capabilities === 'object' && capabilities !== null
    && 'rounds' in capabilities && capabilities.rounds === true;
}

function seededOrder(values: string[], seed: string): string[] {
  let state = 2166136261;
  for (const character of seed) state = Math.imul(state ^ character.charCodeAt(0), 16777619) >>> 0;
  const output = [...values];
  for (let index = output.length - 1; index > 0; index -= 1) {
    state = (Math.imul(state ^ (state >>> 15), 1 | state) + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 7), 61 | value) ^ value;
    const random = ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    const target = Math.floor(random * (index + 1));
    [output[index], output[target]] = [output[target], output[index]];
  }
  return output;
}

function defaultDatePlan(): string { return localDate(); }

/** Resolve the saved plan again before handing this tab to the child. */
export async function launchAssignedPlan(playerId: string, expected?: DailyPlan | null) {
  const today = localDate();
  const isolated = import.meta.env.MODE === 'isolated';
  const current = isolated && expected?.local_date === today ? expected : await getDailyPlan(playerId, today);
  if (current.player_id !== playerId || current.local_date !== today ||
      (!isolated && (expected?.id !== current.id || expected.version !== current.version))) {
    throw new Error('PLAN_CHANGED');
  }
  const open = current.items.filter(item => !['completed', 'cancelled'].includes(item.status));
  if (!open.length) throw new Error('PLAN_FINISHED');
  if (open[0].status === 'in_progress') throw new Error('PLAY_IN_PROGRESS');
  if (!isolated && open.some(item => item.configuration.adjustment_mode === 'auto')) {
    throw new Error('MANUAL_PLAN_REQUIRED');
  }
  const activity = (await getTeacherActivities()).activities.find(candidate =>
    candidate.versions.some(version => version.id === open[0].activity_version_id));
  if (!activity) throw new Error('ACTIVITY_UNAVAILABLE');
  const lease = await issueInstitutionPlay(playerId);
  if (lease.player_id !== playerId || !lease.institution_play_token || !(Date.parse(lease.expires_at) > Date.now())) {
    throw new Error('INVALID_LEASE');
  }
  // The backend revokes only the presented teacher login, not the child lease.
  if (!isolated) await logoutTeacher();
  saveInstitutionPlay({ token: lease.institution_play_token, playerId, expiresAt: lease.expires_at,
    planId: current.id, planItemId: open[0].id, activitySlug: activity.slug });
  if (isolated) sessionStorage.setItem('pikipick.isolated-review-return.v1', `/__review/teacher/${playerId}`);
  window.location.replace('/play');
}

export const DEFAULT_PLAN_ADJUSTMENT_MODE = 'manual' as const;
export function automaticAdjustmentDisabled(allowAutoAdjustment: boolean): boolean {
  return !allowAutoAdjustment;
}

export function canEditPersistedPlan(plan: DailyPlan | null): boolean {
  if (plan === null) return true;
  return plan.items.length > 0 && plan.items.every(item =>
    item.origin === 'teacher_planned' && item.status === 'pending');
}

/** Teacher editor for the persisted daily-plan contract; unavailable schema stays visibly gated. */
export function TeacherDailyPlan({ playerId, allowAutoAdjustment = false }: {
  playerId: string;
  allowAutoAdjustment?: boolean;
}) {
  const [date, setDate] = useState(defaultDatePlan);
  const [readiness, setReadiness] = useState<{ ready: boolean; missing_tables: string[]; migration_recorded: boolean } | null>(null);
  const [activities, setActivities] = useState<TeacherActivityOption[]>([]);
  const [catalog, setCatalog] = useState<ApiContent[]>([]);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [plan, setPlan] = useState<DailyPlan | null>(null);
  const [planResolved, setPlanResolved] = useState(false);
  const [required, setRequired] = useState<string[]>([]);
  const [allowed, setAllowed] = useState<string[]>([]);
  const [roundLimits, setRoundLimits] = useState<Record<string, string>>({});
  const [adjustmentMode, setAdjustmentMode] = useState<'manual' | 'auto'>(DEFAULT_PLAN_ADJUSTMENT_MODE);
  const [maximumAdded, setMaximumAdded] = useState(1);
  const [randomCount, setRandomCount] = useState(2);
  const [dailyTargetMinutes, setDailyTargetMinutes] = useState<number>(DAILY_PLAY_TIME_POLICY.defaultTargetMinutes);
  const [seed, setSeed] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const planEditable = planResolved && canEditPersistedPlan(plan);
  const pending = plan?.items.filter(item => !['completed', 'cancelled'].includes(item.status));
  const launch = async () => {
    if (busy || !planResolved || !plan || plan.local_date !== localDate()) return;
    setBusy(true);
    try {
      await launchAssignedPlan(playerId, plan);
    } catch {
      setMessage('놀이를 시작하지 못했어요. 담당 권한과 저장된 오늘의 계획을 다시 확인해 주세요.');
      setBusy(false);
    }
  };

  const eligible = useMemo(() => {
    const playable = new Set(catalog.filter(item => item.status === 'PLAYABLE').map(item => item.slug));
    const titleBySlug = new Map(catalog.map(item => [item.slug, item.title]));
    return activities.flatMap(activity => {
      if (!playable.has(activity.slug)) return [];
      const version = activity.versions[0];
      return version ? [{ ...version, slug: activity.slug, title: titleBySlug.get(activity.slug) ?? activity.title }] : [];
    });
  }, [activities, catalog]);
  const byVersion = useMemo(() => new Map(eligible.map(item => [item.id, item])), [eligible]);

  useEffect(() => {
    let active = true;
    void Promise.all([getDailyPlanReadiness(), getTeacherActivities(), fetchContentCatalog()])
      .then(([schema, activityResult, content]) => {
        if (!active) return;
        if (!content) { setCatalogFailed(true); return; }
        setReadiness(schema);
        setActivities(activityResult.activities);
        setCatalog(content);
        setCatalogFailed(false);
      })
      .catch(() => { if (active) setCatalogFailed(true); });
    return () => { active = false; };
  }, [reload]);

  useEffect(() => {
    if (!readiness?.ready || !playerId) return;
    let active = true;
    setPlanResolved(false);
    void getDailyPlan(playerId, date).then(current => {
      if (!active) return;
      setPlan(current);
      setPlanResolved(true);
      setMaximumAdded(current.max_child_added);
      setAllowed(current.allowed_activity_version_ids);
      const selected = current.items.filter(item => item.origin === 'teacher_planned').sort((a, b) => a.position - b.position);
      setRequired(selected.map(item => item.activity_version_id));
      setRoundLimits(Object.fromEntries(selected.flatMap(item => typeof item.configuration.round_limit === 'number'
        ? [[item.activity_version_id, String(item.configuration.round_limit)]] : [])));
      setAdjustmentMode(selected.some(item => item.configuration.adjustment_mode === 'manual' || typeof item.configuration.round_limit === 'number') ? 'manual' : 'auto');
      const savedTarget = selected[0]?.configuration.daily_target_minutes;
      if (typeof savedTarget === 'number' && Number.isInteger(savedTarget)) setDailyTargetMinutes(savedTarget);
      setMessage('저장된 오늘의 계획을 불러왔어요.');
    }).catch((error: unknown) => {
      if (!active) return;
      if (!(error instanceof Error) || error.message !== 'NOT_FOUND') {
        setPlanResolved(false);
        setMessage('저장된 계획을 확인하지 못했어요. 연결과 담당 권한을 확인한 뒤 다시 열어 주세요.');
        return;
      }
      setPlan(null);
      setRequired([]);
      setAllowed([]);
      setPlanResolved(true);
      setMessage('이 날짜에는 저장된 계획이 없어요. 놀이를 선택해 계획을 만들 수 있어요.');
    });
    return () => { active = false; };
  }, [date, playerId, readiness?.ready]);

  useEffect(() => {
    // Initialize a blank date once. Clearing both defaults is a valid edit.
    if (!planResolved || plan || eligible.length < DAILY_PLAY_TIME_POLICY.baseItemCount) return;
    setRequired(eligible.slice(0, DAILY_PLAY_TIME_POLICY.baseItemCount).map(item => item.id));
    setAllowed(eligible.map(item => item.id));
  }, [eligible, plan, planResolved]);

  const toggle = (values: string[], setValues: (next: string[]) => void, id: string) => {
    setValues(values.includes(id) ? values.filter(value => value !== id) : [...values, id]);
    setSeed('');
  };

  const randomize = () => {
    if (allowed.length === 0) { setMessage('먼저 교사가 허용할 놀이를 골라 주세요.'); return; }
    if (required.length > randomCount) { setMessage('놀이 개수는 필수 놀이 개수보다 작을 수 없어요.'); return; }
    const currentSeed = crypto.randomUUID();
    const optional = seededOrder(allowed.filter(id => !required.includes(id)), currentSeed)
      .slice(0, Math.max(0, randomCount - required.length));
    setRequired([...required, ...optional]);
    setSeed(currentSeed);
    setMessage(`허용된 놀이에서 무작위로 구성했어요. 확인 후 저장해 주세요. (검수 Seed: ${currentSeed.slice(0, 8)})`);
  };

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= required.length) return;
    const next = [...required];
    [next[index], next[target]] = [next[target], next[index]];
    setRequired(next);
    setSeed('');
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!planResolved || !canEditPersistedPlan(plan) || (plan !== null && plan.local_date !== date)) {
      setMessage('이미 시작되었거나 유아가 선택한 계획은 수정할 수 없어요. 다른 날짜를 선택해 주세요.');
      return;
    }
    if (!readiness?.ready || required.length !== DAILY_PLAY_TIME_POLICY.baseItemCount) return;
    if (dailyTargetMinutes < DAILY_PLAY_TIME_POLICY.targetMinMinutes || dailyTargetMinutes > DAILY_PLAY_TIME_POLICY.targetMaxMinutes) {
      setMessage('놀이 전체 목표 시간은 10분에서 15분 사이로 정해 주세요.');
      return;
    }
    if (required.some(id => !allowed.includes(id))) {
      setMessage('오늘의 필수 놀이는 허용 놀이에도 포함되어야 해요.');
      return;
    }
    const missingRoundLimit = adjustmentMode === 'manual' && required.find(id => {
      const activity = byVersion.get(id);
      if (!activity || !hasRounds(activity.config)) return false;
      const value = roundLimits[id]?.trim();
      const count = Number(value);
      return !value || !Number.isInteger(count) || count < 1 || count > 1000;
    });
    if (missingRoundLimit) {
      setMessage(`${byVersion.get(missingRoundLimit)?.title ?? '선택한 놀이'}의 라운드 분량을 정해 주세요. 분량이 없으면 놀이 완료를 확인할 수 없어요.`);
      return;
    }
    setBusy(true);
    setMessage('');
    const planId = plan?.id ?? crypto.randomUUID();
    const timeBudgets = allocateDailyActivityMinutes(required.length, dailyTargetMinutes);
    const commonPayload = {
      plan_id: planId,
      local_date: date,
      max_child_added: maximumAdded,
      allowed_activity_version_ids: allowed,
      activities: required.map((activityVersionId, index) => {
        const activity = byVersion.get(activityVersionId);
        const configuration: Record<string, unknown> = { ...dailyTimePolicyItemConfiguration(timeBudgets[index], dailyTargetMinutes) };
        configuration.adjustment_mode = adjustmentMode;
        const rawLimit = roundLimits[activityVersionId];
        const roundLimit = rawLimit ? Number(rawLimit) : undefined;
        if (adjustmentMode === 'manual' && activity && hasRounds(activity.config) && roundLimit !== undefined && Number.isInteger(roundLimit) && roundLimit > 0) {
          configuration.round_limit = roundLimit;
        }
        if (seed) configuration.selection = { source: 'teacher_random', seed };
        return { activity_version_id: activityVersionId, configuration };
      }),
    };
    try {
      const saved = plan
        ? await reviseDailyPlan(playerId, plan.id, { ...commonPayload, expected_version: plan.version })
        : await createDailyPlan(playerId, commonPayload);
      setPlan(saved);
      setSeed('');
      setMessage('오늘의 놀이 계획을 저장했어요. 시작된 계획은 변경할 수 없어요.');
    } catch {
      setMessage('저장하지 못했어요. 담당 권한, 계획 버전, 이미 시작한 놀이가 있는지 확인해 주세요.');
    } finally { setBusy(false); }
  };

  if (readiness && !readiness.ready) return <section className="teacher-lms__card teacher-lms__card--wide" aria-labelledby="teacher-daily-plan-title">
    <span>오늘의 놀이</span><h2 id="teacher-daily-plan-title">계획 저장 기능 준비 중</h2>
    <p>계획 테이블을 만드는 정식 마이그레이션이 적용되어야 설정을 저장할 수 있어요. 데이터 보호를 위해 임시 저장으로 우회하지 않습니다.</p>
    {!readiness.migration_recorded && <p>정식 마이그레이션 기록이 확인되지 않았어요.</p>}
    {readiness.missing_tables.length > 0 && <details><summary>필요한 스키마 확인</summary><code>{readiness.missing_tables.join(', ')}</code></details>}
  </section>;
  if (!readiness) return <section className="teacher-lms__card teacher-lms__card--wide" aria-labelledby="teacher-daily-plan-title">
    <span>오늘의 놀이</span><h2 id="teacher-daily-plan-title">계획 기능 상태를 확인할 수 없어요</h2>
    {catalogFailed ? <><p role="alert">놀이 목록과 계획 설정을 불러오지 못했어요.</p>
      <button type="button" onClick={() => { setCatalogFailed(false); setReload(n => n + 1); }}>다시 불러오기</button>
    </> : <p>{message || '권한과 저장 스키마를 확인하는 중이에요.'}</p>}
    <p>상태를 확인하지 못한 동안 계획 저장을 열지 않습니다.</p>
  </section>;

  return <section className="teacher-lms__card teacher-lms__card--wide" aria-labelledby="teacher-daily-plan-title">
    <div className="teacher-lms__card-heading"><div><span>담당 아동 · {date}</span><h2 id="teacher-daily-plan-title">오늘의 놀이 계획</h2></div></div>
    <p>필수 놀이는 순서대로 진행돼요. 목표 시간은 아이를 재촉하는 제한으로 사용하지 않아요.</p>
    {planResolved && plan !== null && !canEditPersistedPlan(plan) && <p role="note">이미 시작되었거나 유아가 선택한 계획은 그대로 보존돼요. 새 계획은 다른 날짜를 선택해 설정해 주세요.</p>}
    <form onSubmit={event => void save(event)}>
      <label>놀이 날짜 <input type="date" value={date} disabled={busy} onChange={event => setDate(event.target.value)} /></label>
      <label>놀이 분량 설정 <select disabled={busy || !planEditable} value={adjustmentMode} onChange={event => setAdjustmentMode(event.target.value === 'manual' ? 'manual' : 'auto')}>
        <option value="auto" disabled={automaticAdjustmentDisabled(allowAutoAdjustment)}>자동 조절{allowAutoAdjustment ? '' : ' (검수 전용)'}</option><option value="manual">직접 설정</option>
      </select></label>
      {adjustmentMode === 'auto' && <p role="status">{allowAutoAdjustment
        ? '자동 조절은 격리된 합성 검수에서만 사용할 수 있어요.'
        : '저장된 자동 조절 계획은 실제 아동 놀이에서 시작할 수 없어요. 직접 설정으로 바꾸고 놀이별 분량을 입력한 뒤 저장해 주세요.'}</p>}
      <fieldset disabled={busy || !planEditable}><legend>오늘 진행할 필수 놀이</legend>{eligible.map(activity => <label key={activity.id}>
        <input type="checkbox" checked={required.includes(activity.id)} onChange={() => toggle(required, setRequired, activity.id)} />
        {activity.title} · v{activity.version}
        {adjustmentMode === 'manual' && hasRounds(activity.config) && <span>분량 <input aria-label={`${activity.title} 라운드 분량`} type="number" min="1" max="1000" placeholder="미설정" value={roundLimits[activity.id] ?? ''} onChange={event => setRoundLimits(current => ({ ...current, [activity.id]: event.target.value }))} /></span>}
      </label>)}</fieldset>
      <label>두 놀이의 목표 시간 (튜토리얼 포함)
        <select disabled={busy || !planEditable} value={dailyTargetMinutes} onChange={event => setDailyTargetMinutes(Number(event.target.value))}>
          {[10, 11, 12, 13, 14, 15].map(minutes => <option key={minutes} value={minutes}>{minutes}분</option>)}
        </select>
      </label>
      <p>아동에게 남은 시간을 표시하지 않습니다. 15분 제한의 자동 적용은 아직 준비 중입니다.</p>
      <fieldset disabled={busy || !planEditable}><legend>유아가 추가로 고를 수 있는 놀이</legend>{eligible.map(activity => <label key={activity.id}>
        <input type="checkbox" checked={allowed.includes(activity.id)} onChange={() => toggle(allowed, setAllowed, activity.id)} />{activity.title}
      </label>)}<label>추가 선택 한도 <input type="number" min="0" max="20" value={maximumAdded} onChange={event => setMaximumAdded(Number(event.target.value))} /></label></fieldset>
      <label>놀이 개수 <input type="number" min={Math.max(1, required.length)} max={Math.max(1, allowed.length)} value={randomCount} disabled={busy || !planEditable} onChange={event => setRandomCount(Number(event.target.value))} /></label>
      <button type="button" disabled={busy || !planEditable || !allowed.length} onClick={randomize}>허용 놀이에서 무작위 구성</button>
      <ol aria-label="오늘의 놀이 순서">{required.map((id, index) => <li key={`${id}-${index}`}>
        {index + 1}. {byVersion.get(id)?.title ?? '놀이'}
        <button type="button" disabled={busy || !planEditable || index === 0} aria-label={`${index + 1}번째 놀이 위로`} onClick={() => move(index, -1)}>위로</button>
        <button type="button" disabled={busy || !planEditable || index === required.length - 1} aria-label={`${index + 1}번째 놀이 아래로`} onClick={() => move(index, 1)}>아래로</button>
      </li>)}</ol>
      <button type="submit" disabled={busy || !planEditable || required.length !== DAILY_PLAY_TIME_POLICY.baseItemCount}>{busy ? '저장 중…' : plan ? '계획 수정 저장' : '오늘의 계획 저장'}</button>
    </form>
    {import.meta.env.MODE !== 'isolated' && planResolved && plan?.local_date === date && date === localDate()
      && pending?.length && pending.length > 0 ? <div>
        {pending[0].status === 'in_progress'
          ? <p>진행 중인 놀이는 시작한 탭에서 이어 주세요.</p>
          : <><p>저장된 계획을 시작하면 이 탭의 교사 로그인이 종료돼요.</p>
            <button type="button" className="teacher-primary" disabled={busy || pending.some(item => item.configuration.adjustment_mode === 'auto')}
              onClick={() => void launch()}>이 아동으로 놀이 시작</button></>}
      </div> : null}
    <p role="status">{message}</p>
    <p>선택한 시간 예산은 각 계획 항목 설정으로 저장됩니다. 실제 수행 시간 기록과 AI의 문제 수·반복·안내량 조정은 백엔드 실행 계약에 아직 연결되지 않았습니다.</p>
  </section>;
}
