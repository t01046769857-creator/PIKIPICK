import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { getTeacherChildren, getTeacherDashboard, hasTeacherSession, logoutTeacher, type TeacherChild, type TeacherDashboardData, type TeacherExecutionEvidenceItem } from '../teacher/teacherApi';
import { fetchContentCatalog, type ApiContent } from '../game/contentCatalog';
import { contentHasRecordedExperience, getAnalyticsModule, metricLabel } from '../teacher/contentAnalytics';
import { TeacherDailyPlan } from './TeacherDailyPlan';
import './TeacherLmsDashboard.css';

const periods = [7, 30, 90] as const;
type Tab = 'overview' | 'plan' | 'content' | 'evidence' | 'support';
const weekdayLabels = ['월', '화', '수', '목', '금', '토', '일'];
const gestureLabels: Record<string, string> = { ROCK: '바위', SCISSORS: '가위', PAPER: '보' };

function Empty({ children }: { children: ReactNode }) { return <p className="teacher-lms__empty">{children}</p>; }

function formatObservedDuration(value: number | null) {
  return value === null ? '측정 기록 없음' : `${(value / 1000).toFixed(1)}초`;
}

export function ExecutionEvidencePanel({ evidence }: { evidence: TeacherDashboardData['execution_evidence'] }) {
  if (!evidence?.available) return <section className="teacher-lms__card teacher-lms__card--wide">
    <h2>계획 놀이 실행 기록</h2><p className="teacher-lms__note">이 데이터베이스에는 계획 실행 상세 스키마가 없어 표시할 수 없습니다.</p>
  </section>;
  if (!evidence.items.length) return null;
  return <section className="teacher-lms__card teacher-lms__card--wide teacher-lms__execution" aria-label="계획 놀이 실행 기록">
    <div className="teacher-lms__card-heading"><div><span>계획과 실제 실행</span><h2>놀이 진행·도움·판단 기록</h2></div>
      <small>실제 기록과 합성 검수 기록을 구분합니다.</small></div>
    <div className="teacher-lms__execution-list">{evidence.items.map((item: TeacherExecutionEvidenceItem) => <article className="teacher-lms__execution-item" key={item.item_id}>
      <header><div><strong>{item.activity_title}</strong><span>{item.plan_date} · 계획 v{item.plan_version} · 순서 {item.position + 1}</span></div>
        <b className={item.data_origin === 'synthetic' ? 'is-synthetic' : 'is-actual'}>{item.data_origin === 'synthetic' ? '합성 검수 기록' : '실제 놀이 기록'}</b></header>
      <dl><div><dt>진행</dt><dd>{item.status}</dd></div>
        <div><dt>문제 분량</dt><dd>{item.confirmed_rounds === null ? '미확정' : `${item.completed_rounds}/${item.confirmed_rounds} 완료`}</dd></div>
        <div><dt>남은 문제</dt><dd>{item.remaining_rounds === null ? '산출 불가' : item.remaining_rounds}</dd></div>
        <div><dt>시도 이벤트</dt><dd>{item.attempt_count}</dd></div>
        <div><dt>독립 수행 시도</dt><dd>{item.independent_attempt_count}</dd></div>
        <div><dt>도움 뒤 수행</dt><dd>{item.help_assisted_attempt_count}</dd></div>
        <div><dt>도움 구분 근거 없음</dt><dd>{item.unclassified_attempt_count}</dd></div>
        <div><dt>도움 이벤트</dt><dd>{item.support_event_count}</dd></div>
        <div><dt>도움이 기록된 라운드</dt><dd>{item.hint_round_count}</dd></div>
        <div><dt>정답 방법 공개 라운드</dt><dd>{item.answer_revealed_round_count}</dd></div>
        <div><dt>누적 화면 활성 시간 관찰값</dt><dd>{formatObservedDuration(item.round_active_elapsed_ms)}</dd></div>
        <div><dt>라운드 시간 자료</dt><dd>{item.time_measurement === 'checkpointed_foreground' ? '모든 라운드 관찰' : item.time_measurement === 'checkpointed_foreground_partial' ? `일부 라운드 (${item.timed_round_count}/${item.timed_round_count + item.unmeasured_round_count})` : '기록 없음'}</dd></div>
        <div><dt>답변 간격 합</dt><dd>{formatObservedDuration(item.attempt_interval_ms_total)}</dd></div>
      </dl>
      {item.decisions.length > 0 && <div className="teacher-lms__execution-decisions"><b>서버 확정 문제</b><ul>{item.decisions.map(decision => <li key={decision.decision_id}>
        {decision.round_ordinal ? `라운드 ${decision.round_ordinal}` : '초기 문제'} · {decision.level ? `${decision.level}단계` : '수준 미기록'} · {decision.policy_version ?? '정책 버전 미기록'} · {decision.applied ? '실행 이벤트 확인' : '적용 확인 대기'}
      </li>)}</ul></div>}
      {item.recommendation && <p className="teacher-lms__execution-recommendation"><b>검수용 권고</b> · {item.recommendation.reason ?? '근거 미기록'} · {item.recommendation.applied ? '권고 적용' : '권고만 기록'}</p>}
    </article>)}</div>
    <p className="teacher-lms__note">시간은 답안 간격과 라운드별 화면 활성 관찰값을 따로 표시합니다. 화면 관찰값은 서버 시계로 측정한 전체 체류 시간이 아닙니다.</p>
  </section>;
}

function BarList({ items, label, value, itemKeys = [] }: { items: { label: string; value: number }[]; label: string; value: string; itemKeys?: string[] }) {
  const max = Math.max(1, ...items.map(item => item.value));
  if (!items.length) return <Empty>{label} 기록이 아직 없습니다.</Empty>;
  return <div className="teacher-lms__bars" aria-label={label}>{items.map((item, index) => <div key={item.label} data-activity={itemKeys[index]}><span>{item.label}</span><i><b style={{ width: `${(item.value / max) * 100}%` }} /></i><strong>{item.value}{value}</strong></div>)}</div>;
}

function EvidencePanel({ evidence, onClose }: { evidence: TeacherDashboardData['metric_evidence'][number] | null; onClose: () => void }) {
  return <aside className="teacher-lms__evidence-panel" aria-label="분석 상세"><div className="teacher-lms__panel-heading"><div><span>분석 근거</span><h2>{evidence ? evidence.activity_slug : '지표를 선택해 주세요'}</h2></div>{evidence && <button type="button" onClick={onClose} aria-label="상세 패널 닫기">닫기</button>}</div>
    {evidence ? <><dl className="teacher-lms__facts"><div><dt>대상 기간</dt><dd>최근 {evidence.period_days}일</dd></div><div><dt>원본 데이터 수</dt><dd>{evidence.event_count}건</dd></div><div><dt>버전</dt><dd>{evidence.data_version}</dd></div></dl><h3>계산식</h3><code>{evidence.formula}</code><h3>계산된 지표</h3><ul className="teacher-lms__plain-list">{evidence.metrics.map(metric => <li key={metric.key}><b>{metric.value}</b> {metric.key}<small>{metric.definition}</small></li>)}</ul><h3>해석의 한계</h3><ul className="teacher-lms__plain-list">{evidence.limitations.map(item => <li key={item}>{item}</li>)}</ul></> : <p className="teacher-lms__panel-note">그래프나 지표 카드를 선택하면 승인된 원본 기록과 계산 기준을 확인할 수 있습니다.</p>}
  </aside>;
}

function ContentCatalogCards({ catalog, data, selected, onSelect }: { catalog: ApiContent[]; data: TeacherDashboardData; selected: string; onSelect: (slug: string) => void }) {
  return <div className="teacher-lms__catalog" aria-label="놀이 콘텐츠 카탈로그">{catalog.map(content => {
    const recorded = contentHasRecordedExperience(data, content.slug);
    return <button type="button" key={content.slug} className={`${selected === content.slug ? 'is-selected ' : ''}${content.status === 'COMING_SOON' ? 'is-coming-soon' : ''}`} onClick={() => onSelect(content.slug)}>
      <span>{content.title}</span><small>{content.status === 'PLAYABLE' ? recorded ? '경험 기록 있음' : '아직 경험하지 않음' : '준비 중'}</small>
    </button>;
  })}</div>;
}

function ContentAnalysisView({ content, data, onEvidence }: { content: ApiContent | undefined; data: TeacherDashboardData; onEvidence: (slug: string) => void }) {
  const module = getAnalyticsModule(content);
  const activity = data.activities.find(item => item.activity_slug === content?.slug);
  const metrics = data.content_metrics.find(item => item.activity_slug === content?.slug);
  if (!content || content.status === 'COMING_SOON' || !module.supported) return <section className="teacher-lms__card teacher-lms__card--wide teacher-lms__coming-soon"><span>콘텐츠 상태</span><h2>{content?.title ?? '콘텐츠'} · COMING_SOON</h2><p>{module.limitation}</p><small>실행·기록·분석 모듈이 준비되기 전까지 실제 데이터나 평가 수치를 표시하지 않습니다.</small></section>;
  return <><section className="teacher-lms__card"><div className="teacher-lms__card-heading"><div><span>콘텐츠 분석</span><h2>{module.title}</h2></div><small>분석 모듈: {module.slug}</small></div>{activity ? <><div className="teacher-lms__metric-highlight"><b>{activity.attempts}</b><span>실제 round_result 시도</span><b>{activity.target_choices}</b><span>목표 일치 선택</span></div><p className="teacher-lms__note">목표 불일치 {activity.target_misses}회는 재도전으로 해석하지 않습니다.</p></> : <Empty>선택한 콘텐츠의 승인된 기록이 없습니다.</Empty>}</section><section className="teacher-lms__card"><div className="teacher-lms__card-heading"><div><span>손동작 선택</span><h2>실제 이벤트 분포</h2></div></div><BarList items={data.gesture_distribution.map(item => ({ label: gestureLabels[item.gesture] ?? item.gesture, value: item.count }))} label="손동작 선택" value="회" /></section><section className="teacher-lms__card teacher-lms__card--wide"><div className="teacher-lms__card-heading"><div><span>콘텐츠 지표</span><h2>원본 이벤트 기반 계산</h2></div><button type="button" className="teacher-lms__text-button" onClick={() => onEvidence(content.slug)}>계산 근거 보기</button></div>{metrics ? <div className="teacher-lms__metric-cards">{metrics.metrics.map(item => <button type="button" key={item.key} onClick={() => onEvidence(content.slug)}><b>{metricLabel(module, item.key)}</b><span>{item.value}회</span><small>{item.definition}</small></button>)}</div> : <Empty>분석 가능한 이벤트가 없습니다.</Empty>}</section></>;
}

function DashboardView({ data, days, catalog, tab, onTab, childId }: { data: TeacherDashboardData; days: number; catalog: ApiContent[]; tab: Tab; onTab: (next: Tab) => void; childId: string }) {
  const [evidence, setEvidence] = useState<TeacherDashboardData['metric_evidence'][number] | null>(null);
  const [selectedContent, setSelectedContent] = useState(catalog.find(item => item.status === 'PLAYABLE')?.slug ?? '');
  useEffect(() => { if (!selectedContent && catalog.length) setSelectedContent(catalog.find(item => item.status === 'PLAYABLE')?.slug ?? catalog[0].slug); }, [catalog, selectedContent]);
  const evidenceBySlug = useMemo(() => new Map(data.metric_evidence.map(item => [item.activity_slug, item])), [data.metric_evidence]);
  const activityBars = data.activities.map(item => ({ label: item.activity, value: item.attempts }));
  const weekdayBars = data.weekday_distribution.map(item => ({ label: weekdayLabels[item.weekday] ?? '기타', value: item.attempts }));
  const gestureBars = data.gesture_distribution.map(item => ({ label: gestureLabels[item.gesture] ?? item.gesture, value: item.count }));
  const chooseEvidence = (activitySlug: string) => setEvidence(evidenceBySlug.get(activitySlug) ?? null);
  const pageTitle = tab === 'overview' ? '전체 현황' : tab === 'plan' ? '오늘의 놀이 계획' : tab === 'content' ? '아동별 놀이 기록' : tab === 'evidence' ? '분석 근거' : '추천·교육적 점검';
  const scopeLabel = data.scope === 'INSTITUTION_PLAY_HISTORY' ? '기관에서 배정된 놀이 기록' : '승인된 가정 놀이 기록';
  return <div className="teacher-lms__layout"><div className="teacher-lms__main"><header className="teacher-lms__dashboard-heading"><div><span>교육 담당자 · {scopeLabel}</span><h1>{pageTitle}</h1><p>최근 {days}일 · 다른 아동과 비교하지 않고 한 아동의 놀이 기록만 확인합니다.</p></div><span className="teacher-lms__scope">권한 범위: {scopeLabel}</span></header>
    <div className="teacher-lms__summary"><div><b>{data.summary.participations}</b><span>참여 세션</span></div><div><b>{data.summary.attempts}</b><span>시도</span></div><div><b>{data.summary.target_choices}</b><span>목표에 맞는 선택</span></div><div><b>{data.summary.target_misses}</b><span>다시 살펴볼 선택</span></div></div>
    <nav className="teacher-lms__tabs" aria-label="대시보드 탭">{([['overview', '전체 놀이 경험'], ['plan', '오늘의 놀이 계획'], ['content', '콘텐츠별 분석'], ['evidence', '분석 근거'], ['support', '교육적 근거·점검']] as const).map(([key, label]) => <button type="button" key={key} className={tab === key ? 'is-active' : ''} onClick={() => onTab(key)}>{label}</button>)}</nav>
    {tab === 'overview' && <ExecutionEvidencePanel evidence={data.execution_evidence} />}
    {tab === 'overview' && <div className="teacher-lms__content-grid"><section className="teacher-lms__card teacher-lms__card--wide"><div className="teacher-lms__card-heading"><div><span>참여 현황</span><h2>콘텐츠별 경험</h2></div><small>지표를 선택하면 근거가 열립니다.</small></div><div onClick={event => { const target = (event.target as HTMLElement).closest('[data-activity]')?.getAttribute('data-activity'); if (target) chooseEvidence(target); }}><BarList items={activityBars} itemKeys={data.activities.map(item => item.activity_slug)} label="콘텐츠별 시도" value="회" /></div></section>
      <section className="teacher-lms__card"><div className="teacher-lms__card-heading"><div><span>기간 변화</span><h2>일별 참여 추이</h2></div></div>{data.trend.length ? <div className="teacher-lms__trend">{data.trend.map(item => <div key={item.date} title={`${item.date}: ${item.attempts}회`}><i style={{ height: `${Math.max(12, item.attempts * 18)}px` }} /><span>{item.date.slice(5)}</span></div>)}</div> : <Empty>추이를 표시할 기록이 부족합니다.</Empty>}</section>
      <section className="teacher-lms__card"><div className="teacher-lms__card-heading"><div><span>참여 패턴</span><h2>요일별 분포</h2></div></div><BarList items={weekdayBars} label="요일별 시도" value="회" /></section>
      <section className="teacher-lms__card teacher-lms__card--wide"><div className="teacher-lms__card-heading"><div><span>놀이 여정</span><h2>최근 경험 타임라인</h2></div><small>승인된 이벤트만 표시합니다.</small></div>{data.recent_events.length ? <ol className="teacher-lms__timeline">{data.recent_events.slice(0, 6).map(event => <li key={event.id}><b>{event.occurred_at ? new Date(event.occurred_at).toLocaleDateString('ko-KR') : '미기록'}</b><span>{event.event_type} · {event.success === true ? '목표 일치' : event.success === false ? '목표 불일치' : '결과 미기록'}</span></li>)}</ol> : data.recent_sessions.length ? <ol className="teacher-lms__timeline">{data.recent_sessions.slice(0, 6).map((session, index) => <li key={`${session.date}-${session.activity_slug}-${index}`}><b>{new Date(session.date).toLocaleDateString('ko-KR')}</b><span>{session.activity} · {session.attempts}회 시도 · {session.status}</span></li>)}</ol> : <Empty>여정을 표시할 기록이 없습니다.</Empty>}</section><section className="teacher-lms__card"><div className="teacher-lms__card-heading"><div><span>새로운 경험</span><h2>아직 선택하지 않은 놀이</h2></div></div><p className="teacher-lms__note">선택하지 않았다는 사실을 선호하지 않음으로 해석하지 않습니다.</p><div className="teacher-lms__new-experiences">{catalog.filter(item => item.status === 'PLAYABLE' && !contentHasRecordedExperience(data, item.slug)).map(item => <span key={item.slug}>{item.title}</span>)}{!catalog.some(item => item.status === 'PLAYABLE' && !contentHasRecordedExperience(data, item.slug)) && <small>현재 공개된 놀이를 모두 경험했거나 카탈로그 기록이 없습니다.</small>}</div></section><section className="teacher-lms__card"><div className="teacher-lms__card-heading"><div><span>그림책 주제 연결</span><h2>연계 가능한 주제</h2></div></div>{data.book_recommendation_topic ? <p>{data.book_recommendation_topic}</p> : <p className="teacher-lms__unsupported">기록에서 연결된 주제가 없습니다. 실제 도서 추천 결과는 미지원입니다.</p>}</section></div>}
    {tab === 'plan' && <TeacherDailyPlan key={childId} playerId={childId} />}
    {tab === 'content' && <div className="teacher-lms__content-grid"><section className="teacher-lms__card teacher-lms__card--wide"><div className="teacher-lms__card-heading"><div><span>LXP 콘텐츠 카탈로그</span><h2>분석할 놀이 선택</h2></div><small>PLAYABLE만 실제 기록을 분석합니다.</small></div><ContentCatalogCards catalog={catalog} data={data} selected={selectedContent} onSelect={setSelectedContent} /></section><ContentAnalysisView content={catalog.find(item => item.slug === selectedContent)} data={data} onEvidence={chooseEvidence} /></div>}
    {tab === 'evidence' && <div className="teacher-lms__content-grid"><section className="teacher-lms__card teacher-lms__card--wide"><div className="teacher-lms__card-heading"><div><span>출처가 있는 지표</span><h2>계산 근거를 선택하세요</h2></div></div><div className="teacher-lms__metric-cards">{data.metric_evidence.length ? data.metric_evidence.map(item => <button type="button" key={item.activity_slug} onClick={() => setEvidence(item)}><b>{item.activity_slug}</b><span>{item.event_count}개 이벤트 · {item.data_version}</span><span>{item.formula}</span></button>) : <Empty>현재 기간에 분석 가능한 이벤트가 없습니다.</Empty>}</div></section><section className="teacher-lms__card"><div className="teacher-lms__card-heading"><div><span>원본 이벤트</span><h2>최근 {data.recent_events.length}건</h2></div></div><ul className="teacher-lms__event-list">{data.recent_events.slice(0, 10).map(event => <li key={event.id}><b>{event.event_type}</b><span>{event.details.player ? `${gestureLabels[event.details.player] ?? event.details.player} · ${gestureLabels[event.details.opponent ?? ''] ?? event.details.opponent}` : '상세 미기록'}</span><small>{event.success === true ? '성공' : event.success === false ? '실패' : '결과 미기록'}</small></li>)}</ul></section></div>}
    {tab === 'support' && <div className="teacher-lms__content-grid"><section className="teacher-lms__card"><div className="teacher-lms__card-heading"><div><span>다음 활동</span><h2>추천 근거</h2></div></div><p>{data.recommendation_basis}</p>{data.recommendations.length ? data.recommendations.map(item => <article className="teacher-lms__recommendation" key={item.kind}><h3>{item.title}</h3><p>{item.reason}</p>{item.available_path && <a href={item.available_path}>놀이 선택으로 이동</a>}</article>) : <Empty>현재 기록에서 선택 가능한 다음 놀이 추천이 없습니다.</Empty>}</section><section className="teacher-lms__card"><div className="teacher-lms__card-heading"><div><span>교육적 근거</span><h2>누리과정 연결</h2></div></div><p className="teacher-lms__unsupported">{data.education_evidence.reason}</p><h3>담당자 점검 메모</h3><textarea aria-label="담당자 점검 메모" placeholder="관찰한 내용을 기록할 수 있습니다. 저장 기능은 별도 승인 후 연결됩니다." disabled /></section><section className="teacher-lms__card teacher-lms__card--wide"><div className="teacher-lms__card-heading"><div><span>그림책</span><h2>연계 추천</h2></div></div><p>{data.book_recommendations.reason}</p></section></div>}
  </div>{tab !== 'plan' && <EvidencePanel evidence={evidence} onClose={() => setEvidence(null)} />}</div>;
}

export function TeacherLmsDashboard({ childId }: { childId?: string }) {
  const [children, setChildren] = useState<TeacherChild[]>([]); const [selected, setSelected] = useState(childId ?? ''); const [days, setDays] = useState(30);
  const [catalog, setCatalog] = useState<ApiContent[]>([]);
  const [tab, setTab] = useState<Tab>('overview');
  const [data, setData] = useState<TeacherDashboardData | null>(null); const [error, setError] = useState('');
  const [logoutError, setLogoutError] = useState(''); const [logoutBusy, setLogoutBusy] = useState(false);
  useEffect(() => { if (!hasTeacherSession()) { setError('AUTH_REQUIRED'); return; } getTeacherChildren().then(result => { setChildren(result.children); setSelected(current => current || result.children[0]?.id || ''); }).catch(error => setError(error.message)); }, []);
  useEffect(() => { fetchContentCatalog().then(result => setCatalog(result ?? [])); }, []);
  useEffect(() => { if (!selected) return; setData(null); setError(''); getTeacherDashboard(selected, days).then(setData).catch(error => setError(error.message)); }, [selected, days]);
  const childOptions = useMemo(() => children.map((child, index) => ({ ...child, label: `담당 아동 ${index + 1}` })), [children]);
  if (error === 'AUTH_REQUIRED') return <section className="teacher-lms__gate"><h1>담당자 로그인이 필요합니다.</h1><a href="/teacher/login">로그인으로 이동</a></section>;
  if (error === 'CHILD_FORBIDDEN') return <section className="teacher-lms__gate"><h1>이 아동의 기록을 볼 권한이 없습니다.</h1><a href="/teacher/dashboard">담당 아동 목록으로</a></section>;
  const handleLogout = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (logoutBusy) return;
    setLogoutBusy(true); setLogoutError('');
    void logoutTeacher().then(() => window.location.assign('/teacher/login')).catch(() => {
      setLogoutError('로그아웃을 서버에 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
    }).finally(() => setLogoutBusy(false));
  };
  return <section className="teacher-lms teacher-lms--workspace"><aside className="teacher-lms__sidebar" aria-label="LMS 메뉴"><div className="teacher-lms__sidebar-brand"><strong>PIKIPICK</strong><span>교육 담당자 LMS</span></div><nav className="teacher-lms__sidebar-nav">{([['overview', '전체 현황'], ['plan', '오늘의 놀이 계획'], ['content', '아동별 놀이 기록'], ['evidence', '분석 근거'], ['support', '추천·교육적 점검']] as const).map(([key, label]) => <button type="button" key={key} className={tab === key ? 'is-active' : ''} onClick={() => setTab(key)}>{label}</button>)}</nav><a className="teacher-lms__sidebar-link" href="/play">아이용 화면</a><a className="teacher-lms__sidebar-link" href="/teacher/login" aria-disabled={logoutBusy} onClick={handleLogout}>{logoutBusy ? '로그아웃 중…' : '로그아웃'}</a></aside><div className="teacher-lms__workspace-main">{logoutError && <p role="alert" className="teacher-lms__logout-error">{logoutError}</p>}<header className="teacher-lms__toolbar"><div><span>PIKIPICK 개인 담당자 LMS</span><h1>담당 아동 현황</h1></div><label>조회 기간<select value={days} onChange={event => setDays(Number(event.target.value))}>{periods.map(value => <option value={value} key={value}>최근 {value}일</option>)}</select></label></header>{childOptions.length > 0 && <nav className="teacher-lms__children" aria-label="담당 아동 선택">{childOptions.map(child => <button type="button" key={child.id} className={child.id === selected ? 'is-selected' : ''} onClick={() => setSelected(child.id)}>{child.label}</button>)}</nav>}{!children.length && !error && <Empty>승인된 HOME 기록을 조회할 담당 아동이 없습니다.</Empty>}{data ? <DashboardView data={data} days={days} catalog={catalog} tab={tab} onTab={setTab} childId={selected} /> : selected ? <Empty>권한을 확인하고 기록을 불러오는 중입니다.</Empty> : null}</div></section>;
}
