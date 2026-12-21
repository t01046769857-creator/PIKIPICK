import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createDailyPlan, getDailyPlan, getTeacherActivities, type DailyPlan, type TeacherActivityOption } from '../teacher/teacherApi';

function localDate(): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts();
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

/** Disposable Phase 01 review only. Round counts are review fixtures, not production teaching policy. */
export function DailyReviewTeacherPlan({ playerId, onPlanChange }: { playerId: string; onPlanChange?: (plan: DailyPlan) => void }) {
  const [date, setDate] = useState(localDate);
  const [rpsRounds, setRpsRounds] = useState(2);
  const [countRounds, setCountRounds] = useState(2);
  const [maximum, setMaximum] = useState(1);
  const [plan, setPlan] = useState<DailyPlan | null>(null);
  const [activities, setActivities] = useState<TeacherActivityOption[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const versions = useMemo(() => {
    const indexed = new Map<string, { activity: TeacherActivityOption; versionId: string }>();
    for (const activity of activities) {
      const version = activity.versions[0];
      if (version) indexed.set(activity.slug, { activity, versionId: version.id });
    }
    return indexed;
  }, [activities]);

  useEffect(() => {
    let active = true;
    void getTeacherActivities().then(result => { if (active) setActivities(result.activities); })
      .catch(() => { if (active) setMessage('활동 버전을 불러오지 못했어요.'); });
    return () => { active = false; };
  }, []);

  const read = async () => {
    setBusy(true); setMessage('');
    try { const loaded = await getDailyPlan(playerId, date); setPlan(loaded); onPlanChange?.(loaded); }
    catch { setPlan(null); setMessage('이 날짜의 정식 계획을 확인하지 못했어요.'); }
    finally { setBusy(false); }
  };

  const create = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage('');
    const rps = versions.get('rock-paper-scissors');
    const counting = versions.get('finger-count');
    if (!rps || !counting) {
      setMessage('가위바위보와 수 세기의 활성 버전을 확인할 수 없어요.');
      setBusy(false);
      return;
    }
    try {
      const created = await createDailyPlan(playerId, {
        plan_id: crypto.randomUUID(), local_date: date, max_child_added: maximum,
        allowed_activity_version_ids: [rps.versionId, counting.versionId],
        activities: [
          { activity_version_id: rps.versionId, configuration: { adjustment_mode: 'manual', round_limit: rpsRounds } },
          { activity_version_id: counting.versionId, configuration: { adjustment_mode: 'manual', round_limit: countRounds } },
        ],
      });
      setPlan(created);
      onPlanChange?.(created);
      setMessage('격리 검수 계획을 정식 일일 계획 API에 저장했어요.');
    } catch { setMessage('계획을 만들지 못했어요. 날짜의 기존 계획과 교사 권한을 확인해 주세요.'); }
    finally { setBusy(false); }
  };

  return <section className="teacher-lms__card" aria-labelledby="daily-review-plan-title">
    <h2 id="daily-review-plan-title">오늘의 놀이 계획 · 격리 검수</h2>
    <p>아래 분량은 격리 검수용입니다. 운영 교육 규칙을 설정하지 않습니다.</p>
    <form onSubmit={event => void create(event)}>
      <label>날짜 <input type="date" required value={date} onChange={event => setDate(event.target.value)} /></label>{' '}
      <label>가위바위보 횟수 <input type="number" min="1" max="50" required value={rpsRounds} onChange={event => setRpsRounds(Number(event.target.value))} /></label>{' '}
      <label>수 세기 횟수 <input type="number" min="1" max="50" required value={countRounds} onChange={event => setCountRounds(Number(event.target.value))} /></label>{' '}
      <label>추가 선택 한도 <input type="number" min="0" max="10" required value={maximum} onChange={event => setMaximum(Number(event.target.value))} /></label>{' '}
      <button type="submit" disabled={busy}>계획 만들기</button>{' '}
      <button type="button" disabled={busy} onClick={() => void read()}>계획 확인</button>
    </form>
    {message && <p role="status">{message}</p>}
    {plan && <ol>{plan.items.map(item => {
      const activity = [...versions.values()].find(value => value.versionId === item.activity_version_id)?.activity;
      const rounds = item.configuration.round_limit;
      return <li key={item.id}>{activity?.title ?? '놀이'} · {typeof rounds === 'number' ? `${rounds}회` : '분량 미설정'} · {item.origin === 'teacher_planned' ? '교사 계획' : item.origin === 'child_added' ? '유아 추가' : '자유 놀이'} · {item.status}</li>;
    })}</ol>}
  </section>;
}
