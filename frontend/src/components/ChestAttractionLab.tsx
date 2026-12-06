import { useEffect, useMemo, useRef, useState } from 'react';
import { badgeAssetByConceptId } from '../assets/badges/badgeAssets';
import bodyUrl from '../assets/treasure/chest-attraction-v1/chest-body.png';
import interiorUrl from '../assets/treasure/chest-attraction-v1/chest-interior.png';
import lidClosedUrl from '../assets/treasure/chest-attraction-v1/chest-lid-closed.png';
import lidOpenUrl from '../assets/treasure/chest-attraction-v1/chest-lid-open.png';
import masterClosedUrl from '../assets/treasure/chest-attraction-v1/chest-master-closed.png';
import openingVfxUrl from '../assets/treasure/chest-attraction-v1/chest-opening-vfx.png';
import shadowUrl from '../assets/treasure/chest-attraction-v1/chest-shadow.png';
import { CHEST_LAYOUT } from './chestAttractionGeometry';
import { ChestAttractionPixi, type ChestLayerOptions, type ChestPose } from './chestAttractionPixi';
import './ChestAttractionLab.css';

const INITIAL_LAYERS: ChestLayerOptions = {
  interior: true,
  light: true,
  shadow: true,
  bloom: true,
  particles: true,
  debug: false,
};

const LAYER_LABELS: ReadonlyArray<{ key: keyof ChestLayerOptions; label: string }> = [
  { key: 'shadow', label: '그림자' },
  { key: 'interior', label: '상자 내부' },
  { key: 'light', label: '빛 에셋' },
  { key: 'bloom', label: 'Bloom 필터' },
  { key: 'particles', label: '별가루 파티클' },
  { key: 'debug', label: 'Pivot / Anchor 표시' },
];

export function ChestAttractionLab() {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ChestAttractionPixi | null>(null);
  const badgeRef = useRef<HTMLDivElement>(null);
  const rewardFinishedRef = useRef(false);
  const [pose, setPose] = useState<ChestPose | 'animating'>('closed');
  const [layers, setLayers] = useState(INITIAL_LAYERS);
  const [engineReady, setEngineReady] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [status, setStatus] = useState('닫힌 상자 조립 미리보기');
  const [animationRun, setAnimationRun] = useState(0);
  const [enhancedVfx, setEnhancedVfx] = useState(true);
  const badgeImage = badgeAssetByConceptId['treasure-chest'];
  const fallbackPose: ChestPose = pose === 'master' ? 'master' : pose === 'open' ? 'open' : 'closed';
  const stageDescription = useMemo(() => fallback
    ? 'Pixi WebGL을 사용할 수 없어 정적 원화 조립 미리보기로 표시합니다.'
    : engineReady ? 'PixiJS 레이어 미리보기' : '그래픽 엔진 준비 중', [engineReady, fallback]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let disposed = false;
    let scene: ChestAttractionPixi | null = null;
    ChestAttractionPixi.create(host).then((created) => {
      if (disposed) {
        created.destroy();
        return;
      }
      scene = created;
      sceneRef.current = created;
      created.setLayerOptions(layers);
      created.setPose(pose === 'animating' ? 'closed' : pose);
      setEngineReady(true);
      setFallback(false);
    }).catch((error: unknown) => {
      if (disposed) return;
      console.error('ChestAttractionLab Pixi 초기화 실패', error);
      setFallback(true);
      setEngineReady(false);
      setStatus('WebGL 미지원: CSS 정적 조립 미리보기');
    });
    return () => {
      disposed = true;
      scene?.destroy();
      if (sceneRef.current === scene) sceneRef.current = null;
    };
    // Initial state is applied immediately after scene creation. Later state
    // changes are handled by the dedicated effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.setLayerOptions(layers);
  }, [layers]);

  useEffect(() => {
    if (pose !== 'master' && pose !== 'closed' && pose !== 'open') return;
    sceneRef.current?.setPose(pose, rewardFinishedRef.current && pose === 'open');
    rewardFinishedRef.current = false;
    if (pose === 'closed') setStatus('닫힌 상자 조립 미리보기');
    if (pose === 'open') setStatus('열린 상자 조립 미리보기');
    if (pose === 'master') setStatus('첨부된 닫힌 기준 원화 미리보기');
  }, [pose]);

  useEffect(() => {
    if (animationRun === 0) return;
    const badge = badgeRef.current;
    if (!badge || !sceneRef.current) return;
    sceneRef.current.playOpening(badge, () => {
      rewardFinishedRef.current = true;
      setPose('open');
      setStatus('테스트 연출 완료 · 실제 배지는 지급되지 않았습니다');
    }, enhancedVfx);
    // The selected mode is captured when playback starts, not when the control changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animationRun]);

  const selectPose = (next: ChestPose) => {
    sceneRef.current?.setPose(next);
    hideBadgePopup(badgeRef.current);
    setPose(next);
    setStatus(next === 'master' ? '첨부된 닫힌 기준 원화 미리보기' : next === 'open' ? '열린 상자 조립 미리보기' : '닫힌 상자 조립 미리보기');
  };

  const playOpening = () => {
    if (!sceneRef.current || !badgeImage) return;
    hideBadgePopup(badgeRef.current);
    setPose('animating');
    setStatus('가상 배지 획득 연출 재생 중 · 서버 기록 없음');
    setAnimationRun((run) => run + 1);
  };

  const reset = () => {
    sceneRef.current?.setPose('closed');
    hideBadgePopup(badgeRef.current);
    setPose('closed');
    setStatus('닫힌 상자 조립 미리보기');
  };

  return (
    <main className="chest-attraction-lab" aria-label="보물상자 2D 어트랙션 개발 실험실">
      <header className="chest-attraction-lab__header">
        <div>
          <p className="chest-attraction-lab__eyebrow">개발 전용 · 서버 보상과 분리</p>
          <h1>보물상자 어트랙션 실험실</h1>
          <p>분리 에셋 조립, 뒤쪽 경첩, 빛과 배지 팝업을 검수합니다.</p>
        </div>
        <a className="chest-attraction-lab__back" href="/play">기존 화면</a>
      </header>

      <section className="chest-attraction-lab__workspace">
        <div className="chest-attraction-lab__preview-column">
          <div className="chest-attraction-lab__stage-wrap">
            <div className="chest-attraction-lab__stage" ref={hostRef} aria-label={stageDescription}>
              {fallback && <FallbackChest pose={fallbackPose} layers={layers} />}
              <div
                ref={badgeRef}
                className={`chest-attraction-lab__badge-popup${enhancedVfx ? ' is-enhanced' : ''}`}
                style={{ visibility: 'hidden', opacity: 0, transform: 'none' }}
              >
                <span className="chest-attraction-lab__badge-halo" aria-hidden="true" />
                <span className="chest-attraction-lab__badge-orbit is-back" aria-hidden="true"><i /><i /><i /></span>
                <img src={badgeImage} alt="공식 보물상자 배지 테스트 미리보기" />
                <span className="chest-attraction-lab__badge-orbit is-front" aria-hidden="true"><i /><i /><i /></span>
              </div>
              {!engineReady && !fallback && <div className="chest-attraction-lab__loading">상자 에셋 준비 중…</div>}
            </div>
          </div>
          <div className="chest-attraction-lab__status" aria-live="polite">{status}</div>
          {fallback && <p className="chest-attraction-lab__fallback-note">정적 레이어만 표시됩니다. Bloom·파티클·GSAP 타임라인은 WebGL을 사용할 수 있을 때 검증하세요.</p>}
        </div>

        <aside className="chest-attraction-lab__controls" aria-label="보물상자 실험 제어">
          <section className="chest-attraction-lab__control-group">
            <h2>상태 비교</h2>
            <div className="chest-attraction-lab__button-row">
              <button type="button" aria-pressed={pose === 'closed'} onClick={() => selectPose('closed')}>레이어 닫힘</button>
              <button type="button" aria-pressed={pose === 'open'} onClick={() => selectPose('open')}>레이어 열림</button>
              <button type="button" aria-pressed={pose === 'master'} onClick={() => selectPose('master')}>기준 원화</button>
            </div>
          </section>

          <section className="chest-attraction-lab__control-group">
            <h2>연출 확인</h2>
            <label><input type="checkbox" checked={enhancedVfx} disabled={pose === 'animating'} onChange={(event) => setEnhancedVfx(event.target.checked)} /> 개선된 마법 효과 (해제 시 기존 효과)</label>
            <div className="chest-attraction-lab__button-row">
              <button type="button" className="is-primary" disabled={!engineReady || !badgeImage} onClick={playOpening}>가상 획득 연출</button>
              <button type="button" onClick={reset}>처음으로</button>
            </div>
            <p className="chest-attraction-lab__hint">테스트 연출은 배지나 DB 기록을 생성하지 않습니다.</p>
          </section>

          <section className="chest-attraction-lab__control-group">
            <h2>레이어 검사</h2>
            <div className="chest-attraction-lab__layer-list">
              {LAYER_LABELS.map(({ key, label }) => (
                <label key={key}>
                  <input type="checkbox" checked={layers[key]} onChange={(event) => setLayers((current) => ({ ...current, [key]: event.target.checked }))} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="chest-attraction-lab__readout">
            <h2>좌표 기준</h2>
            <dl>
              <div><dt>원본 아트보드</dt><dd>1254 × 1254</dd></div>
              <div><dt>논리 화면</dt><dd>{CHEST_LAYOUT.frame.width} × {CHEST_LAYOUT.frame.height}</dd></div>
              <div><dt>뒤쪽 경첩 축</dt><dd>(627, 704)</dd></div>
              <div><dt>앞쪽 가림 레이어</dt><dd>몸체 · z 30</dd></div>
            </dl>
          </section>
        </aside>
      </section>
    </main>
  );
}

function FallbackChest({ pose, layers }: { pose: ChestPose; layers: ChestLayerOptions }) {
  const images = pose === 'master'
    ? [{ src: masterClosedUrl, className: 'master' }]
    : [
      ...(layers.shadow ? [{ src: shadowUrl, className: 'shadow' }] : []),
      ...(pose === 'open' && layers.interior ? [{ src: interiorUrl, className: 'interior' }] : []),
      { src: pose === 'open' ? lidOpenUrl : lidClosedUrl, className: pose === 'open' ? 'lid-open' : 'lid-closed' },
      { src: bodyUrl, className: 'body' },
      ...(layers.light && pose === 'open' ? [{ src: openingVfxUrl, className: 'vfx' }] : []),
    ];
  return (
    <div className={`chest-attraction-lab__fallback-world is-${pose}`} aria-hidden="true">
      {images.map(({ src, className }) => <img key={className} className={`chest-attraction-lab__fallback-layer is-${className}`} src={src} alt="" />)}
    </div>
  );
}

function hideBadgePopup(badge: HTMLElement | null): void {
  if (!badge) return;
  badge.style.visibility = 'hidden';
  badge.style.opacity = '0';
  badge.style.transform = 'none';
}
