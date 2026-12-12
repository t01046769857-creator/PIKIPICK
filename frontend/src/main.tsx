import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App, { phaseForPlayPath } from './App';
import { TeacherChildDashboard, TeacherDashboard, TeacherLogin } from './components/TeacherPortal';
import { TeacherDemoDashboard } from './components/TeacherDemoDashboard';
import { SecretLandPhaserScene } from './components/SecretLandPhaserScene';
import { SecretLandScenePreview } from './components/SecretLandScenePreview';
import { isLearningGameId } from './game/learning/types';
import { PikiIntroGsapPreview } from './components/PikiIntroGsapPreview';
import './styles.css';

const ChestAttractionLab = import.meta.env.DEV
  ? lazy(() => import('./components/ChestAttractionLab').then((module) => ({ default: module.ChestAttractionLab })))
  : () => null;
const PikiRigLab = import.meta.env.DEV
  ? lazy(() => import('./components/PikiRigLab').then((module) => ({ default: module.PikiRigLab })))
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
  : pathname === '/play/world-phaser' ? <SecretLandPhaserScene />
  : pathname === '/teacher/login' ? <TeacherLogin />
  : pathname === '/teacher/dashboard' ? <TeacherDashboard />
  : pathname === '/teacher/demo/child' ? <TeacherDemoDashboard />
  : pathname.startsWith('/teacher/children/') ? <TeacherChildDashboard childId={pathname.split('/').at(-1) ?? ''} />
  : <App initialPhase={phaseForPlayPath(pathname, window.location.search)}
      initialLearningGameId={isLearningGameId(queryGame) ? queryGame : undefined} />;

let isolatedProfileSafe = true;
if (import.meta.env.MODE === 'isolated') {
  try {
    const key = 'pikipick.api.player.v1';
    const testPlayer = '00000000-0000-4000-8000-000000000101';
    const existing = localStorage.getItem(key);
    if (existing && existing !== testPlayer) isolatedProfileSafe = false;
    else localStorage.setItem(key, testPlayer);
  } catch { isolatedProfileSafe = false; }
}
createRoot(document.getElementById('root')!).render(<StrictMode>{import.meta.env.MODE === 'isolated' && <div role="status" style={{position:'fixed',top:0,left:'50%',transform:'translateX(-50%)',zIndex:99999,background:'#8b3517',color:'white',padding:'4px 14px',fontWeight:800,pointerEvents:'none'}}>격리 테스트 · 저장 기록은 임시 데이터</div>}{isolatedProfileSafe ? page : <p>테스트 전용 빈 Chrome 프로필에서 열어 주세요.</p>}</StrictMode>);
