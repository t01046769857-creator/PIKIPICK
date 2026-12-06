import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import playgroundBackground from '../assets/backgrounds/piki-playground-intro-background.png';
import { pikiExpressions } from '../assets/characters/piki/assetMap';
import playStartBody from '../assets/characters/piki/intro-layers/piki-intro-play-start-body.png';
import playStartHand from '../assets/characters/piki/intro-layers/piki-intro-play-start-hand.png';
import { BrandLogo } from './BrandLogo';
import { PikiSpeechBubble } from './PikiSpeechBubble';
import { StoryNavigation } from './StoryNavigation';
import './PikiIntroGsapPreview.css';

type IntroPhase = 'PEEK' | 'REVEAL' | 'ENTER' | 'FRONT_WALK' | 'REACH' | 'HOLD';

const invitation = '\uB0B4 \uC190 \uC7A1\uC544\uBCFC\uB798?';
const phaseLabels: readonly IntroPhase[] = ['PEEK', 'REVEAL', 'ENTER', 'FRONT_WALK', 'REACH', 'HOLD'];

const phaseTimes: Record<IntroPhase, number> = {
  PEEK: 0,
  REVEAL: 0.7,
  ENTER: 1.5,
  FRONT_WALK: 2.02,
  REACH: 3.37,
  HOLD: 4.08,
};

function preloadAndDecode(source: string): Promise<void> {
  return new Promise(resolve => {
    const image = new Image();
    const finish = () => resolve();
    image.onload = () => {
      if (typeof image.decode !== 'function') return finish();
      void image.decode().catch(() => undefined).finally(finish);
    };
    image.onerror = finish;
    image.src = source;
  });
}

function navigationPath(destination: 'home' | 'play' | 'practice' | 'secret' | 'imagination') {
  return {
    home: '/play',
    play: '/play/games',
    practice: '/play/rule-practice',
    secret: '/play/world',
    imagination: '/play/imagination',
  }[destination];
}

export function PikiIntroGsapPreview() {
  const artboardRef = useRef<HTMLDivElement>(null);
  const motionRef = useRef<HTMLDivElement>(null);
  const characterRef = useRef<HTMLDivElement>(null);
  const storyRef = useRef<HTMLDivElement>(null);
  const peekRef = useRef<HTMLImageElement>(null);
  const surprisedRef = useRef<HTMLImageElement>(null);
  const reachRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLImageElement>(null);
  const playStartHandRef = useRef<HTMLImageElement>(null);
  const speechRef = useRef<HTMLDivElement>(null);
  const handTargetRef = useRef<HTMLButtonElement>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const idleTimelineRef = useRef<gsap.core.Timeline | null>(null);
  const leaveTimerRef = useRef<number | null>(null);
  const beginningRef = useRef(false);
  const hasSpokenRef = useRef(false);
  const soundEnabledRef = useRef(true);
  const [phase, setPhase] = useState<IntroPhase>('PEEK');
  const [assetsReady, setAssetsReady] = useState(false);
  const [debug, setDebug] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [paused, setPaused] = useState(true);
  const [timeScale, setTimeScale] = useState(1);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [interactionStatus, setInteractionStatus] = useState('손을 눌러 실제 시작 반응을 확인하세요.');

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const speakInvitation = useCallback(() => {
    if (!soundEnabledRef.current || !('speechSynthesis' in window) || hasSpokenRef.current) return;
    hasSpokenRef.current = true;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(invitation);
    utterance.lang = 'ko-KR';
    utterance.rate = 0.9;
    utterance.pitch = 1.25;
    window.speechSynthesis.speak(utterance);
  }, []);

  const setPreviewPhase = useCallback((next: IntroPhase) => setPhase(next), []);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      pikiExpressions.introPeekRight,
      pikiExpressions.surprised,
      playStartBody,
      playStartHand,
    ].map(preloadAndDecode)).then(() => {
      if (!cancelled) setAssetsReady(true);
    });
    return () => { cancelled = true; };
  }, []);

  useLayoutEffect(() => {
    if (!assetsReady || !motionRef.current || !characterRef.current || !storyRef.current || !peekRef.current || !surprisedRef.current || !reachRef.current || !bodyRef.current || !playStartHandRef.current || !speechRef.current) return undefined;

    const motion = motionRef.current;
    const character = characterRef.current;
    const story = storyRef.current;
    const peek = peekRef.current;
    const surprised = surprisedRef.current;
    const reach = reachRef.current;
    const body = bodyRef.current;
    const startHand = playStartHandRef.current;
    const speech = speechRef.current;

    const tl = gsap.timeline({ paused: true });
    timelineRef.current = tl;

    const peekX = () => window.innerWidth / 2 - motion.offsetWidth * 0.24;
    gsap.set(motion, { x: peekX, y: '-8%', scale: 0.48, rotation: -4 });
    gsap.set(character, { y: 0 });
    gsap.set(story, { opacity: 1 });
    gsap.set(peek, { opacity: 1 });
    gsap.set(surprised, { opacity: 0 });
    gsap.set(reach, { opacity: 0 });
    gsap.set(body, { opacity: 1 });
    gsap.set(startHand, { opacity: 0 });
    gsap.set(handTargetRef.current, { opacity: 0, pointerEvents: 'none' });
    gsap.set(speech, { opacity: 0, y: 8 });

    tl.addLabel('PEEK', 0)
      .call(() => setPreviewPhase('PEEK'), [], 'PEEK')
      .to(motion, { x: peekX, y: '-10%', scale: 0.52, duration: 0.7, ease: 'power2.out' }, 'PEEK')
      .addLabel('REVEAL', 0.7)
      .call(() => setPreviewPhase('REVEAL'), [], 'REVEAL')
      .to(motion, { x: () => window.innerWidth / 2 - motion.offsetWidth * 0.27, y: '-3%', rotation: -1, duration: 0.8, ease: 'sine.inOut' }, 'REVEAL')
      .to(peek, { opacity: 0, duration: 0.18, ease: 'power1.out' }, 'REVEAL+=0.56')
      .to(surprised, { opacity: 1, duration: 0.18, ease: 'power1.out' }, 'REVEAL+=0.56')
      .addLabel('ENTER', 1.5)
      .call(() => setPreviewPhase('ENTER'), [], 'ENTER')
      .to(motion, { x: 0, y: 0, scale: 1, rotation: 0, duration: 0.52, ease: 'power2.inOut' }, 'ENTER')
      .addLabel('FRONT_WALK', 2.02)
      .call(() => setPreviewPhase('FRONT_WALK'), [], 'FRONT_WALK')
      // No approved front-facing walk cycle exists in the 2D intro art set.
      // Keep the feet and shadow on the ground and use only a restrained approach.
      .to(motion, { x: '-=2vw', duration: 1.35, ease: 'sine.inOut' }, 'FRONT_WALK')
      .addLabel('REACH', 3.37)
      .call(() => setPreviewPhase('REACH'), [], 'REACH')
      .to(story, { opacity: 0, duration: 0.22, ease: 'power1.inOut' }, 'REACH')
      .to(reach, { opacity: 1, duration: 0.22, ease: 'power1.inOut' }, 'REACH')
      .to(startHand, { opacity: 1, duration: 0.2, ease: 'power1.out' }, 'REACH+=0.08')
      .to(handTargetRef.current, { opacity: 1, pointerEvents: 'auto', duration: 0.01 }, 'REACH+=0.28')
      .addLabel('HOLD', 4.08)
      .call(() => {
        setPreviewPhase('HOLD');
        speakInvitation();
      }, [], 'HOLD')
      .to(speech, { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out' }, 'HOLD')
      .call(() => {
        idleTimelineRef.current?.kill();
        idleTimelineRef.current = gsap.timeline({ repeat: -1, yoyo: true })
          .to(character, { y: '-2px', duration: 2.7, ease: 'sine.inOut' });
      }, [], 'HOLD+=0.01');

    if (reducedMotion) {
      tl.progress(1).pause();
      setPreviewPhase('HOLD');
      setPaused(true);
      gsap.set(speech, { opacity: 1, y: 0 });
    } else {
      tl.play();
      setPaused(false);
    }

    return () => {
      tl.kill();
      idleTimelineRef.current?.kill();
      idleTimelineRef.current = null;
      if (timelineRef.current === tl) timelineRef.current = null;
      if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, [assetsReady, reducedMotion, setPreviewPhase, speakInvitation]);

  const replay = () => {
    const tl = timelineRef.current;
    if (!tl) return;
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    beginningRef.current = false;
    hasSpokenRef.current = false;
    setIsLeaving(false);
    setInteractionStatus('처음부터 다시 재생 중입니다.');
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    tl.restart(true);
    setPaused(false);
  };

  const togglePlayback = () => {
    const tl = timelineRef.current;
    if (!tl || tl.progress() >= 1) return replay();
    if (tl.paused()) {
      tl.play();
      idleTimelineRef.current?.play();
      setPaused(false);
    } else {
      tl.pause();
      idleTimelineRef.current?.pause();
      setPaused(true);
    }
  };

  const jumpToPhase = (next: IntroPhase) => {
    const tl = timelineRef.current;
    if (!tl) return;
    tl.pause().time(phaseTimes[next]);
    idleTimelineRef.current?.kill();
    idleTimelineRef.current = null;
    setPreviewPhase(next);
    setPaused(true);
    if (next === 'HOLD') {
      gsap.set(handTargetRef.current, { opacity: 1, pointerEvents: 'auto' });
      idleTimelineRef.current = gsap.timeline({ repeat: -1, yoyo: true }).to(characterRef.current, { y: '-2px', duration: 2.7, ease: 'sine.inOut' });
      hasSpokenRef.current = false;
      speakInvitation();
    } else if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const setPlaybackScale = (next: number) => {
    timelineRef.current?.timeScale(next);
    setTimeScale(next);
  };

  const beginPlay = () => {
    if (beginningRef.current || !motionRef.current) return;
    if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
    beginningRef.current = true;
    setIsLeaving(true);
    idleTimelineRef.current?.kill();
    idleTimelineRef.current = null;
    setInteractionStatus('손잡기 반응 완료 · onBegin() 호출 준비');
    timelineRef.current?.pause();
    gsap.to(motionRef.current, { y: '-2%', scale: 1.04, duration: 0.46, ease: 'power2.inOut' });
    leaveTimerRef.current = window.setTimeout(() => {
      setInteractionStatus('ACTIVITY_SELECT으로 이동합니다.');
      // The standalone preview mirrors the production onBegin destination.
      window.location.assign(navigationPath('play'));
    }, 460);
    window.setTimeout(() => setInteractionStatus('개발 검수 화면 유지 중 · 운영 이동은 실행하지 않았습니다.'), 520);
  };

  return (
    <main className={`intro-gsap-preview ${isLeaving ? 'intro-gsap-preview--leaving' : ''}`}>
      <img className="intro-gsap-preview__background" src={playgroundBackground} alt="" aria-hidden="true" />
      <header className="intro-gsap-preview__topbar">
        <div className="intro-gsap-preview__brand"><BrandLogo variant="intro" /></div>
        <StoryNavigation
          soundEnabled={soundEnabled}
          onSound={() => {
            if (soundEnabled && 'speechSynthesis' in window) window.speechSynthesis.cancel();
            setSoundEnabled(value => !value);
          }}
          onNavigate={destination => { window.location.assign(navigationPath(destination)); }}
        />
      </header>

      <section className="intro-gsap-preview__stage" aria-label="GSAP 기반 피키 인트로 검수 화면">
        <div className="intro-gsap-preview__artboard" ref={artboardRef}>
          <div className="intro-gsap-preview__motion" ref={motionRef}>
            <div className="intro-gsap-preview__character" ref={characterRef}>
              <div className="intro-gsap-preview__story" ref={storyRef} aria-hidden="true">
                <img ref={peekRef} className="intro-gsap-layer intro-gsap-layer--peek" src={pikiExpressions.introPeekRight} alt="" draggable="false" />
                <img ref={surprisedRef} className="intro-gsap-layer intro-gsap-layer--surprised" src={pikiExpressions.surprised} alt="" draggable="false" />
              </div>
              <div className="intro-gsap-preview__reach" ref={reachRef} aria-hidden={phase !== 'REACH' && phase !== 'HOLD'}>
                <img ref={bodyRef} className="intro-gsap-layer intro-gsap-layer--body" src={playStartBody} alt="피키 몸체" draggable="false" />
                <img ref={playStartHandRef} className="intro-gsap-layer intro-gsap-layer--start-hand" src={playStartHand} alt="" draggable="false" />
                <span className="intro-gsap-preview__sparkles" aria-hidden="true"><i /><i /><i /></span>
                <button ref={handTargetRef} className="intro-gsap-preview__hand-target" type="button" onClick={beginPlay} aria-label="피키 손을 눌러 놀이 시작" disabled={phase !== 'REACH' && phase !== 'HOLD'} />
              </div>
              <span className="intro-gsap-preview__ground-shadow" aria-hidden="true" />
              <div ref={speechRef} className="intro-gsap-preview__speech"><PikiSpeechBubble variant="hand">{invitation}</PikiSpeechBubble></div>
            </div>
          </div>
          <div className={`intro-gsap-preview__debug ${debug ? 'is-visible' : ''}`} aria-hidden="true">
            <span className="intro-gsap-preview__debug-baseline" />
            <span className="intro-gsap-preview__debug-anchor" />
            <span className="intro-gsap-preview__debug-label">artboard 1323×1189 · foot baseline 1189</span>
          </div>
        </div>
      </section>

      <aside className="intro-gsap-preview__controls" aria-label="인트로 검수 컨트롤">
        <div className="intro-gsap-preview__status"><strong>GSAP Preview · {phase}</strong><span>{interactionStatus}</span></div>
        <div className="intro-gsap-preview__control-row">
          <button type="button" onClick={replay}>다시 재생</button>
          <button type="button" onClick={togglePlayback}>{paused ? '재생' : '일시정지'}</button>
          <span className="intro-gsap-preview__speed-label">속도</span>
          {[0.5, 1].map(value => <button key={value} type="button" className={timeScale === value ? 'is-selected' : ''} onClick={() => setPlaybackScale(value)}>{value === 0.5 ? '0.5배속' : '정상 속도'}</button>)}
          <label className="intro-gsap-preview__debug-toggle"><input type="checkbox" checked={debug} onChange={event => setDebug(event.target.checked)} /> 기준선/Anchor</label>
        </div>
        <div className="intro-gsap-preview__phase-row">
          {phaseLabels.map(item => <button key={item} type="button" className={phase === item ? 'is-selected' : ''} onClick={() => jumpToPhase(item)}>{item}</button>)}
        </div>
      </aside>
      {!assetsReady && <div className="intro-gsap-preview__loading">인트로 에셋을 준비하고 있어요…</div>}
    </main>
  );
}
