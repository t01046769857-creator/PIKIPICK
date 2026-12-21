import { useEffect, useState } from 'react';
import { getDailyPlan, getIsolatedReviewProfiles, hasTeacherSession, issueInstitutionPlay, type IsolatedReviewProfile } from '../teacher/teacherApi';
import { saveInstitutionPlay } from '../game/institutionPlay';
import { launchAssignedPlan } from './TeacherDailyPlan';

function todayInKorea(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts();
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function IsolatedReviewLauncher() {
  const [profiles, setProfiles] = useState<IsolatedReviewProfile[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [needsLogin, setNeedsLogin] = useState(false);

  useEffect(() => {
    if (!hasTeacherSession()) {
      setNeedsLogin(true);
      return;
    }
    getIsolatedReviewProfiles()
      .then(result => setProfiles(result.profiles))
      .catch(() => {
        setNeedsLogin(true);
        setError('교사 인증이 만료됐어요. 다시 로그인해 주세요.');
      });
  }, []);

  const startPlay = async (profile: IsolatedReviewProfile) => {
    setBusy(profile.key);
    setError('');
    try {
      const todayPlan = await getDailyPlan(profile.player_id, todayInKorea()).catch(cause => {
        if (cause instanceof Error && cause.message === 'NOT_FOUND') return null;
        throw cause;
      });
      if (todayPlan) {
        await launchAssignedPlan(profile.player_id, todayPlan);
        return;
      }

      const lease = await issueInstitutionPlay(profile.player_id);
      if (lease.player_id !== profile.player_id) throw new Error('child_mismatch');
      saveInstitutionPlay({
        token: lease.institution_play_token,
        playerId: lease.player_id,
        expiresAt: lease.expires_at,
      });
      sessionStorage.setItem('pikipick.isolated-review-return.v1', `/__review/teacher/${profile.player_id}`);
      window.location.assign('/play/games');
    } catch {
      setError('담당 권한을 확인하지 못했어요. 교사 로그인과 아동 배정을 확인해 주세요.');
      setBusy(null);
    }
  };

  return (
    <main className="teacher-portal">
      <header className="teacher-portal__header">
        <a href="/teacher/dashboard" aria-label="교사 대시보드로 돌아가기">PIKIPICK · 격리 검수</a>
        <a className="teacher-portal__child-link" href="/teacher/dashboard">교사 대시보드</a>
      </header>
      <section className="teacher-lms__workspace-main" aria-labelledby="isolated-review-title">
        <span className="teacher-kicker">{import.meta.env.VITE_ISOLATED_STORAGE_MODE === 'persistent' ? 'LOCAL REVIEW · 파일 기반 합성 데이터' : 'LOCAL REVIEW · 임시 데이터'}</span>
        <h1 id="isolated-review-title">놀이할 검수 아동을 선택해 주세요</h1>
        <p>{import.meta.env.VITE_ISOLATED_STORAGE_MODE === 'persistent'
          ? '검수 기록은 이 컴퓨터의 격리 파일 DB에 저장됩니다. 놀이 권한은 교사 로그인과 배정 관계를 확인한 뒤 발급합니다.'
          : '놀이 시작 권한은 로그인한 교사와 실제 배정 관계를 확인한 뒤 서버에서 발급합니다.'}</p>
        {needsLogin && <p><a href="/teacher/login">교사로 로그인</a></p>}
        {error && <p role="alert">{error}</p>}
        {!profiles.length && !error && !needsLogin && <p role="status">검수 아동을 불러오는 중…</p>}
        <div className="teacher-lms__content-grid">
          {profiles.map(profile => (
            <article className="teacher-lms__card" data-review-profile={profile.key} key={profile.key}>
              <span className="teacher-kicker">{profile.key === 'fresh' ? '신규 기록'
                : profile.key === 'handoff' ? '연속 놀이 인계 검수'
                : profile.key === 'contract-repro' ? '시작 오류 기록 보존'
                : profile.key === 'help-policy-repro' ? '도움 정책 오류 기록 보존'
                : profile.key === 'stabilization-repro' ? '도움 흐름 기록 보존'
                : profile.key === 'stabilization-final' ? '최종 맞춤 도움 흐름 검수'
                : profile.key === 'stabilization-interaction' ? '도움 피드백 상호작용 검수'
                : profile.key === 'support-persistence' || profile.key === 'support-persistence-final' ? '도움 기록 복원 검수'
                : '보상 상태 검수'}</span>
              <h2>{profile.label}</h2>
              <p>{profile.description}</p>
              <p>획득 배지 {profile.badge_count}개 · 해금 테마 {profile.unlocked_theme_count}/5</p>
              {profile.unlocked_themes.length > 0 && <p>{profile.unlocked_themes.join(' · ')}</p>}
              <button type="button" disabled={busy !== null} onClick={() => void startPlay(profile)}>
                {busy === profile.key ? '권한 확인 중…' : '이 아동으로 놀이 시작'}
              </button>
              <p><a href={'/__review/teacher/' + profile.player_id}>이 아동의 기관 놀이 기록 보기</a></p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
