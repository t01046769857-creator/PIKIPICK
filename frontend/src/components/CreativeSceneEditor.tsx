import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useCreativeDocument } from '../creative/useCreativeDocument';
import { numberPaintPalette } from '../creative/palette';
import { blockBounds, blockPlacementOverlaps, blockStackHeight, hasBlockSupport } from '../creative/blockRules';
import type { CreativeArtwork, CreativeSceneDocument, CreativeSceneElement } from '../creative/types';
import { CreativeSceneArtwork } from './CreativeSceneArtwork';
import { PikiCharacter } from './PikiCharacter';
import './ImaginationExpressionPlay.css';

const sceneTools: Record<CreativeSceneDocument['kind'], string[]> = {
  'shape-invention': ['circle', 'triangle', 'square', 'semicircle', 'wheel'],
  'mirror-drawing': ['stroke'],
  'pattern-workshop': ['bead-circle', 'bead-square', 'bead-star'],
  'magic-garden': ['flower', 'tree', 'seed', 'stone', 'pond', 'butterfly'],
  'block-workshop': ['block-square', 'block-wide', 'block-triangle'],
};
const toolLabels: Record<string, string> = {
  circle: '동그라미', triangle: '삼각형', square: '네모', semicircle: '반원', wheel: '바퀴', stroke: '그리기',
  'bead-circle': '동그란 구슬', 'bead-square': '네모 구슬', 'bead-star': '별 구슬',
  flower: '꽃', tree: '나무', seed: '씨앗', stone: '돌', pond: '연못', butterfly: '나비',
  'block-square': '네모 블록', 'block-wide': '긴 블록', 'block-triangle': '삼각 블록',
};
const colors = ['#ef6d72', '#f5c24d', '#63ad7c', '#6699da', '#a67ac5', '#f2914d'];
const patterns = ['ABAB', 'AABB', 'ABC'] as const;
type PatternRule = typeof patterns[number];
type ActiveTool = string | 'eraser' | 'water' | 'sunlight';
type MirrorAxis = 'x' | 'y' | 'xy' | null;
type DragState = { id: string; offsetX: number; offsetY: number; mirrorAxis: MirrorAxis };

function getPattern(document: CreativeSceneDocument): PatternRule {
  const value = String(document.settings.pattern ?? 'ABAB');
  return patterns.includes(value as PatternRule) ? value as PatternRule : 'ABAB';
}

function elementAsset(kind: CreativeSceneDocument['kind'], type: string): string | undefined {
  if (kind === 'magic-garden') {
    if (type === 'pond') return 'garden.object.pond';
    if (type === 'stone') return 'garden.object.stone.1';
    if (type === 'butterfly') return 'garden.object.butterfly';
    if (type === 'seed' || type === 'flower') return 'garden.plant.daisy.seed';
  }
  if (kind === 'shape-invention' && type === 'wheel') return 'shapes.wheel';
  if (kind === 'pattern-workshop' && type === 'bead-star') return 'pattern.bead.star';
  if (kind === 'block-workshop' && type === 'block-triangle') return 'blocks.triangle';
  return undefined;
}

function makeElement(document: CreativeSceneDocument, type: string, x: number, y: number, color: string, value?: string): CreativeSceneElement {
  const isBlock = type.startsWith('block');
  const isPlant = document.kind === 'magic-garden' && ['seed', 'flower', 'tree'].includes(type);
  const plantKind = type === 'tree' ? 'tree' : 'daisy';
  return {
    id: `${document.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    type, x, y, color, size: isBlock ? 11 : type === 'tree' ? 14 : 8, rotation: 0,
    value, assetId: elementAsset(document.kind, type),
    ...(isPlant ? { plantCare: { water: type === 'flower' ? 4 : 0, sunlight: type === 'flower' ? 4 : 0, stage: type === 'flower' ? 4 : 0 }, value: value ?? plantKind } : {}),
  };
}

export function CreativeSceneEditor({ initialDocument, onBack, onSaved, initialStatus }: {
  initialDocument: CreativeSceneDocument;
  onBack: () => void;
  onSaved: (artwork: CreativeArtwork<CreativeSceneDocument>) => boolean;
  initialStatus: CreativeArtwork<CreativeSceneDocument>['status'];
}) {
  const { document, canUndo, canRedo, undo, redo, update, updateGesture, beginGesture, commitGesture, cancelGesture } = useCreativeDocument(initialDocument);
  const [tool, setTool] = useState<ActiveTool>(sceneTools[document.kind][0]);
  const [color, setColor] = useState(colors[0]);
  const [selected, setSelected] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState('');
  const [careMessage, setCareMessage] = useState('');
  const [playing, setPlaying] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [savedStatus, setSavedStatus] = useState<CreativeArtwork<CreativeSceneDocument>['status']>(initialStatus);
  const drag = useRef<DragState | null>(null);
  const dragStartStatus = useRef<CreativeArtwork<CreativeSceneDocument>['status']>(initialStatus);
  const strokeId = useRef<string | null>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const audioTimer = useRef<number | null>(null);

  const updateElements = (recipe: (items: CreativeSceneElement[]) => CreativeSceneElement[]) => { setSavedStatus('draft'); update(current => ({ ...current, elements: recipe(current.elements), updatedAt: Date.now() })); };
  const updateDuringGesture = (recipe: (items: CreativeSceneElement[]) => CreativeSceneElement[]) => { setSavedStatus('draft'); updateGesture(current => ({ ...current, elements: recipe(current.elements), updatedAt: Date.now() })); };
  const pointAt = (event: PointerEvent<SVGSVGElement>) => {
    const svg = event.currentTarget;
    const matrix = svg.getScreenCTM();
    if (!matrix) return { x: 50, y: 50 };
    const point = svg.createSVGPoint(); point.x = event.clientX; point.y = event.clientY;
    const local = point.matrixTransform(matrix.inverse());
    return { x: Math.max(0, Math.min(100, local.x)), y: Math.max(0, Math.min(100, local.y)) };
  };

  const add = (x: number, y: number, type = tool, overrideColor = color, value?: string) => {
    const element = makeElement(document, type, x, y, overrideColor, value);
    updateElements(items => [...items, element]); setSelected(element.id); setTool(type);
    return element;
  };

  const plantCare = (kind: 'water' | 'sunlight', x: number, y: number) => {
    const target = document.elements.filter(item => ['seed', 'flower', 'tree'].includes(item.type))
      .map(item => ({ item, distance: Math.hypot(item.x - x, item.y - y) }))
      .filter(entry => entry.distance <= Math.max(9, entry.item.size * 0.85))
      .sort((left, right) => left.distance - right.distance)[0]?.item;
    if (!target) { setCareMessage('돌볼 식물을 가까이 눌러 주세요.'); return; }
    updateElements(items => items.map(item => {
      if (item.id !== target.id) return item;
      const care = item.plantCare ?? { water: item.type === 'flower' ? 4 : 0, sunlight: item.type === 'flower' ? 4 : 0, stage: item.type === 'flower' ? 4 : 0 };
      const nextCare = { ...care, [kind]: Math.min(4, care[kind] + 1) };
      nextCare.stage = Math.min(4, nextCare.water, nextCare.sunlight);
      return { ...item, plantCare: nextCare, assetId: `garden.plant.${item.value || 'daisy'}.stage-${nextCare.stage}` };
    }));
    setCareMessage(kind === 'water' ? '물방울을 주었어요!' : '햇빛을 비추었어요!');
  };

  const findTarget = (event: PointerEvent<SVGSVGElement>) => {
    const node = (event.target as Element).closest?.('[data-element-id]');
    const id = node?.getAttribute('data-element-id');
    const item = id ? document.elements.find(element => element.id === id) : undefined;
    return item ? { item, mirrorAxis: (node?.getAttribute('data-mirror-axis') as MirrorAxis) ?? null } : null;
  };

  const blockCandidateAt = (x: number, y: number, type: string) => {
    const candidate = makeElement(document, type, x, y, color);
    const halfWidth = blockBounds(candidate).right - candidate.x;
    candidate.x = Math.max(halfWidth, Math.min(100 - halfWidth, x));
    const ground = 84;
    let bottom = ground;
    if (y < ground - candidate.size * 1.4) {
      const support = document.elements.filter(item => item.type.startsWith('block')).map(item => ({ item, bounds: blockBounds(item) }))
        .filter(({ bounds }) => candidate.x >= bounds.left && candidate.x <= bounds.right && Math.abs(y - bounds.top) <= candidate.size * 1.5)
        .sort((a, b) => Math.abs(y - a.bounds.top) - Math.abs(y - b.bounds.top))[0];
      if (!support) return null;
      bottom = support.bounds.top;
    }
    candidate.y = bottom - candidate.size / 2;
    return hasBlockSupport(candidate, document.elements, ground) && !blockPlacementOverlaps(candidate, document.elements) ? candidate : null;
  };

  const onCanvasPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointAt(event);
    const hit = findTarget(event);
    if (tool === 'eraser') {
      if (hit) { updateElements(items => items.filter(item => item.id !== hit.item.id)); setSelected(null); }
      return;
    }
    if ((tool === 'water' || tool === 'sunlight') && document.kind === 'magic-garden') {
      plantCare(tool, point.x, point.y); return;
    }
    if (hit) {
      setSelected(hit.item.id);
      beginGesture();
      dragStartStatus.current = savedStatus;
      const localX = hit.mirrorAxis === 'x' || hit.mirrorAxis === 'xy' ? 100 - point.x : point.x;
      const localY = hit.mirrorAxis === 'y' || hit.mirrorAxis === 'xy' ? 100 - point.y : point.y;
      drag.current = { id: hit.item.id, offsetX: hit.item.x - localX, offsetY: hit.item.y - localY, mirrorAxis: hit.mirrorAxis };
      return;
    }
    if (document.kind === 'mirror-drawing' && tool === 'stroke') {
      beginGesture();
      const item = makeElement(document, 'stroke', point.x, point.y, color);
      item.points = [point]; strokeId.current = item.id; setSelected(item.id);
      updateDuringGesture(items => [...items, item]); return;
    }
    if (document.kind === 'block-workshop') {
      const candidate = blockCandidateAt(point.x, point.y, tool);
      if (!candidate) { setCareMessage('블록 밑면이 바닥이나 다른 블록에 닿게 놓아 주세요.'); return; }
      updateElements(items => [...items, candidate]); setSelected(candidate.id); setCareMessage('블록이 안정적으로 놓였어요!'); return;
    }
    add(point.x, point.y);
  };

  const onCanvasPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const point = pointAt(event);
    if (drag.current) {
      const active = drag.current;
      const canonicalX = active.mirrorAxis === 'x' || active.mirrorAxis === 'xy' ? 100 - point.x : point.x;
      const canonicalY = active.mirrorAxis === 'y' || active.mirrorAxis === 'xy' ? 100 - point.y : point.y;
      updateDuringGesture(items => items.map(item => {
        if (item.id !== active.id) return item;
        const nextX = Math.max(2, Math.min(98, canonicalX + active.offsetX));
        const nextY = Math.max(2, Math.min(98, canonicalY + active.offsetY));
        const deltaX = nextX - item.x;
        const deltaY = nextY - item.y;
        return { ...item, x: nextX, y: nextY, points: item.points?.map(sample => ({ x: sample.x + deltaX, y: sample.y + deltaY })) };
      }));
      return;
    }
    if (strokeId.current) {
      const id = strokeId.current;
      updateDuringGesture(items => items.map(item => {
        if (item.id !== id || item.type !== 'stroke') return item;
        const points = item.points ?? [];
        const previous = points.at(-1);
        if (previous && Math.hypot(previous.x - point.x, previous.y - point.y) < 0.7) return item;
        return { ...item, points: [...points, point] };
      }));
    }
  };
  const finishPointer = () => {
    const movingBlock = drag.current && document.elements.find(item => item.id === drag.current?.id && item.type.startsWith('block'));
    if (movingBlock) {
      const allSupported = document.elements.filter(item => item.type.startsWith('block')).every(item => {
        const lower = item.id === movingBlock.id ? movingBlock : item;
        const supports = document.elements.filter(candidate => candidate.id !== lower.id);
        return hasBlockSupport(lower, supports, 84) && !blockPlacementOverlaps(lower, supports);
      });
      if (!allSupported) {
        cancelGesture(); drag.current = null; strokeId.current = null;
        setSavedStatus(dragStartStatus.current);
        setCareMessage('다른 블록을 받치고 있어 이 블록은 옮길 수 없어요.');
        return;
      }
    }
    drag.current = null; strokeId.current = null; commitGesture();
  };

  const setPattern = (pattern: PatternRule) => { setSavedStatus('draft'); update(current => ({ ...current, settings: { ...current.settings, pattern }, updatedAt: Date.now() })); };
  const fillPattern = () => {
    const rule = getPattern(document);
    const start = document.elements.length;
    const additions = Array.from({ length: 8 }, (_, index) => {
      const letter = rule[index % rule.length];
      const type = letter === 'A' ? 'bead-circle' : letter === 'B' ? 'bead-square' : 'bead-star';
      const baseColor = Math.max(0, colors.indexOf(color));
      const colorIndex = (baseColor + (letter === 'A' ? 0 : letter === 'B' ? 1 : 2)) % colors.length;
      return makeElement(document, type, 12 + ((start + index) % 8) * 10.5, 48 + Math.floor((start + index) / 8) * 12, colors[colorIndex], letter);
    });
    updateElements(items => [...items, ...additions]);
  };

  const playPattern = async () => {
    if (!document.elements.length) return;
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) { setCareMessage('이 기기에서는 소리를 재생할 수 없어요.'); return; }
    const context = new AudioContextClass(); audioContext.current = context;
    try { await context.resume(); } catch {
      setCareMessage('소리를 시작하지 못했어요. 한 번 더 눌러 주세요.');
      void context.close(); audioContext.current = null; return;
    }
    setPlaying(true); setCareMessage('내 패턴 소리를 듣고 있어요.');
    const rule = getPattern(document);
    const beadElements = document.elements.filter(item => item.type.startsWith('bead-'));
    const sequence = beadElements.length ? beadElements.slice(-8).map(item => item.value ?? (item.type === 'bead-square' ? 'B' : item.type === 'bead-star' ? 'C' : 'A')) : [...rule, ...rule];
    sequence.forEach((letter, index) => {
      const note = letter === 'A' ? 392 : letter === 'B' ? 523.25 : 659.25;
      const oscillator = context.createOscillator(); const gain = context.createGain();
      const at = context.currentTime + index * 0.24;
      oscillator.type = letter === 'C' ? 'sine' : 'triangle'; oscillator.frequency.setValueAtTime(note, at);
      gain.gain.setValueAtTime(0.001, at); gain.gain.linearRampToValueAtTime(0.055, at + 0.025); gain.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
      oscillator.connect(gain); gain.connect(context.destination); oscillator.start(at); oscillator.stop(at + 0.21);
    });
    audioTimer.current = window.setTimeout(() => { setPlaying(false); void context.close(); audioContext.current = null; }, sequence.length * 240 + 250);
  };

  useEffect(() => {
    if (savedStatus === 'completed' || document === initialDocument) return;
    const timer = window.setTimeout(() => {
      const ok = onSaved({ id: document.id, status: savedStatus, document, createdAt: document.createdAt, updatedAt: document.updatedAt });
      setSaveMessage(ok ? '작품이 자동 저장되었어요.' : '저장 공간이 부족해요. 기기에 여유 공간을 만든 뒤 다시 저장해 주세요.');
    }, 500);
    return () => window.clearTimeout(timer);
  }, [document, initialDocument, savedStatus, onSaved]);
  useEffect(() => () => {
    if (audioTimer.current !== null) window.clearTimeout(audioTimer.current);
    if (audioContext.current) void audioContext.current.close();
  }, []);

  const moveSelected = (dx: number, dy: number) => updateElements(items => items.map(item => item.id === selected ? { ...item, x: Math.max(2, Math.min(98, item.x + dx)), y: Math.max(2, Math.min(98, item.y + dy)) } : item));
  const changeSelected = (change: (item: CreativeSceneElement) => CreativeSceneElement) => updateElements(items => items.map(item => item.id === selected ? change(item) : item));
  const selectedElement = document.elements.find(item => item.id === selected);
  const saveCompleted = () => {
    if (!document.elements.length) { setSaveMessage('먼저 그림을 만들어 봐요.'); return; }
    if (savedStatus === 'completed') { setPlaying(true); window.setTimeout(() => setPlaying(false), 1800); return; }
    const ok = onSaved({ id: document.id, status: 'completed', document: { ...document, updatedAt: Date.now() }, createdAt: document.createdAt, updatedAt: Date.now() });
    setSaveMessage(ok ? '작품을 저장했어요!' : '저장하지 못했어요. 저장 공간을 확인하고 다시 시도해 주세요.');
    if (ok) { setSavedStatus('completed'); setCompleted(true); setPlaying(true); window.setTimeout(() => setPlaying(false), 1800); }
  };

  return <section className="creative-studio" aria-label={document.title}>
    <header className="creative-studio__heading"><PikiCharacter expression="curious" size="small" className="creative-studio__piki" /><div><span>나만의 창작 공간</span><h2>{document.title}</h2><p>도구를 고르고 작품을 눌러 자유롭게 꾸며 보세요.</p></div></header>
    <div className="scene-tools" aria-label="그리기 도구">{sceneTools[document.kind].map(item => <button key={item} type="button" className={tool === item ? 'is-selected' : ''} aria-pressed={tool === item} onClick={() => setTool(item)}>{toolLabels[item]}</button>)}
      <button type="button" className={tool === 'eraser' ? 'is-selected' : ''} aria-pressed={tool === 'eraser'} onClick={() => setTool('eraser')}>지우개</button>
      {document.kind === 'magic-garden' && <><button type="button" className={tool === 'water' ? 'is-selected' : ''} aria-pressed={tool === 'water'} onClick={() => setTool('water')}>물 주기</button><button type="button" className={tool === 'sunlight' ? 'is-selected' : ''} aria-pressed={tool === 'sunlight'} onClick={() => setTool('sunlight')}>햇빛</button></>}
    </div>
    <div className="scene-colors" aria-label="색 고르기">{colors.map(value => <button key={value} type="button" aria-label={`${value} 색`} aria-pressed={color === value} className={color === value ? 'is-selected' : ''} style={{ backgroundColor: value }} onClick={() => setColor(value)} />)}</div>
    <div className="scene-workspace">
      {document.kind === 'mirror-drawing' && <div className="scene-symmetry"><label>대칭<select value={String(document.settings.symmetry ?? 'left-right')} onChange={event => { setSavedStatus('draft'); update(current => ({ ...current, settings: { ...current.settings, symmetry: event.target.value }, updatedAt: Date.now() })); }}><option value="left-right">좌우</option><option value="top-bottom">상하</option><option value="four-way">회전 만화경</option></select></label><button type="button" onClick={() => setTool('stroke')}>선 그리기</button></div>}
      {document.kind === 'pattern-workshop' && <div className="scene-symmetry"><label>반복 규칙<select value={getPattern(document)} onChange={event => setPattern(event.target.value as PatternRule)}>{patterns.map(pattern => <option key={pattern}>{pattern}</option>)}</select></label><button type="button" onClick={fillPattern}>패턴 채우기</button><button type="button" onClick={() => void playPattern()} disabled={playing || !document.elements.length}>{playing ? '연주 중…' : '소리로 듣기'}</button></div>}
      {document.kind === 'magic-garden' && <div className="scene-symmetry"><span>식물 {document.elements.filter(item => ['seed', 'flower', 'tree'].includes(item.type)).length}개 · 각 식물을 눌러 돌봐요</span></div>}
      {document.kind === 'block-workshop' && <div className="scene-symmetry"><span>블록 {document.elements.filter(item => item.type.startsWith('block')).length}개 · 쌓은 높이 {blockStackHeight(document.elements)}</span><span>바닥이나 블록 윗면에 닿는 위치에 놓아 주세요.</span></div>}
      <svg className={`scene-canvas ${playing ? 'is-playing' : ''} ${document.kind}`} viewBox="0 0 100 100" role="application" aria-label={`${document.title} 작업 공간`} onPointerDown={onCanvasPointerDown} onPointerMove={onCanvasPointerMove} onPointerUp={finishPointer} onPointerCancel={finishPointer}>
        <CreativeSceneArtwork document={document} selectedId={selected} />
      </svg>
    </div>
    {selectedElement && <div className="scene-object-controls" aria-label="선택한 오브젝트 조작">
      <button type="button" onClick={() => moveSelected(-3, 0)} aria-label="왼쪽 이동">←</button><button type="button" onClick={() => moveSelected(3, 0)} aria-label="오른쪽 이동">→</button><button type="button" onClick={() => moveSelected(0, -3)} aria-label="위로 이동">↑</button><button type="button" onClick={() => moveSelected(0, 3)} aria-label="아래로 이동">↓</button>
      <button type="button" onClick={() => changeSelected(item => ({ ...item, size: Math.min(26, item.size + 2) }))}>크게</button><button type="button" onClick={() => changeSelected(item => ({ ...item, size: Math.max(4, item.size - 2) }))}>작게</button><button type="button" onClick={() => changeSelected(item => ({ ...item, rotation: (item.rotation + 15) % 360 }))}>회전</button>
      <button type="button" onClick={() => updateElements(items => { const index = items.findIndex(item => item.id === selected); if (index < 1) return items; const next = [...items]; [next[index-1], next[index]] = [next[index], next[index-1]]; return next; })}>뒤로</button><button type="button" onClick={() => updateElements(items => { const index = items.findIndex(item => item.id === selected); if (index < 0 || index === items.length-1) return items; const next = [...items]; [next[index], next[index+1]] = [next[index+1], next[index]]; return next; })}>앞으로</button>
      <button type="button" onClick={() => { const item = document.elements.find(entry => entry.id === selected); if (item) { const copy = { ...item, id: `${item.id}-copy-${Date.now()}`, x: Math.min(94, item.x+5), y: Math.min(94, item.y+5), points: item.points?.map(point => ({ x: point.x+5, y: point.y+5 })) }; updateElements(items => [...items, copy]); setSelected(copy.id); } }}>복제</button><button type="button" onClick={() => { updateElements(items => items.filter(item => item.id !== selected)); setSelected(null); }}>삭제</button>
    </div>}
    <div className="creative-studio__hint" role="status">{saveMessage || careMessage || (tool === 'eraser' ? '지울 오브젝트를 눌러 주세요.' : '')}</div>
    <div className="creative-studio__actions"><button type="button" className="text-action" onClick={undo} disabled={!canUndo}>되돌리기</button><button type="button" className="text-action" onClick={redo} disabled={!canRedo}>다시 하기</button><button type="button" className="secondary-action" onClick={() => { updateElements(() => []); setSelected(null); }}>새 작품</button><button type="button" className="primary" onClick={saveCompleted}>{playing ? '완성!' : '저장하고 움직여 보기'}</button><button type="button" className="text-action" onClick={onBack}>돌아가기</button></div>
  </section>;
}
