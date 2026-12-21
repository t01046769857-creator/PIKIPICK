import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { PikiCharacter } from './PikiCharacter';
import { numberPaintPalette } from '../creative/palette';
import { gridLine, gridPointFromClientPosition, type GridPoint } from '../creative/pointer';
import { readCreativeArtworks, writeCreativeArtworks } from '../creative/serializer';
import { useCreativeDocument } from '../creative/useCreativeDocument';
import { learningRecordingService } from '../game/learning/learningApiRecorder';
import { readInstitutionPlay } from '../game/institutionPlay';
import { audioManager } from '../game/audioManager';
import { CreativeSceneArtwork } from './CreativeSceneArtwork';
import { CreativeSceneEditor } from './CreativeSceneEditor';
import type { CreativeActivityKind, CreativeArtwork, CreativeDocument, CreativeSceneDocument, NumberPaintDocument } from '../creative/types';
import numberColoringCard from '../assets/imagination/expression-cards-v1/01-number-coloring.png';
import shapeImaginationCard from '../assets/imagination/expression-cards-v1/02-shape-imagination.png';
import mirrorDrawingCard from '../assets/imagination/expression-cards-v1/03-mirror-drawing.png';
import patternWorkshopCard from '../assets/imagination/expression-cards-v1/04-pattern-workshop.png';
import magicGardenCard from '../assets/imagination/expression-cards-v1/05-magic-garden.png';
import blockWorkshopCard from '../assets/imagination/expression-cards-v1/06-block-workshop.png';
import './ImaginationExpressionPlay.css';

type Screen = 'MENU' | 'NUMBER_PAINT' | 'SCENE' | 'GALLERY';

interface StudioActivity {
  id: CreativeActivityKind;
  title: string;
  description: string;
  image: string;
  ready: boolean;
}

const activities: readonly StudioActivity[] = [
  { id: 'number-paint', title: '알록달록 숫자 그림', description: '숫자와 색으로 그림을 완성해요', image: numberColoringCard, ready: true },
  { id: 'shape-invention', title: '모양으로 상상하기', description: '모양을 움직여 발명품을 만들어요', image: shapeImaginationCard, ready: true },
  { id: 'mirror-drawing', title: '거울 속 마법 그림', description: '대칭 그림을 자유롭게 그려요', image: mirrorDrawingCard, ready: true },
  { id: 'pattern-workshop', title: '반짝반짝 패턴 공방', description: '나만의 반복 무늬와 소리를 만들어요', image: patternWorkshopCard, ready: true },
  { id: 'magic-garden', title: '나만의 마법 정원', description: '꽃과 나무를 심고 돌봐요', image: magicGardenCard, ready: true },
  { id: 'block-workshop', title: '똑딱똑딱 블록 공방', description: '블록으로 재미있는 것을 만들어요', image: blockWorkshopCard, ready: true },
];

const columns = 8;
const rows = 7;
const pictureTemplates = {
  '무지개 연': ['..1111..', '.122221.', '12333321', '.2344432', '..3443..', '..4444..', '...55...'],
  '꽃 정원': ['...11...', '..1221..', '.123321.', '...44...', '..4444..', '...5.5..', '..55555.'],
  '작은 자동차': ['........', '..1111..', '.122221.', '33333333', '.444444.', '.4....4.', '........'],
  '공룡 친구': ['...11...', '..1221..', '.123321.', '12333321', '..4444..', '.4.5.5..', '........'],
  '바닷속': ['...1....', '..121...', '.12321..', '1233321.', '..4444..', '.5.5.5..', '........'],
  '우주 로켓': ['...1....', '..121...', '.12321..', '.12321..', '.44444..', '..4.4...', '..5.5...'],
} as const;
type NumberMode = 'number' | 'addition' | 'free';
const equationChoices: Record<number, string[]> = { 5: ['1+4', '2+3', '3+2', '4+1'], 6: ['1+5', '2+4', '3+3', '4+2'], 7: ['2+5', '3+4', '4+3', '5+2'], 8: ['3+5', '4+4', '5+3', '6+2'], 9: ['4+5', '5+4', '6+3', '7+2'] };

function newNumberPaintDocument(title = '무지개 연'): NumberPaintDocument {
  const now = Date.now();
  const rowsData = pictureTemplates[title as keyof typeof pictureTemplates] ?? pictureTemplates['무지개 연'];
  return {
    schemaVersion: 1, id: `number-paint-${now}`, kind: 'number-paint', title, templateId: `number-paint-${Math.max(0, Object.keys(pictureTemplates).indexOf(title))}`, mode: 'number', columns, rows,
    cells: rowsData.flatMap((line, row) => Array.from({ length: columns }, (_, column) => ({ id: `${column}-${row}`, column, row, targetNumber: Number(line[column]) || ((row + column) % 5 + 1), color: null }))),
    createdAt: now, updatedAt: now,
  };
}

function artworkFrom(document: NumberPaintDocument, status: CreativeArtwork<NumberPaintDocument>['status']): CreativeArtwork<NumberPaintDocument> {
  return { id: document.id, status, document, createdAt: document.createdAt, updatedAt: document.updatedAt };
}

function updateArtworkCollection(current: readonly CreativeArtwork[], artwork: CreativeArtwork) {
  return [artwork, ...current.filter(item => item.id !== artwork.id)].slice(0, 24);
}

function NumberPaintCanvas({ document, color, interactive, animated, mode = 'number', onPaint, onGestureStart, onGestureEnd }: {
  document: NumberPaintDocument;
  color: string;
  interactive: boolean;
  animated: boolean;
  mode?: NumberMode;
  onPaint?: (points: GridPoint[]) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
}) {
  const lastPoint = useRef<GridPoint | null>(null);
  const painting = useRef(false);
  const paintFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (!interactive || !onPaint) return;
    const grid = event.currentTarget;
    const rect = grid.getBoundingClientRect();
    const innerRect = new DOMRect(rect.left + grid.clientLeft, rect.top + grid.clientTop, grid.clientWidth, grid.clientHeight);
    const point = gridPointFromClientPosition(event.clientX, event.clientY, innerRect, document.columns, document.rows);
    if (!point) return;
    onPaint(lastPoint.current ? gridLine(lastPoint.current, point) : [point]);
    lastPoint.current = point;
  };

  return <div className={`number-paint ${animated ? 'is-animated' : ''}`}>
    <div
      className={`number-paint__grid ${interactive ? 'is-interactive' : ''}`}
      style={{ gridTemplateColumns: `repeat(${document.columns}, minmax(0, 1fr))` }}
      role="grid"
      aria-label={`${document.title} 숫자 색칠 그림`}
      onPointerDown={event => { if (interactive) { event.currentTarget.setPointerCapture(event.pointerId); painting.current = true; lastPoint.current = null; onGestureStart?.(); paintFromPointer(event); } }}
      onPointerMove={event => { if (painting.current) paintFromPointer(event); }}
      onPointerUp={() => { painting.current = false; lastPoint.current = null; onGestureEnd?.(); }}
      onPointerCancel={() => { painting.current = false; lastPoint.current = null; onGestureEnd?.(); }}
    >
      {document.cells.map(cell => {
        const className = `number-paint__cell ${cell.color ? 'is-painted' : ''}`;
        const style = { backgroundColor: cell.color ?? '#fffdf7' };
        const label = `${cell.targetNumber}번 칸${cell.color ? ', 색칠됨' : ''}`;
        const content = !cell.color && <span>{mode === 'free' ? '' : mode === 'number' ? cell.targetNumber : equationChoices[cell.targetNumber + 4][(cell.row * document.columns + cell.column) % 4]}</span>;
        if (!interactive) return <span key={cell.id} className={className} style={style} role="gridcell" aria-label={label}>{content}</span>;
        return <button
          key={cell.id} type="button" className={className} style={style}
          onKeyDown={event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            onGestureStart?.(); onPaint?.([{ column: cell.column, row: cell.row }]); onGestureEnd?.();
          }}
          aria-label={label}
        >{content}</button>;
      })}
    </div>
    <div className="number-paint__scene" aria-hidden="true"><i className="number-paint__tail" /><i className="number-paint__cloud number-paint__cloud--left" /><i className="number-paint__cloud number-paint__cloud--right" /></div>
    {interactive && <span className="number-paint__brush" style={{ backgroundColor: color }} aria-hidden="true" />}
  </div>;
}

/** Reuse the editor's pointer/keyboard surface without creating or saving artwork. */
export function ExpressionPractice({ onComplete, onSkip, disabled }: {
  onComplete: () => void; onSkip: () => void; disabled: boolean;
}) {
  const [color, setColor] = useState(numberPaintPalette[0].color);
  const [sample, setSample] = useState(() => {
    const sheet = newNumberPaintDocument();
    return { ...sheet, columns: 3, rows: 2, cells: sheet.cells.filter(cell => cell.column < 3 && cell.row < 2) };
  });
  const painted = sample.cells.some(cell => cell.color);
  return <div className="daily-guidance__trial">
    <PikiCharacter expression={painted ? 'successHappy' : 'basicGreeting'} size="small" />
    <h2>색을 골라 칠해 봐요</h2>
    <div className="creative-practice-colors">{numberPaintPalette.slice(0, 4).map((paint, index) =>
      <button type="button" key={paint.color} aria-label={`${index + 1}번 색`} aria-pressed={color === paint.color}
        disabled={disabled} style={{ backgroundColor: paint.color }} onClick={() => setColor(paint.color)} />)}</div>
    <NumberPaintCanvas document={sample} color={color} mode="free" interactive={!disabled} animated={false}
      onPaint={points => setSample(previous => ({ ...previous, cells: previous.cells.map(cell =>
        points.some(p => p.column === cell.column && p.row === cell.row) ? { ...cell, color } : cell) }))} />
    <div className="daily-guidance__actions">
      <button type="button" disabled={disabled} onClick={onSkip}>나중에</button>
      <button type="button" className="primary" disabled={disabled || !painted} onClick={onComplete}>놀이 시작</button>
    </div>
  </div>;
}

function NumberPaintEditor({ onBack, initialDocument, onSaved, initialStatus }: {
  onBack: () => void;
  initialDocument: NumberPaintDocument;
  onSaved: (artwork: CreativeArtwork<NumberPaintDocument>) => boolean;
  initialStatus: CreativeArtwork<NumberPaintDocument>['status'];
}) {
  const { document, canRedo, canUndo, redo, replace, undo, update, updateGesture, beginGesture, commitGesture } = useCreativeDocument(initialDocument);
  const [selectedColor, setSelectedColor] = useState(numberPaintPalette[0]);
  const [mode, setMode] = useState<NumberMode>(initialDocument.mode ?? 'number');
  const [completed, setCompleted] = useState(false);
  const [savedStatus, setSavedStatus] = useState<CreativeArtwork<NumberPaintDocument>['status']>(initialStatus);
  const [eraser, setEraser] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const paintCells = (points: GridPoint[]) => {
    setSavedStatus('draft');
    const cellsByPosition = new Set(points.map(point => `${point.column}-${point.row}`));
    updateGesture(current => {
      const cells = current.cells.map(cell => {
        if (!cellsByPosition.has(`${cell.column}-${cell.row}`)) return cell;
        const nextColor = eraser ? null : mode === 'free' || numberPaintPalette.indexOf(selectedColor) === cell.targetNumber - 1 ? selectedColor.color : null;
        return cell.color === nextColor ? cell : { ...cell, color: nextColor };
      });
      return cells.every((cell, index) => cell === current.cells[index]) ? current : { ...current, cells, updatedAt: Date.now() };
    });
  };
  const saveArtwork = (status: CreativeArtwork<NumberPaintDocument>['status']) => {
    if (status === 'completed' && !document.cells.some(cell => cell.color)) { setSaveMessage('먼저 색을 칠해 봐요.'); return; }
    if (status === 'completed' && savedStatus === 'completed') { setCompleted(true); return; }
    const ok = onSaved(artworkFrom(document, status));
    setSaveMessage(ok ? '작품을 저장했어요!' : '저장하지 못했어요. 기기의 저장 공간을 확인해 주세요.');
    if (ok) setSavedStatus(status);
    if (status === 'completed' && ok) setCompleted(true);
  };
  const paintedCount = document.cells.filter(cell => cell.color).length;
  const isFinished = paintedCount === document.cells.length;
  useEffect(() => {
    if (savedStatus === 'completed' || document === initialDocument) return;
    const timer = window.setTimeout(() => setSaveMessage(onSaved(artworkFrom(document, savedStatus)) ? '작품이 자동 저장되었어요.' : '자동 저장에 실패했어요. 저장 공간을 확인해 주세요.'), 500);
    return () => window.clearTimeout(timer);
  }, [document, initialDocument, savedStatus, onSaved]);

  return <section className="creative-studio" aria-labelledby="number-paint-title">
    <header className="creative-studio__heading"><PikiCharacter expression="curious" size="small" className="creative-studio__piki" /><div><span>첫 번째 창작 놀이</span><h2 id="number-paint-title">알록달록 숫자 그림</h2><p>색을 고르고 숫자 칸을 톡톡 눌러, 나만의 그림을 꾸며 보세요.</p></div><div className="number-paint__preview"><span>작품 미리보기</span><NumberPaintCanvas document={document} color={selectedColor.color} interactive={false} animated={false} mode={mode} /></div></header>
    <div className="creative-studio__workspace">
      <aside className="creative-studio__palette" aria-label="색 고르기"><strong>색 고르기</strong><label className="creative-mode"><span>놀이</span><select value={mode} onChange={event => { const nextMode = event.target.value as NumberMode; setMode(nextMode); setSavedStatus('draft'); update(current => ({ ...current, mode: nextMode, updatedAt: Date.now() })); }}><option value="number">숫자로 찾기</option><option value="addition">덧셈으로 찾기</option><option value="free">자유 창작</option></select></label><label className="creative-template"><span>그림 도안</span><select value={document.title} onChange={event => { setMode('number'); setEraser(false); setSavedStatus('draft'); replace(newNumberPaintDocument(event.target.value)); }}>{Object.keys(pictureTemplates).map(title => <option key={title}>{title}</option>)}</select></label><div>{numberPaintPalette.map((item, index) => <button
        key={item.id} type="button" className={`creative-color ${selectedColor.id === item.id ? 'is-selected' : ''}`}
        style={{ '--creative-color': item.color } as CSSProperties} onClick={() => setSelectedColor(item)} aria-pressed={selectedColor.id === item.id} aria-label={item.label}
        ><span>{mode === 'addition' ? index + 5 : index + 1}</span></button>)}</div><button type="button" className={eraser ? 'is-selected' : ''} aria-pressed={eraser} onClick={() => setEraser(value => !value)}>지우개</button><p>색칠한 칸 {paintedCount}개</p></aside>
      <NumberPaintCanvas document={document} color={selectedColor.color} interactive={!completed} animated={completed} mode={mode} onPaint={paintCells} onGestureStart={beginGesture} onGestureEnd={commitGesture} />
    </div>
    <div className="creative-studio__hint" role="status">{saveMessage || (completed ? '무지개 연이 둥실둥실 움직여요!' : isFinished ? '모든 칸을 색칠했어요. 움직여 볼까요?' : '마우스 또는 손가락으로 톡톡 누르거나 쓱 움직여 색칠할 수 있어요.')}</div>
    <div className="creative-studio__actions">{!completed ? <><button type="button" className="text-action" onClick={undo} disabled={!canUndo}>되돌리기</button><button type="button" className="text-action" onClick={redo} disabled={!canRedo}>다시 하기</button><button type="button" className="secondary-action" onClick={() => replace(newNumberPaintDocument())}>새 그림</button><button type="button" className="primary" onClick={() => saveArtwork('completed')}>움직여 보기</button></> : <><button type="button" className="secondary-action" onClick={() => { setCompleted(false); saveArtwork('draft'); }}>계속 꾸미기</button><button type="button" className="primary" onClick={onBack}>놀이 고르기</button></>}</div>
  </section>;
}

function newSceneDocument(kind: CreativeSceneDocument['kind']): CreativeSceneDocument {
  const now = Date.now();
  const title = activities.find(activity => activity.id === kind)?.title ?? '나의 작품';
  return { schemaVersion: 2, id: `${kind}-${now}`, kind, title, elements: [], settings: { symmetry: 'left-right', pattern: 'ABAB', water: 0, sunlight: 0, growth: 0 }, createdAt: now, updatedAt: now };
}

function SceneEditor({ initialDocument, initialStatus, onBack, onSaved }: {
  initialDocument: CreativeSceneDocument;
  initialStatus: CreativeArtwork<CreativeSceneDocument>['status'];
  onBack: () => void;
  onSaved: (artwork: CreativeArtwork<CreativeSceneDocument>) => boolean;
}) {
  return <CreativeSceneEditor initialDocument={initialDocument} initialStatus={initialStatus} onBack={onBack} onSaved={onSaved} />;
}
function CreativeGallery({ artworks, onBack, onOpen }: {
  artworks: readonly CreativeArtwork[];
  onBack: () => void;
  onOpen: (artwork: CreativeArtwork) => void;
}) {
  return <section className="creative-studio" aria-labelledby="creative-gallery-title">
    <header className="creative-studio__heading"><PikiCharacter expression="successHappy" size="small" className="creative-studio__piki" /><div><span>나의 작품 전시관</span><h2 id="creative-gallery-title">내가 만든 그림</h2><p>완성한 작품을 다시 보고 이어서 꾸밀 수 있어요.</p></div></header>
    {artworks.length === 0 ? <div className="creative-gallery__empty"><span>▧</span><p>아직 전시할 작품이 없어요.<br />첫 번째 작품을 만들어 볼까요?</p></div> : <div className="creative-gallery" role="list">{artworks.map(artwork => <button type="button" key={artwork.id} className="creative-gallery__item" onClick={() => onOpen(artwork)}>{artwork.document.kind === 'number-paint' ? <NumberPaintCanvas document={artwork.document} color="#000" interactive={false} animated={artwork.status === 'completed'} mode={artwork.document.mode ?? 'number'} /> : <svg className="scene-gallery-preview" viewBox="0 0 100 100"><CreativeSceneArtwork document={artwork.document} /></svg>}<strong>{artwork.document.title}</strong><span>{artwork.status === 'completed' ? '완성 작품' : '이어 만들기'}</span></button>)}</div>}
    <div className="creative-studio__actions"><button type="button" className="primary" onClick={onBack}>놀이 고르기</button></div>
  </section>;
}

export function ImaginationExpressionPlay({ onBack, onMenuStateChange, registerBack, onEnterStep, onPlanReturn }: { onBack: () => void; onMenuStateChange?: (isMenu: boolean) => void; registerBack?: (handler: (() => boolean) | null) => void; onEnterStep?: () => void; onPlanReturn?: () => void }) {
  const [handoff, setHandoff] = useState<'editing' | 'ready' | 'saving' | 'retry' | 'finished'>('editing');
  const advance = async () => {
    if (handoff !== 'ready' && handoff !== 'retry') return;
    setHandoff('saving');
    try {
      if (!await learningRecordingService.flush(true)) throw new Error('SAVE_PENDING');
      const result = await learningRecordingService.handoffCompletedPlan('EXPRESSION');
      if (result.nextItem) onPlanReturn?.();
      else setHandoff('finished');
    } catch { setHandoff('retry'); }
  };
  const [screen, setScreen] = useState<Screen>('MENU');
  const [openedFromGallery, setOpenedFromGallery] = useState(false);
  const [artworks, setArtworks] = useState<CreativeArtwork[]>(() => readCreativeArtworks());
  const artworksRef = useRef<CreativeArtwork[]>(artworks);
  const [editingDocument, setEditingDocument] = useState<NumberPaintDocument>(() => newNumberPaintDocument());
  const [editingScene, setEditingScene] = useState<CreativeSceneDocument>(() => newSceneDocument('shape-invention'));
  const [editingStatus, setEditingStatus] = useState<CreativeArtwork['status']>('draft');
  const persistArtwork = useCallback((artwork: CreativeArtwork): boolean => {
    const next = updateArtworkCollection(artworksRef.current, artwork);
    if (!writeCreativeArtworks(next)) return false;
    artworksRef.current = next;
    void audioManager.play(artwork.status === 'completed' ? 'playComplete' : 'sparkle');
    setArtworks(next);
    const contentCount = artwork.document.kind === 'number-paint'
      ? artwork.document.cells.filter(cell => cell.color !== null).length
      : artwork.document.elements.length;
    learningRecordingService.recordCreativeEvent('creative_work_saved', artwork.document.kind, {
      id: artwork.id, revision: artwork.document.updatedAt, status: artwork.status, contentCount,
    });
    if (artwork.status === 'completed') learningRecordingService.recordCreativeEvent('creative_work_completed', artwork.document.kind, {
      id: artwork.id, revision: artwork.document.updatedAt, status: artwork.status, contentCount,
    });
    if (artwork.status === 'completed' && readInstitutionPlay()?.planItemId) setHandoff('ready');
    return true;
  }, []);

  const returnToMenu = useCallback(() => {
    learningRecordingService.close('EXPRESSION');
    setScreen('MENU');
  }, []);

  useEffect(() => () => learningRecordingService.close('EXPRESSION'), []);

  useLayoutEffect(() => {
    onMenuStateChange?.(screen === 'MENU');
  }, [screen, onMenuStateChange]);

  useLayoutEffect(() => {
    registerBack?.(() => {
      if (handoff !== 'editing') return true;
      if (screen === 'MENU') return false;
      learningRecordingService.close('EXPRESSION');
      if (openedFromGallery && screen !== 'GALLERY') { setOpenedFromGallery(false); setScreen('GALLERY'); }
      else { setOpenedFromGallery(false); setScreen('MENU'); }
      return true;
    });
    return () => registerBack?.(null);
  }, [screen, openedFromGallery, registerBack, handoff]);

  if (handoff !== 'editing') return <section className="creative-studio" aria-live="polite">
    <PikiCharacter expression="successHappy" size="small" />
    <h2>{handoff === 'finished' ? '오늘의 놀이를 모두 마쳤어요!' : '내 작품을 완성했어요!'}</h2>
    {artworks[0]?.document.kind === 'number-paint'
      ? <NumberPaintCanvas document={artworks[0].document} color="#000" interactive={false} animated mode={artworks[0].document.mode} />
      : artworks[0] && <svg className="scene-gallery-preview" viewBox="0 0 100 100"><CreativeSceneArtwork document={artworks[0].document} /></svg>}
    <div className="creative-studio__actions">
      <button type="button" className="primary" disabled={handoff === 'saving'} onClick={handoff === 'finished' ? onPlanReturn : advance}>
        {handoff === 'saving' ? '저장 중…' : handoff === 'retry' ? '다시 저장' : handoff === 'finished' ? '놀이 마치기' : '다음 놀이'}
      </button>
    </div>
  </section>;
  const leaveStep = onEnterStep ? onBack : returnToMenu;
  if (screen === 'NUMBER_PAINT') return <NumberPaintEditor key={editingDocument.id} initialDocument={editingDocument} initialStatus={editingStatus} onSaved={persistArtwork} onBack={leaveStep} />;
  if (screen === 'SCENE') return <SceneEditor key={editingScene.id} initialDocument={editingScene} initialStatus={editingStatus} onSaved={persistArtwork} onBack={leaveStep} />;
  if (screen === 'GALLERY') return <CreativeGallery artworks={artworks} onBack={leaveStep} onOpen={artwork => { onEnterStep?.(); setOpenedFromGallery(true); learningRecordingService.recordCreativeEvent('creative_activity_started', artwork.document.kind); setEditingStatus(artwork.status); if (artwork.document.kind === 'number-paint') { setEditingDocument(artwork.document); setScreen('NUMBER_PAINT'); } else { setEditingScene(artwork.document); setScreen('SCENE'); } }} />;
  return <section className="creative-studio creative-studio--menu" aria-label="상상 표현 놀이 선택">
    <header className="creative-studio__hero"><PikiCharacter expression="basicGreeting" size="small" className="creative-studio__hero-piki" /><div><span>오늘은 어떤 작품을 만들까요?</span><p>마음에 드는 그림을 골라 시작해요.</p></div></header>
    <div className="creative-studio__activity-grid" role="list" aria-label="상상 표현 놀이 고르기">{activities.map(activity => <button key={activity.id} type="button" role="listitem" className="creative-activity-card is-ready" data-activity={activity.id} aria-label={`${activity.title}. ${activity.description}`} onClick={() => { onEnterStep?.(); learningRecordingService.recordCreativeEvent('creative_activity_started', activity.id); setEditingStatus('draft'); if (activity.id === 'number-paint') { setEditingDocument(newNumberPaintDocument()); setScreen('NUMBER_PAINT'); } else { setEditingScene(newSceneDocument(activity.id)); setScreen('SCENE'); } }}><img src={activity.image} alt="" aria-hidden="true" /></button>)}</div>
    <div className="creative-studio__actions"><button type="button" className="primary" onClick={() => { onEnterStep?.(); setScreen('GALLERY'); }}>내 작품 보기</button></div>
  </section>;
}
