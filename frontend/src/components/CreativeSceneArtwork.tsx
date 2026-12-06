import type { ReactNode } from 'react';
import { creativeAssetUrl } from '../creative/assetManifest';
import type { CreativeSceneDocument, CreativeSceneElement } from '../creative/types';

const gardenStageAsset = (item: CreativeSceneElement) => {
  if (!item.type.startsWith('seed') && item.type !== 'flower' && item.type !== 'tree') return item.assetId;
  const kind = (item.value || 'daisy').toLowerCase();
  const stage = Math.max(0, Math.min(4, Math.round(item.plantCare?.stage ?? (item.type === 'flower' ? 4 : 0))));
  return stage === 0 ? `garden.plant.${kind}.seed` : `garden.plant.${kind}.stage-${stage}`;
};

function starPoints(x: number, y: number, radius: number) {
  return Array.from({ length: 10 }, (_, index) => {
    const angle = -Math.PI / 2 + index * Math.PI / 5;
    const r = index % 2 ? radius * 0.45 : radius;
    return `${x + Math.cos(angle) * r},${y + Math.sin(angle) * r}`;
  }).join(' ');
}

function shapeFor(item: CreativeSceneElement, selected: boolean): ReactNode {
  const x = item.x;
  const y = item.y;
  const r = item.size / 2;
  const stroke = selected ? '#594131' : '#ffffff';
  const common = { fill: item.color, stroke, strokeWidth: 0.9, strokeLinejoin: 'round' as const };
  const key = item.id;

  if (item.type === 'stroke') {
    return item.points?.length ? <polyline key={key} points={item.points.map(point => `${point.x},${point.y}`).join(' ')} fill="none" stroke={item.color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /> : null;
  }
  if (item.type === 'circle' || item.type === 'bead-circle') return <circle key={key} cx={x} cy={y} r={r} {...common} />;
  if (item.type === 'wheel') return <g key={key}><circle cx={x} cy={y} r={r} fill="#795d4a" stroke={stroke} strokeWidth=".8" /><circle cx={x} cy={y} r={r * .68} fill={item.color} stroke="#fff4da" strokeWidth=".7" />{[0, 45, 90, 135].map(angle => <line key={angle} x1={x - r * .6} y1={y} x2={x + r * .6} y2={y} stroke="#fff4da" strokeWidth=".65" transform={`rotate(${angle} ${x} ${y})`} />)}<circle cx={x} cy={y} r={r * .2} fill="#795d4a" /></g>;
  if (item.type === 'semicircle') return <path key={key} d={`M${x-r},${y} A${r},${r} 0 0 1 ${x+r},${y} Z`} {...common} />;
  if (item.type === 'triangle' || item.type === 'block-triangle') return <polygon key={key} points={`${x},${y-r} ${x+r},${y+r} ${x-r},${y+r}`} {...common} />;
  if (item.type === 'bead-star') return <polygon key={key} points={starPoints(x, y, r)} {...common} />;
  if (item.type === 'square' || item.type === 'bead-square' || item.type === 'block-square' || item.type === 'block-wide' || item.type === 'block-tall') {
    const width = r * (item.type === 'block-wide' ? 3.6 : 2);
    const height = r * (item.type === 'block-tall' ? 3.6 : 2);
    return <rect key={key} x={x-width/2} y={y-height/2} width={width} height={height} rx={item.type.startsWith('block') ? 1 : 1.5} {...common} />;
  }

  if (item.type === 'pond') return <g key={key}><ellipse cx={x} cy={y} rx={r*1.65} ry={r*1.05} fill="#7bc9df" stroke="#fff" strokeWidth="1" /><path d={`M${x-r},${y} q${r*.45},-${r*.45} ${r},0 q${r*.45},${r*.4} ${r},0`} fill="none" stroke="#d8f7ef" strokeWidth=".8" /></g>;
  if (item.type === 'stone') return <path key={key} d={`M${x-r},${y+r*.25} Q${x-r*.75},${y-r} ${x},${y-r*.7} Q${x+r},${y-r*.8} ${x+r},${y+r*.25} Q${x+r*.5},${y+r} ${x-r},${y+r*.25}`} {...common} />;
  if (item.type === 'butterfly') return <g key={key} stroke={stroke} strokeWidth=".5"><ellipse cx={x-r*.55} cy={y-r*.25} rx={r*.55} ry={r*.65} fill={item.color} /><ellipse cx={x+r*.55} cy={y-r*.25} rx={r*.55} ry={r*.65} fill={item.color} /><ellipse cx={x-r*.45} cy={y+r*.4} rx={r*.4} ry={r*.45} fill="#f5c24d" /><ellipse cx={x+r*.45} cy={y+r*.4} rx={r*.4} ry={r*.45} fill="#f5c24d" /><path d={`M${x},${y-r*.6} V${y+r*.65}`} stroke="#76523b" strokeWidth="1.1" /></g>;
  if (item.type === 'tree') { const stage = item.plantCare?.stage ?? 0; const canopy = r * (0.38 + stage * 0.13); return <g key={key}><rect x={x-r*.16} y={y-r*.05} width={r*.32} height={r*1.15} rx="1" fill="#8d6040" /><circle cx={x} cy={y-r*.22} r={canopy} fill={item.color} stroke={stroke} strokeWidth=".8" /><circle cx={x-canopy*.55} cy={y-r*.22} r={canopy*.55} fill={item.color} stroke={stroke} strokeWidth=".6" /></g>; }
  if (item.type === 'flower' || item.type === 'seed') {
    const stage = Math.max(0, Math.min(4, Math.round(item.plantCare?.stage ?? (item.type === 'flower' ? 4 : 0))));
    if (stage === 0) return <g key={key}><ellipse cx={x} cy={y+r*.55} rx={r*.45} ry={r*.2} fill="#8c6444" /><ellipse cx={x} cy={y+r*.25} rx={r*.26} ry={r*.18} fill="#6c9b4e" stroke={stroke} strokeWidth=".5" /></g>;
    const stemTop = y + r*.25 - (stage-1)*r*.28;
    return <g key={key}><path d={`M${x},${y+r*.55} Q${x-r*.1},${y} ${x},${stemTop}`} fill="none" stroke="#4d9a55" strokeWidth="1.1" /><ellipse cx={x-r*.35} cy={y+r*.2} rx={r*.38} ry={r*.16} fill="#68ad70" transform={`rotate(-28 ${x-r*.35} ${y+r*.2})`} />{stage >= 2 && <ellipse cx={x+r*.35} cy={y-r*.03} rx={r*.38} ry={r*.16} fill="#68ad70" transform={`rotate(28 ${x+r*.35} ${y-r*.03})`} />}{stage >= 3 && Array.from({ length: 5 }, (_, index) => <ellipse key={index} cx={x+Math.cos(index*Math.PI*2/5)*r*.38} cy={stemTop+Math.sin(index*Math.PI*2/5)*r*.38} rx={r*.29} ry={r*.22} fill={item.color} />)}{stage >= 3 && <circle cx={x} cy={stemTop} r={r*.19} fill="#f5c24d" />}</g>;
  }
  if (item.type.startsWith('block')) return <rect key={key} x={x-r} y={y-r} width={item.size} height={item.size} rx="1" {...common} />;
  return <circle key={key} cx={x} cy={y} r={r} {...common} />;
}

type MirrorAxis = 'x' | 'y' | 'xy' | null;

function elementNode(item: CreativeSceneElement, mirrorAxis: MirrorAxis, selectedId: string | null): ReactNode {
  const mirrored = mirrorAxis !== null;
  const x = mirrorAxis === 'x' || mirrorAxis === 'xy' ? 100 - item.x : item.x;
  const y = mirrorAxis === 'y' || mirrorAxis === 'xy' ? 100 - item.y : item.y;
  const angle = mirrorAxis === 'x' || mirrorAxis === 'xy' ? -item.rotation : item.rotation;
  const shownItem = { ...item, x, y, points: item.points?.map(point => ({
    x: mirrorAxis === 'x' || mirrorAxis === 'xy' ? 100 - point.x : point.x,
    y: mirrorAxis === 'y' || mirrorAxis === 'xy' ? 100 - point.y : point.y,
  })) };
  const assetId = item.type === 'seed' || item.type === 'flower' ? gardenStageAsset(item) : item.assetId;
  const image = assetId ? creativeAssetUrl(assetId) : undefined;
  return <g key={`${item.id}-${mirrorAxis ?? 'base'}`} data-element-id={item.id} data-mirrored={mirrored ? 'true' : undefined} data-mirror-axis={mirrorAxis ?? undefined}
    transform={`rotate(${angle} ${x} ${y})`}>
    {image ? <image href={image} x={x-item.size/2} y={y-item.size/2} width={item.size} height={item.size} preserveAspectRatio="xMidYMid meet" /> : shapeFor(shownItem, item.id === selectedId)}
    {item.id === selectedId && <circle cx={x} cy={y} r={Math.max(item.size*.68, 5)} fill="none" stroke="#604732" strokeDasharray="1.6 1.2" strokeWidth=".7" pointerEvents="none" />}
  </g>;
}

export function CreativeSceneArtwork({ document, selectedId = null }: {
  document: CreativeSceneDocument;
  selectedId?: string | null;
}) {
  const symmetry = String(document.settings.symmetry ?? 'left-right');
  const background = document.kind === 'magic-garden' ? '#e9f7d9' : document.kind === 'mirror-drawing' ? '#fffdf8' : '#fffaf1';
  const gardenBackground = document.kind === 'magic-garden' ? creativeAssetUrl('garden.background.spring') : undefined;
  const renderItems = (axis: MirrorAxis = null) => document.elements.map(item => elementNode(item, axis, selectedId));
  return <>
    <rect width="100" height="100" fill={background} />
    {gardenBackground && <image href={gardenBackground} x="0" y="0" width="100" height="100" preserveAspectRatio="xMidYMid slice" />}
    {document.kind === 'block-workshop' && <path d="M0 84H100" stroke="#9b7655" strokeWidth="2" />}
    {document.kind === 'mirror-drawing' && <path d={symmetry === 'top-bottom' ? 'M0 50H100' : 'M50 0V100'} stroke="#c8b8aa" strokeDasharray="2 2" />}
    {renderItems()}
    {document.kind === 'mirror-drawing' && renderItems(symmetry === 'top-bottom' ? 'y' : 'x')}
    {document.kind === 'mirror-drawing' && symmetry === 'four-way' && <>{renderItems('y')}{renderItems('xy')}</>}
    {document.kind === 'magic-garden' && <text x="78" y="16" fontSize="10">☀</text>}
  </>;
}
