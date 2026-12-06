import { SPROUT_IMAGE_HEIGHT, SPROUT_IMAGE_WIDTH, SPROUT_SCENE_PATH } from './secretLandSproutScene';
import {
  BRIDGE_IMAGE_HEIGHT, BRIDGE_IMAGE_WIDTH, CLOUD_GARDEN_PATH, INTEGRATED_THEME_HEIGHT,
  INTEGRATED_THEME_WIDTH, MAGIC_SPRING_PATH, RAINBOW_BRIDGE_PATH, STARLIGHT_PALACE_PATH,
} from './secretLandIntegratedThemes';

// Unreviewed joining scenery: exposed only in the isolated development preview.
// Paths are image pixels, scaled uniformly to a shared 1200px world height.
type Point = readonly [number, number];
type Panel = { key: string; src: string; imageWidth: number; imageHeight: number; points: readonly Point[]; xOverride?: number };
const assets = '/src/assets/secret-land/';
const candidates = '/artifacts/secret-land/feature-085-boundary-work/';
const LEFT_APPROACH_WORLD_WIDTH = 1800;
const LEFT_APPROACH_ASSET_WIDTH = 1536;
const LEFT_APPROACH_ASSET_HEIGHT = 1024;
// Keep the generated seam-fix at its native 1670px width; stretching it to
// the old 1672px placeholder would introduce a small but unnecessary aspect
// ratio change at both A junctions.
const A_CONNECTOR_ASSET_WIDTH = 1670;
const A_CONNECTOR_ASSET_HEIGHT = 941;
const panels: readonly Panel[] = [
  // Development-only negative-X entrance.  The approved sprout image remains
  // anchored at x=0; this panel is the only new artwork added for the request.
  { key:'unified-sprout-left-approach', src:`${assets}phaser-world-v1/continuity-v3/sprout-left-approach-seamfix-v2.png`, imageWidth:LEFT_APPROACH_ASSET_WIDTH, imageHeight:LEFT_APPROACH_ASSET_HEIGHT, xOverride:-LEFT_APPROACH_WORLD_WIDTH, points:[[0,760],[240,792],[480,825],[720,850],[960,868],[1200,878],[1536,930*1024/1086]] },
  { key:'unified-sprout', src:`${assets}phaser-world-v1/sprout-integrated-user-v1.png`, imageWidth:SPROUT_IMAGE_WIDTH, imageHeight:SPROUT_IMAGE_HEIGHT, points:[[0,930],...SPROUT_SCENE_PATH,[SPROUT_IMAGE_WIDTH,912]] },
  // A-only replacement: a complete forest trail between the approved scenes.
  // The source themes remain untouched; this panel owns the new scenery and
  // its gentle road rise from sprout's right exit to spring's left entry.
  { key:'unified-transition-1', src:`${assets}phaser-world-v1/continuity-v3/sprout-spring-forest-trail-seamfix-v1.png`, imageWidth:A_CONNECTOR_ASSET_WIDTH, imageHeight:A_CONNECTOR_ASSET_HEIGHT, points:[[0,912*941/1086],[180,820],[360,828],[560,820],[760,805],[980,785],[1180,765],[1380,748],[1530,738],[A_CONNECTOR_ASSET_WIDTH,737*941/1024]] },
  { key:'unified-spring', src:`${assets}phaser-world-v1/independent-scenes-v1/spring-integrated-v1.png`, imageWidth:INTEGRATED_THEME_WIDTH, imageHeight:INTEGRATED_THEME_HEIGHT, points:[[0,737],...MAGIC_SPRING_PATH,[1536,762]] },
  { key:'unified-transition-2', src:`${candidates}B-spring-bridge-width-refined-center.png`, imageWidth:1024, imageHeight:1024, points:[[0,762],[32,782],[64,790],[128,805],[256,790],[384,760],[512,720],[640,685],[768,665],[896,665],[1024,670]] },
  { key:'unified-bridge', src:`${assets}world-terrain-compact-rainbow-bridge-v3-2400x800.png`, imageWidth:BRIDGE_IMAGE_WIDTH, imageHeight:BRIDGE_IMAGE_HEIGHT, points:[[0,523.4375],...RAINBOW_BRIDGE_PATH,[2400,385]] },
  { key:'unified-transition-3', src:`${candidates}C-bridge-garden-center-candidate.png`, imageWidth:1024, imageHeight:1024, points:[[0,492.8],[64,497],[128,500],[256,535],[384,604],[512,640],[640,650],[768,660],[896,698],[960,715],[1024,725]] },
  { key:'unified-garden', src:`${assets}phaser-world-v1/independent-scenes-v1/garden-integrated-v1.png`, imageWidth:INTEGRATED_THEME_WIDTH, imageHeight:INTEGRATED_THEME_HEIGHT, points:[[0,725],...CLOUD_GARDEN_PATH,[1536,760]] },
  { key:'unified-transition-4', src:`${candidates}D-garden-palace-center-candidate.png`, imageWidth:1024, imageHeight:1024, points:[[0,760],[64,739],[128,726],[256,719],[384,741],[512,816],[640,873],[768,910],[896,932],[960,948],[1024,978]] },
  { key:'unified-palace', src:`${assets}phaser-world-v1/independent-scenes-v1/palace-integrated-v1.png`, imageWidth:INTEGRATED_THEME_WIDTH, imageHeight:INTEGRATED_THEME_HEIGHT, points:[[0,978],...STARLIGHT_PALACE_PATH] },
];

export const UNIFIED_PREVIEW_HEIGHT = 1200;
let position = 0;
export const UNIFIED_PREVIEW_PANELS = panels.map(panel => {
  const scale = UNIFIED_PREVIEW_HEIGHT / panel.imageHeight;
  const result = { ...panel, x:panel.xOverride ?? position, y:0, width:panel.imageWidth * scale, height:UNIFIED_PREVIEW_HEIGHT, depth:1, scale };
  if (panel.xOverride === undefined) position += result.width;
  return result;
});
export const UNIFIED_PREVIEW_MIN_X = -LEFT_APPROACH_WORLD_WIDTH;
export const UNIFIED_PREVIEW_RIGHT_X = position;
export const UNIFIED_PREVIEW_WIDTH = UNIFIED_PREVIEW_RIGHT_X - UNIFIED_PREVIEW_MIN_X;
export const UNIFIED_PREVIEW_ROUTE = UNIFIED_PREVIEW_PANELS.flatMap(panel => panel.points.map(([x,y]) => ({
  x:panel.x + x * panel.scale, y:y * panel.scale, width:140,
}))).filter((point,index,all) => index === 0 || Math.hypot(point.x-all[index-1].x,point.y-all[index-1].y)>0.001);

// The newly implemented left approach joins the approved sprout road at x=0.
// The remaining panel seams stay guarded until their own visual/walkable checks
// pass; this prevents the new entrance from weakening unrelated protections.
export const UNIFIED_PREVIEW_UNSAFE_SEAMS = UNIFIED_PREVIEW_PANELS.slice(2).map(panel => panel.x);
export const UNIFIED_PREVIEW_A_SEAMS = [UNIFIED_PREVIEW_PANELS[2].x, UNIFIED_PREVIEW_PANELS[3].x];
export function previewCrossesUnverifiedSeam(fromX: number, toX: number, ignoredSeams: readonly number[] = []) {
  return fromX !== toX && UNIFIED_PREVIEW_UNSAFE_SEAMS
    .filter(x => !ignoredSeams.some(ignored => Math.abs(ignored - x) < 0.001))
    .some(x => Math.min(fromX,toX) <= x && Math.max(fromX,toX) >= x);
}

const [,sprout,,spring,,bridge,,garden,,palace] = UNIFIED_PREVIEW_PANELS;
export const UNIFIED_PREVIEW_ZONES = [
  { id:'sprout', label:'새싹 언덕', panel:sprout, anchor:SPROUT_SCENE_PATH[0][0] },
  { id:'spring', label:'마법 샘', panel:spring, anchor:MAGIC_SPRING_PATH[0][0] },
  { id:'bridge', label:'무지개 다리', panel:bridge, anchor:RAINBOW_BRIDGE_PATH[0][0] },
  { id:'castle', label:'구름 정원', panel:garden, anchor:CLOUD_GARDEN_PATH[0][0] },
  { id:'gate', label:'별빛 궁전', panel:palace, anchor:STARLIGHT_PALACE_PATH[0][0] },
].map(({id,label,panel,anchor}) => ({
  id, label, startX:panel.x, endX:panel.x+panel.width,
  visualStartX:panel.x, visualEndX:panel.x+panel.width, entryX:panel.x,
  anchorX:panel.x+anchor*panel.scale, startNode:0, endNode:0,
}));
