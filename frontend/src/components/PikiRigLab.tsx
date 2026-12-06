import { useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import bridge from '../assets/secret-land/world-terrain-compact-rainbow-bridge-v3-2400x800.png';
import master from '../assets/characters/piki/rig-walk-v3-lab/master-registered.png';
import frontBody from '../assets/characters/piki/adventure/directional-preview/front-v1/body-no-legs-aligned.png';
import frontLeftLeg from '../assets/characters/piki/adventure/directional-preview/front-v1/left-leg-aligned.png';
import frontRightLeg from '../assets/characters/piki/adventure/directional-preview/front-v1/right-leg-aligned.png';
import backBody from '../assets/characters/piki/adventure/directional-preview/back-v1/body-no-legs-aligned.png';
import backLeftLeg from '../assets/characters/piki/adventure/directional-preview/back-v1/left-leg-aligned.png';
import backRightLeg from '../assets/characters/piki/adventure/directional-preview/back-v1/right-leg-aligned.png';
import registration from '../assets/characters/piki/rig-walk-v3-lab/registration-v3.json';
import { RAINBOW_BRIDGE_PATH } from './secretLandIntegratedThemes';
import { interpolateGround, minimalHipOffset, solveTwoBone } from './pikiRigMath';

const urls = import.meta.glob('../assets/characters/piki/rig-walk-v3-lab/layers/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const directionalFrameUrls = import.meta.glob('../assets/characters/piki/adventure/walk-v3-review/prepared/*/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const directionalFrames = (direction: 'left' | 'right') => Object.entries(directionalFrameUrls)
  .filter(([path]) => path.includes(`/prepared/${direction}/`))
  .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
  .map(([, url]) => url);
const leftFrames = directionalFrames('left');
const rightFrames = directionalFrames('right');
const layers = Object.entries(registration.layers).sort((a,b) => a[1].drawOrder-b[1].drawOrder);
const scale = 116 / 1536;
export const RIG_REVIEW_SPEEDS = [50, 100, 200, 2000] as const;
type RigReviewSpeed = (typeof RIG_REVIEW_SPEEDS)[number];
type Control = { direction: number; speed: RigReviewSpeed; scenario: string; reset: number; master: boolean; paused: boolean; step: number };

export function PikiRigLab() {
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<'v3' | 'directions'>('v3');
  const [previewFrame, setPreviewFrame] = useState(0);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const control = useRef<Control>({ direction: 0, speed: 200, scenario: 'bridge', reset: 0, master: false, paused: false, step: 0 });
  const [paused, setPaused] = useState(false);
  const update = (patch: Partial<Control>) => {
    Object.assign(control.current, patch);
    if (patch.paused !== undefined) setPaused(patch.paused);
  };
  useEffect(() => {
    if (view !== 'directions' || !previewPlaying) return;
    const timer = window.setInterval(() => setPreviewFrame(frame => (frame + 1) % 4), 140);
    return () => window.clearInterval(timer);
  }, [view, previewPlaying]);
  useEffect(() => {
    if (view !== 'v3') return;
    if (!host.current) return;
    class RigScene extends Phaser.Scene {
      private sprites = new Map<string, Phaser.GameObjects.Image>();
      private x = 1000;
      private travelled = 0;
      private lastDirection = 0;
      private facing = 1;
      private resetSeen = 0;
      private scenario = 'bridge';
      private stats!: Phaser.GameObjects.Text;
      private master!: Phaser.GameObjects.Image;
      preload() {
        this.load.image('rig-bridge', bridge);
        this.load.image('rig-master', master);
        for (const [name, layer] of layers) {
          const path = Object.keys(urls).find(key => key.endsWith(layer.file));
          if (path) this.load.image(`rig-${name}`, urls[path]);
        }
      }
      create() {
        this.add.image(0, 0, 'rig-bridge').setOrigin(0);
        this.master = this.add.image(0, 0, 'rig-master').setOrigin(803.86/1536,1450/1536).setDepth(60);
        for (const [name, layer] of layers) {
          this.sprites.set(name, this.add.image(0, 0, `rig-${name}`).setOrigin(layer.pivot[0]/1536,layer.pivot[1]/1536).setDepth(layer.drawOrder));
        }
        this.stats = this.add.text(20, 20, '', { fontSize: '16px', color: '#fff', backgroundColor: '#362e40', padding: {x: 10,y: 8} }).setScrollFactor(0).setDepth(100);
        this.cameras.main.setBounds(0, 0, 2400, 800);
      }
      update(_time: number, delta: number) {
        const c = control.current;
        const ranges: Record<string, [number,number]> = { flat: [1150,1400], uphill: [800,1300], downhill: [1300,1800], bridge: [800,1800] };
        const range = ranges[c.scenario] ?? ranges.bridge;
        if (this.scenario !== c.scenario || this.resetSeen !== c.reset) {
          this.x = range[0] + (range[1]-range[0])/2; this.travelled = 0; this.scenario = c.scenario; this.resetSeen = c.reset;
        }
        if (c.direction !== this.lastDirection && c.direction !== 0) this.travelled = 0;
        if (c.direction !== 0) this.facing = c.direction;
        this.lastDirection = c.direction;
        const simulationDelta = c.paused ? (c.step > 0 ? 1000 / 60 : 0) : Math.min(delta, 40);
        if (c.paused && c.step > 0) c.step -= 1;
        const previous = this.x;
        this.x = Phaser.Math.Clamp(this.x + c.direction * c.speed * simulationDelta / 1000, ...range);
        this.travelled += Math.abs(this.x-previous);
        const ground = interpolateGround(RAINBOW_BRIDGE_PATH, this.x);
        const facing = this.facing;
        const stride = 250 * scale;
        const cycle = this.travelled / stride;
        const moving = c.direction !== 0 && simulationDelta > 0 && this.x !== previous;
        const body = registration.layers.body.pivot;
        const origin = { x: this.x, y: ground.y };
        this.master.setPosition(origin.x, origin.y).setScale(facing*scale,scale).setVisible(c.master);
        this.sprites.forEach(sprite => sprite.setVisible(!c.master));
        const draw = (name: string, x: number, y: number, rotation = 0) => {
          const sprite = this.sprites.get(name)!;
          sprite.setPosition(origin.x + facing * (x-body[0])*scale, origin.y + (y-1450)*scale)
            .setScale(facing*scale, scale).setRotation(facing*rotation);
        };
        for (const [name, layer] of layers) draw(name, layer.pivot[0], layer.pivot[1]);
        let maxError = 0;
        let rootOffset = 0;
        let stanceReachable = true;
        if (moving) {
          const legs = (['near','far'] as const).map(side => {
            const thigh = registration.layers[`${side}-thigh`], shin = registration.layers[`${side}-shin`], boot = registration.layers[`${side}-boot`];
            const phaseTotal = cycle + (side === 'near' ? 0 : 0.5);
            const phase = phaseTotal % 1;
            // In stance the contact's world X remains fixed for the whole step.
            const advance = phase < 0.6 ? (0.3-phase)*stride : (-0.3 + ((phase-0.6)/0.4)*0.6)*stride;
            const contactX = this.x + facing*((boot.end[0]-body[0])*scale + advance);
            const footGround = interpolateGround(RAINBOW_BRIDGE_PATH, contactX);
            const lift = phase < 0.6 ? 0 : Math.sin(Math.PI*(phase-0.6)/0.4)*38;
            const contactBoardX = body[0] + facing*(contactX-this.x)/scale;
            const contactBoardY = 1450 + (footGround.y-ground.y)/scale-lift;
            const bootAngle = facing*footGround.angle;
            const soleDx = boot.end[0]-boot.pivot[0], soleDy = boot.end[1]-boot.pivot[1];
            const ankleTarget = { x: contactBoardX-(soleDx*Math.cos(bootAngle)-soleDy*Math.sin(bootAngle)), y: contactBoardY-(soleDx*Math.sin(bootAngle)+soleDy*Math.cos(bootAngle)) };
            const hip = {x: thigh.pivot[0], y: thigh.pivot[1]};
            const l1 = Math.hypot(shin.pivot[0]-hip.x,shin.pivot[1]-hip.y), l2 = Math.hypot(boot.pivot[0]-shin.pivot[0],boot.pivot[1]-shin.pivot[1]);
            return { side, thigh, shin, boot, phase, hip, l1, l2, ankleTarget, bootAngle };
          });
          const adjustment = minimalHipOffset(legs.filter(leg => leg.phase < 0.6).map(leg => ({ hip: leg.hip, target: leg.ankleTarget, reach: leg.l1 + leg.l2 - 0.01 })), 110);
          rootOffset = adjustment.offset;
          stanceReachable = adjustment.feasible;
          for (const [name, layer] of layers) draw(name, layer.pivot[0], layer.pivot[1] + rootOffset);
          for (const { side, thigh, shin, boot, hip, l1, l2, ankleTarget, bootAngle } of legs) {
            hip.y += rootOffset;
            const solved = solveTwoBone(hip, ankleTarget, l1, l2, side === 'near' ? -1 : 1);
            maxError = Math.max(maxError, solved.error * scale);
            const rot1 = Math.atan2(solved.knee.y-hip.y,solved.knee.x-hip.x)-Math.atan2(shin.pivot[1]-thigh.pivot[1],shin.pivot[0]-thigh.pivot[0]);
            const rot2 = Math.atan2(solved.ankle.y-solved.knee.y,solved.ankle.x-solved.knee.x)-Math.atan2(boot.pivot[1]-shin.pivot[1],boot.pivot[0]-shin.pivot[0]);
            draw(`${side}-thigh`, hip.x, hip.y, rot1);
            draw(`${side}-shin`, solved.knee.x, solved.knee.y, rot2);
            draw(`${side}-boot`, solved.ankle.x, solved.ankle.y, bootAngle);
            const arm = registration.layers[`${side}-upper-arm`], paw = registration.layers[`${side}-forearm-paw`];
            const a = Math.sin(cycle*Math.PI*2)*(side === 'near' ? 0.18 : -0.18);
            draw(`${side}-upper-arm`, arm.pivot[0], arm.pivot[1] + rootOffset, a);
            const px = paw.pivot[0]-arm.pivot[0], py = paw.pivot[1]-arm.pivot[1];
            draw(`${side}-forearm-paw`, arm.pivot[0]+px*Math.cos(a)-py*Math.sin(a), arm.pivot[1]+rootOffset+px*Math.sin(a)+py*Math.cos(a), a);
          }
        }
        this.cameras.main.centerOn(this.x, 430);
        this.stats.setText(`실제 다리 경로 · x=${this.x.toFixed(1)} y=${ground.y.toFixed(1)}\n속도 ${c.speed}px/s · 주기당 거리 ${stride.toFixed(1)}px · ${moving ? (c.speed/stride).toFixed(1) : '0'}주기/s · ${c.paused ? '일시정지' : '재생'}\nIK 도달 오차 ${maxError.toFixed(2)}px · 몸체 보정 ${(rootOffset*scale).toFixed(2)}px${stanceReachable ? '' : ' · 지지발 도달 불가'}${c.speed===2000 ? '\n고속 검수: 프레임 사이 접지 검증 불가' : ''}`);
      }
    }
    const game = new Phaser.Game({type: Phaser.AUTO, parent: host.current, width: 1100, height: 650, scale: {mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH}, scene: RigScene, backgroundColor: '#f7ecd7'});
    return () => game.destroy(true);
  }, [view]);
  const previewButton = { minHeight: 44, padding: '8px 14px', border: '1px solid #bca98f', borderRadius: 10, background: '#fffaf0', color: '#4a382a', fontWeight: 700, cursor: 'pointer' } as const;
  const directionCard = { minWidth: 0, padding: 10, border: '1px solid #d8c8b3', borderRadius: 14, background: '#fffaf2', textAlign: 'center' as const };
  const directionImage = { height: 250, display: 'grid', placeItems: 'center', overflow: 'hidden', background: 'linear-gradient(45deg,#eee 25%,transparent 25%,transparent 75%,#eee 75%),linear-gradient(45deg,#eee 25%,#fff 25%,#fff 75%,#eee 75%)', backgroundSize: '24px 24px', backgroundPosition: '0 0,12px 12px', borderRadius: 10 };
  const artboard = { width: 'min(100%, 250px)', aspectRatio: '1 / 1', position: 'relative' as const, overflow: 'hidden' };
  const layerStyle = { position: 'absolute' as const, inset: 0, width: '100%', height: '100%', objectFit: 'fill' as const, pointerEvents: 'none' as const };
  const gait = (side: 'left' | 'right', pivot: readonly [number, number], viewDirection: 'front' | 'back') => {
    const phase = (previewFrame + (side === 'right' ? 2 : 0)) % 4;
    const strideDepth = [1, 0, -1, 0][phase];
    const projectedDepth = viewDirection === 'front' ? strideDepth : -strideDepth;
    const rotation = strideDepth * 8;
    const bob = projectedDepth * 7;
    const nearerToViewer = viewDirection === 'front' ? strideDepth > 0 : strideDepth < 0;
    return {
      ...layerStyle,
      transformOrigin: `${pivot[0] / 1254 * 100}% ${pivot[1] / 1254 * 100}%`,
      zIndex: nearerToViewer ? 2 : 0,
      transform: `translateY(${bob}px) scale(${nearerToViewer ? 1.015 : 0.99}) rotate(${side === 'left' ? rotation : -rotation}deg)`,
      transition: 'transform 140ms ease-in-out',
    };
  };
  return <main style={{maxWidth:1100,margin:'auto',padding:16,fontFamily:'sans-serif'}}><h1>피키 리그 접지 실험실</h1><p>기존 V3 리그 검수와 보유 방향 프레임 비교 · 운영 월드 미연결</p>
    <nav aria-label="리그 검수 보기" style={{display:'flex',gap:8,marginBottom:12}}>
      <button type="button" style={previewButton} aria-pressed={view==='v3'} onClick={() => setView('v3')}>V3 리그·접지</button>
      <button type="button" style={previewButton} aria-pressed={view==='directions'} onClick={() => setView('directions')}>4방향 에셋 비교</button>
    </nav>
    {view==='v3' ? <><div ref={host} style={{width:'100%',aspectRatio:'1100 / 650'}} />
    <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:12}}>
      {([['flat','평지'],['uphill','오르막'],['downhill','내리막'],['bridge','다리 전체']] as const).map(([value,label]) => <button key={value} onClick={() => update({scenario:value, paused:false})}>{label}</button>)}
      <button onClick={() => update({direction:-1, paused:false})}>왼쪽 이동</button><button onClick={() => update({direction:0})}>정지</button><button onClick={() => update({direction:1, paused:false})}>오른쪽 이동</button>
      {RIG_REVIEW_SPEEDS.map(speed => <button key={speed} onClick={() => update({speed})}>{speed}px/s</button>)}
      <button onClick={() => update({paused:!control.current.paused})}>{paused ? '재생' : '일시정지'}</button><button onClick={() => update({paused:true, step:control.current.step+1})}>한 프레임</button>
      <button onClick={() => update({master:true,direction:0})}>기준 원화</button><button onClick={() => update({master:false,direction:0})}>레이어 합성</button><button onClick={() => update({reset:control.current.reset+1,direction:0, paused:false, step:0})}>초기화</button>
    </div><p>다리 경로의 완만한 부분을 평지로 사용합니다. 발 고정은 경로 중심선 기준이며 지형 표면·부츠 전체 충돌은 별도 시각 검증이 필요합니다.</p></> : <>
      <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',marginBottom:12}}>
        <button type="button" style={previewButton} onClick={() => setPreviewPlaying(value=>!value)}>{previewPlaying?'일시정지':'재생'}</button>
        <button type="button" style={previewButton} onClick={() => setPreviewFrame(value=>(value+1)%4)}>한 프레임</button>
        <button type="button" style={previewButton} onClick={() => {setPreviewFrame(0);setPreviewPlaying(true);}}>처음으로</button>
        <span style={{fontSize:13,color:'#735f4e'}}>정면·후면은 원화에서 분리한 다리 컷아웃, 좌·우는 기존 4프레임 검수 이미지를 재생합니다. 공통 아트보드와 발바닥 기준선을 사용합니다.</span>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:10}}>
        <section style={directionCard}><h2 style={{fontSize:18,margin:'4px 0'}}>정면</h2><div style={directionImage}><div style={artboard}>
          <img src={frontLeftLeg} alt="정면 왼쪽 다리 컷아웃" style={gait('left',[542.42,1104.54],'front')}/>
          <img src={frontRightLeg} alt="정면 오른쪽 다리 컷아웃" style={gait('right',[697.56,1104.54],'front')}/>
          <img src={frontBody} alt="정면 피키 몸체" style={{...layerStyle,zIndex:1}}/>
        </div></div><strong>정면 원화 · 교차 동작 프리뷰</strong><p style={{fontSize:12,margin:'5px 0'}}>전체 다리 컷아웃 · 추정 Pivot</p></section>
        <section style={directionCard}><h2 style={{fontSize:18,margin:'4px 0'}}>후면</h2><div style={directionImage}><div style={artboard}>
          <img src={backLeftLeg} alt="후면 왼쪽 다리 컷아웃" style={gait('left',[548.99,1032.22],'back')}/>
          <img src={backRightLeg} alt="후면 오른쪽 다리 컷아웃" style={gait('right',[710.87,1032.22],'back')}/>
          <img src={backBody} alt="후면 피키 몸체" style={{...layerStyle,zIndex:1}}/>
        </div></div><strong>제공된 후면 원화 · 교차 동작 프리뷰</strong><p style={{fontSize:12,margin:'5px 0'}}>공통 발바닥 기준선으로 정렬</p></section>
        <section style={directionCard}><h2 style={{fontSize:18,margin:'4px 0'}}>왼쪽</h2><div style={directionImage}>{leftFrames.length ? <img src={leftFrames[previewFrame%leftFrames.length]} alt={`왼쪽 검토용 보행 프레임 ${previewFrame+1}`} style={{width:'min(100%,250px)',height:250,objectFit:'contain'}}/> : null}</div><strong>기존 검수 프레임 {leftFrames.length}장</strong><p style={{fontSize:12,margin:'5px 0'}}>프레임 애니메이션 · V3 리그 아님</p></section>
        <section style={directionCard}><h2 style={{fontSize:18,margin:'4px 0'}}>오른쪽</h2><div style={directionImage}>{rightFrames.length ? <img src={rightFrames[previewFrame%rightFrames.length]} alt={`오른쪽 검토용 보행 프레임 ${previewFrame+1}`} style={{width:'min(100%,250px)',height:250,objectFit:'contain'}}/> : null}</div><strong>기존 검수 프레임 {rightFrames.length}장</strong><p style={{fontSize:12,margin:'5px 0'}}>프레임 애니메이션 · V3 리그 아님</p></section>
      </div>
      <p style={{fontSize:13,color:'#735f4e'}}>좌·우는 walk-v3-review의 4장 검수 시퀀스입니다. 정면·후면은 원본을 보존하고 하체 픽셀 마스크를 분리한 전체 다리 회전 프리뷰이며, 정지 합성·간단 교차 움직임 확인용입니다. 무릎/발목 분리, V3 IK, Foot Locking, 보행 접지 검증은 아직 적용되지 않았습니다.</p>
    </>}
    <a href="/play">돌아가기</a></main>;
}
