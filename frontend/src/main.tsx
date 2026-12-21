import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App, { phaseForPlayPath } from './App';
import { TeacherChildDashboard, TeacherDashboard, TeacherLogin } from './components/TeacherPortal';
import { TeacherDemoDashboard } from './components/TeacherDemoDashboard';
import { SecretLandPhaserScene } from './components/SecretLandPhaserScene';
import { SecretLandScenePreview } from './components/SecretLandScenePreview';
import { isLearningGameId } from './game/learning/types';
import { PikiIntroGsapPreview } from './components/PikiIntroGsapPreview';
import { audioManager } from './game/audioManager';
import './styles.css';

const ChestAttractionLab = import.meta.env.DEV
  ? lazy(() => import('./components/ChestAttractionLab').then((module) => ({ default: module.ChestAttractionLab })))
  : () => null;
const PikiRigLab = import.meta.env.DEV
  ? lazy(() => import('./components/PikiRigLab').then((module) => ({ default: module.PikiRigLab })))
  : () => null;
const IsolatedReviewLauncher = import.meta.env.MODE === 'isolated'
  ? lazy(() => import('./components/IsolatedReviewLauncher').then((module) => ({ default: module.IsolatedReviewLauncher })))
  : () => null;
const IsolatedReviewDashboard = import.meta.env.MODE === 'isolated'
  ? lazy(() => import('./components/IsolatedReviewDashboard').then((module) => ({ default: module.IsolatedReviewDashboard })))
  : () => null;

const pathname = window.location.pathname;
const query = new URLSearchParams(window.location.search);
const queryGame = query.get('game');
const useV3SecretLandRoutePreview = import.meta.env.DEV
  && pathname === '/play/world-phaser-scenes'
  && query.get('testUnlock') === 'walk'
  && query.get('prototypeRig') === '1';
const page = import.meta.env.DEV && pathname === '/dev/piki-rig-lab' ? <Suspense fallback={<p>리그 실험실을 불러오는 중…</p>}><PikiRigLab /></Suspense>
  : import.meta.env.DEV && pathname === '/dev/chest-attraction-lab' ? <Suspense fallback={<p>보물상자 실험실을 불러오는 중…</p>}><ChestAttractionLab /></Suspense>
  : import.meta.env.DEV && pathname === '/dev/piki-intro-gsap' ? <PikiIntroGsapPreview />
  : useV3SecretLandRoutePreview ? <SecretLandPhaserScene />
  : import.meta.env.DEV && pathname === '/play/world-phaser-scenes' ? <SecretLandScenePreview />
  : import.meta.env.MODE === 'isolated' && (pathname === '/teacher/dashboard' || pathname === '/__review/start')
    ? <Suspense fallback={<p>검수 아동을 불러오는 중…</p>}><IsolatedReviewLauncher /></Suspense>
  : import.meta.env.MODE === 'isolated' && pathname.startsWith('/__review/teacher/')
    ? <Suspense fallback={<p>기관 놀이 기록을 불러오는 중…</p>}><IsolatedReviewDashboard playerId={pathname.split('/').at(-1) ?? ''} /></Suspense>
  : pathname === '/play/world-phaser' ? <SecretLandPhaserScene />
  : pathname === '/teacher/login' ? <TeacherLogin />
  : pathname === '/teacher/dashboard' ? <TeacherDashboard />
  : pathname === '/teacher/demo/child' ? <TeacherDemoDashboard />
  : pathname.startsWith('/teacher/children/') ? <TeacherChildDashboard childId={pathname.split('/').at(-1) ?? ''} />
  : <App initialPhase={phaseForPlayPath(pathname, window.location.search)}
      initialLearningGameId={isLearningGameId(queryGame) ? queryGame : undefined} />;

document.addEventListener('click', event => {
  const target = event.target;
  if (target instanceof Element && target.closest('button:not(:disabled), a, [role="button"]')) {
    void audioManager.play('buttonTap');
  }
}, true);

let isolatedProfileSafe = true;
if (import.meta.env.MODE === 'isolated') {
  try {
    const key = 'pikipick.api.player.v1';
    const testPlayer = '00000000-0000-4000-8000-000000000101';
    const existing = localStorage.getItem(key);
    const reviewPlayers = [
      '20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002',
      '20000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000004',
      '20000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000006',
      '20000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000008',
      '20000000-0000-4000-8000-000000000009',
      '20000000-0000-4000-8000-000000000010',
      '20000000-0000-4000-8000-000000000011',
      '20000000-0000-4000-8000-000000000012',
    ];
    if (existing && existing !== testPlayer && !reviewPlayers.includes(existing)) isolatedProfileSafe = false;
    else if (!existing) localStorage.setItem(key, testPlayer);
  } catch { isolatedProfileSafe = false; }
}
createRoot(document.getElementById('root')!).render(<StrictMode>{import.meta.env.MODE === 'isolated' && <div role="status" style={{position:'fixed',top:0,left:'50%',transform:'translateX(-50%)',zIndex:99999,background:'#8b3517',color:'white',padding:'4px 14px',fontWeight:800,pointerEvents:'none'}}>{import.meta.env.VITE_ISOLATED_STORAGE_MODE === 'persistent' ? '격리 검수 · 합성 기록은 로컬 파일에 저장' : '격리 테스트 · 저장 기록은 임시 데이터'}</div>}{isolatedProfileSafe ? page : <p>테스트 전용 빈 Chrome 프로필에서 열어 주세요.</p>}</StrictMode>);
