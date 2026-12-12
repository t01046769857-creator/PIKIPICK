import { useEffect, useState } from 'react';
import {
  getInstitutionChildDashboard,
  getIsolatedReviewProfiles,
  hasTeacherSession,
  issueInstitutionPlay,
  type InstitutionChildDashboard,
  type IsolatedReviewProfile,
} from '../teacher/teacherApi';
import { saveInstitutionPlay } from '../game/institutionPlay';

export function IsolatedReviewDashboard({ playerId }: { playerId: string }) {
  const [data, setData] = useState<InstitutionChildDashboard | null>(null);
  const [profile, setProfile] = useState<IsolatedReviewProfile | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!hasTeacherSession()) {
      setError('담당 교사 로그인이 필요해요.');
      return;
    }
    Promise.all([getInstitutionChildDashboard(playerId), getIsolatedReviewProfiles()])
      .then(([dashboard, result]) => {
        setData(dashboard);
        setProfile(result.profiles.find(item => item.player_id === playerId) ?? null);
      })
      .catch(() => setError('담당·기관 권한을 확인하지 못했어요.'));
  }, [playerId]);

  const startPlay = async () => {
    setBusy(true);
    setError('');
    try {
      const lease = await issueInstitutionPlay(playerId);
      if (lease.player_id !== playerId) throw new Error('child_mismatch');
      saveInstitutionPlay({
        token: lease.institution_play_token,
        playerId: lease.player_id,
        expiresAt: lease.expires_at,
      });
      sessionStorage.setItem('pikipick.isolated-review-return.v1', `/__review/teacher/${playerId}`);
      window.location.assign('/play/games');
    } catch {
      setBusy(false);
      setError('놀이 진입 권한을 확인하지 못했어요.');
    }
  };

  return (
    <main className="teacher-portal" data-testid="isolated-institution-dashboard">
      <header className="teacher-portal__header">
        <a href="/teacher/dashboard">PIKIPICK · 격리 검수</a>
        <a className="teacher-portal__child-link" href="/teacher/dashboard">검수 아동 선택</a>
      </header>
      <section className="teacher-lms__workspace-main" aria-labelledby="review-dashboard-title">
        <span className="teacher-kicker">기관 배정 · 서버 권한 확인</span>
        <h1 id="review-dashboard-title">{profile?.label ?? '담당 아동'}의 놀이 기록</h1>
        {error && <p role="alert">{error} <a href="/teacher/login">교사 로그인</a></p>}
        {!data && !error && <p role="status">기관 기록을 불러오는 중…</p>}
        {data && profile && <>
          <p>{profile.description}</p>
          <p>획득 배지 {profile.badge_count}개 · 해금 테마 {profile.unlocked_theme_count}/5</p>
          {profile.unlocked_themes.length > 0 && <p>{profile.unlocked_themes.join(' · ')}</p>}
          <div className="teacher-lms__summary">
            <div><b>{data.summary.participations}</b><span>참여 세션</span></div>
            <div><b>{data.summary.attempts}</b><span>시도</span></div>
            <div><b>{data.summary.target_choices}</b><span>목표에 맞는 선택</span></div>
            <div><b>{data.summary.target_misses}</b><span>다시 살펴볼 선택</span></div>
          </div>
          <h2>놀이별 기록</h2>
          <ul>
            {data.activities.map(item => <li key={item.activity_slug}>
              {item.activity} · 세션 {item.participations}회 · 시도 {item.attempts}회
            </li>)}
          </ul>
          <h2>최근 세션</h2>
          {data.recent_sessions.length ? <ol>
            {data.recent_sessions.map((session, index) => <li key={session.date + session.activity_slug + index}>
              {session.date} · {session.activity} · {session.rule ?? '규칙 미기록'} · 시도 {session.attempts}회 · {session.status}
            </li>)}
          </ol> : <p>이 아동은 아직 놀이 기록이 없어요.</p>}
          <button type="button" disabled={busy} onClick={() => void startPlay()}>
            {busy ? '권한 확인 중…' : '이 아동으로 놀이 시작'}
          </button>
        </>}
      </section>
    </main>
  );
}
