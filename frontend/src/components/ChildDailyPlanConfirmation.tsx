import gameRps from '../assets/game-selection/game-rps.png';
import gameMukjjippa from '../assets/game-selection/game-mukjjippa.png';
import gameFingerCount from '../assets/game-selection/game-finger-count.png';
import gameNumberPlay from '../assets/game-selection/game-number-play.png';
import gamePatternSequence from '../assets/game-selection/game-pattern-sequence.png';
import gameReading from '../assets/game-selection/game-reading.png';
import { PikiCharacter } from './PikiCharacter';
import type { ParticipantDailyPlan } from '../game/participantPlan';
import './ChildDailyPlanConfirmation.css';

const imageBySlug: Record<string, string> = {
  'rock-paper-scissors': gameRps,
  'muk-jji-ppa': gameMukjjippa,
  'finger-count': gameFingerCount,
  'number-play': gameNumberPlay,
  'pattern-order': gamePatternSequence,
  'picture-book': gameReading,
};

export function ChildDailyPlanConfirmation({ plan, currentItemId, onConfirm, error, loading = false }: {
  plan: ParticipantDailyPlan | null;
  currentItemId: string;
  onConfirm: () => void;
  error?: string;
  loading?: boolean;
}) {
  if (loading) return <main className="child-plan-confirm" aria-busy="true">
    <PikiCharacter expression="curious" size="large" />
    <h1>피키가 오늘의 놀이를 보고 있어요</h1>
    <p role="status">잠깐만 기다려 줘요.</p>
  </main>;

  if (error || !plan) return <main className="child-plan-confirm">
    <PikiCharacter expression="encourage" size="large" />
    <h1>오늘의 놀이를 확인하지 못했어요</h1>
    <p role="alert">{error ?? '계획을 다시 확인해 주세요.'}</p>
    <a className="child-plan-confirm__back" href="/teacher/dashboard">교사 화면으로 돌아가기</a>
  </main>;

  const ordered = plan.items.filter(item => item.status !== 'cancelled');
  const active = ordered.find(item => item.id === currentItemId);
  return <main className="child-plan-confirm" aria-labelledby="child-plan-confirm-title" data-plan-origin={plan.dataOrigin}>
    <div className="child-plan-confirm__character"><PikiCharacter expression="basicGreeting" size="large" /></div>
    <p className="child-plan-confirm__kicker">피키와 오늘의 놀이</p>
    <h1 id="child-plan-confirm-title">오늘은 이 놀이를 해볼까?</h1>
    <ol className="child-plan-confirm__list" aria-label="오늘의 놀이 순서">
      {ordered.map((item, index) => <li key={item.id} className={item.id === currentItemId ? 'is-current' : ''}>
        {imageBySlug[item.activitySlug] && <img src={imageBySlug[item.activitySlug]} alt="" />}
        <span className="child-plan-confirm__number">{index + 1}</span>
        <strong>{item.title}</strong>
        {item.status === 'completed' && <span className="child-plan-confirm__done">했어요</span>}
        {item.id === currentItemId && <span className="child-plan-confirm__now">먼저 할 놀이</span>}
      </li>)}
    </ol>
    <button className="child-plan-confirm__start" type="button" disabled={!active} onClick={onConfirm}>
      오늘의 놀이 시작
    </button>
  </main>;
}
