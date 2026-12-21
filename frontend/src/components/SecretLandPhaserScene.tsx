import { useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import explorerIdle from '../assets/characters/piki/adventure/piki-explorer-idle-front.png';
import explorerWalkLeft01 from '../assets/characters/piki/adventure/walk-v2/left/piki-walk-left-01.png';
import explorerWalkLeft02 from '../assets/characters/piki/adventure/walk-v2/left/piki-walk-left-02.png';
import explorerWalkLeft03 from '../assets/characters/piki/adventure/walk-v2/left/piki-walk-left-03.png';
import explorerWalkLeft04 from '../assets/characters/piki/adventure/walk-v2/left/piki-walk-left-04.png';
import explorerWalkRight01 from '../assets/characters/piki/adventure/walk-v2/right/piki-walk-right-01.png';
import explorerWalkRight02 from '../assets/characters/piki/adventure/walk-v2/right/piki-walk-right-02.png';
import explorerWalkRight03 from '../assets/characters/piki/adventure/walk-v2/right/piki-walk-right-03.png';
import explorerWalkRight04 from '../assets/characters/piki/adventure/walk-v2/right/piki-walk-right-04.png';
import frontCutoutBody from '../assets/characters/piki/adventure/directional-preview/front-v1/body-no-legs-aligned.png';
import frontCutoutLeftLeg from '../assets/characters/piki/adventure/directional-preview/front-v1/left-leg-aligned.png';
import frontCutoutRightLeg from '../assets/characters/piki/adventure/directional-preview/front-v1/right-leg-aligned.png';
import backCutoutBody from '../assets/characters/piki/adventure/directional-preview/back-v1/body-no-legs-aligned.png';
import backCutoutLeftLeg from '../assets/characters/piki/adventure/directional-preview/back-v1/left-leg-aligned.png';
import backCutoutRightLeg from '../assets/characters/piki/adventure/directional-preview/back-v1/right-leg-aligned.png';
import springArea from '../assets/secret-land/phaser-world-v1/continuity-v1/terrain-spring-edgeblend-v1.png';
import bridgeArea from '../assets/secret-land/phaser-world-v1/continuity-v2/bridge-walkable-candidate-v2.png';
import bridgeStream from '../assets/secret-land/phaser-world-v1/continuity-v2/bridge-stream-v2.png';
import approachPath from '../assets/secret-land/phaser-world-v1/continuity-v2/approach-path-v2.png';
import sproutLandmark from '../assets/secret-land/place-sprout-hill-v2.png';
import cloudArea from '../assets/secret-land/phaser-world-v1/continuity-v1/terrain-cloud-edgeblend-v1.png';
import starlightArea from '../assets/secret-land/phaser-world-v1/continuity-v1/terrain-starlight-edgeblend-v1.png';
import portalForeground from '../assets/secret-land/phaser-world-v1/independent-scenes-v1/portal-foreground-refined-v1.png';
import { learningRecordingService, type RewardSnapshot } from '../game/learning/learningApiRecorder';
import { guideComplete, hasQueuedArtwork } from './FirstRewardTutorial';
import { UNIFIED_PREVIEW_A_SEAMS, UNIFIED_PREVIEW_MIN_X, UNIFIED_PREVIEW_PANELS, UNIFIED_PREVIEW_RIGHT_X, UNIFIED_PREVIEW_ROUTE, UNIFIED_PREVIEW_ZONES, previewCrossesUnverifiedSeam } from './secretLandUnifiedWorldPreview';
import { PANORAMA_PREVIEW_ART, PANORAMA_PREVIEW_ROUTE, PANORAMA_PREVIEW_WIDTH, PANORAMA_PREVIEW_ZONES } from './secretLandPanoramaPreview';
import { LONG_WALK_PROTOTYPE_ART, LONG_WALK_PROTOTYPE_ROUTE, LONG_WALK_PROTOTYPE_WIDTH, LONG_WALK_PROTOTYPE_ZONES } from './secretLandLongWalkPrototype';
import { LONG_WALK_EXTENDED_ART, LONG_WALK_EXTENDED_HEIGHT, LONG_WALK_EXTENDED_ROUTE, LONG_WALK_EXTENDED_WIDTH, LONG_WALK_EXTENDED_ZONES, LONG_WALK_STAIR_BRANCH, LONG_WALK_WALKABLE_POLYGONS, LONG_WALK_ENTRY_CAMERA_ZOOM, LONG_WALK_ENTRY_ZOOM_OUT_DISTANCE, LONG_WALK_SPROUT_CAMERA_LOOK_AHEAD, LONG_WALK_SPROUT_CAMERA_RELEASE_NODE, LONG_WALK_FAR_CHARACTER_SCALE, LONG_WALK_SPROUT_CHARACTER_SCALE_MULTIPLIER, sproutCameraZoomForViewport, sproutCameraRevealProgress, sproutCameraReviewWidth, canUseHighResolutionTexture } from './secretLandLongWalkExtendedPrototype';
import { REMAINING_THEMES_ART, REMAINING_THEMES_ROUTE, REMAINING_THEMES_WIDTH, REMAINING_THEMES_ZONES } from './secretLandRemainingThemesPrototype';
import { FEATURE_098_A_ART, FEATURE_098_A_MAX_X, FEATURE_098_A_MIN_X, FEATURE_098_A_ROUTE, FEATURE_098_A_ZONES } from './secretLandFeature098APrototype';
import { FULL_WORLD_ART, FULL_WORLD_ROUTE, FULL_WORLD_WIDTH, FULL_WORLD_ZONES, FULL_WORLD_SPRING_EXIT_X, FULL_WORLD_BRIDGE_ENTRY_X } from './secretLandFullWorldPrototype';
import { SECRET_LAND_SCENE_SEQUENCE, STARLIGHT_PALACE_PORTAL_ENTRY, clampAtTransitionStart, findSceneForTheme, isExplicitDevWalkReviewEnabled, isSceneSequenceDestinationUnlocked, isTransitionPathMoveAllowed, scenePassagePortalActivationDuration, scenePassagePortalAtBoundary, sceneTransitionDestination, shouldStartSequenceExit, starlightPortalEntryDuration, starlightPortalEntryPose, themePassageTransitionConfig, type ScenePassagePortal, type SecretLandSceneData } from './secretLandSceneSequence';
import connectorSproutSpring from '../assets/secret-land/phaser-world-v1/continuity-v1/connector-sprout-spring-edgeblend-v1.png';
import connectorSpringBridge from '../assets/secret-land/phaser-world-v1/continuity-v1/connector-spring-bridge-edgeblend-v1.png';
import connectorBridgeCloud from '../assets/secret-land/phaser-world-v1/continuity-v1/connector-bridge-cloud-edgeblend-v1.png';
import connectorCloudStarlight from '../assets/secret-land/phaser-world-v1/continuity-v1/connector-cloud-starlight-edgeblend-v1.png';
import worldBackdrop01 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-01-runtime-v1.webp';
import worldBackdrop02 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-02-runtime-v1.webp';
import worldBackdrop03 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-03-runtime-v1.webp';
import worldBackdrop04 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-04-runtime-v1.webp';
import worldBackdrop05 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-05-runtime-v1.webp';
import worldBackdrop06 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-06-runtime-v1.webp';
import worldBackdrop07 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-07-runtime-v1.webp';
import worldBackdrop08 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-08-runtime-v1.webp';
import worldBackdrop09 from '../assets/secret-land/phaser-world-v1/continuity-v1/world-backdrop-09-runtime-v1.webp';
import lockCloudClosed from '../assets/secret-land/phaser-world-v1/unlock-clouds-v1/cloud_locked_full.png';
import lockCloudOpening from '../assets/secret-land/phaser-world-v1/unlock-clouds-v1/cloud_opening_preview.png';
import lockCloudOpenLeft from '../assets/secret-land/phaser-world-v1/unlock-clouds-v1/cloud_open_left.png';
import lockCloudOpenRight from '../assets/secret-land/phaser-world-v1/unlock-clouds-v1/cloud_open_right.png';
import sproutPathForegroundCluster from '../assets/secret-land/world-environment-v1/sprout-path-foreground-cluster-v1.png';
import sproutSpringPathStrip from '../assets/secret-land/world-environment-v1/sprout-spring-path-strip-v1.png';
import rigMaster from '../assets/characters/piki/rig-walk-v3-lab/master-registered.png';
import rigRegistration from '../assets/characters/piki/rig-walk-v3-lab/registration-v3.json';
import { minimalHipOffset, solveTwoBone, worldToRig, rigSoleScreenSegment, rigPerspective } from './pikiRigMath';
import { nativeToWorld, worldToNative, walkableStatus, sourcePixelOpaque, type ArtProjection, type WalkablePolygon } from './secretLandWalkableArea';
import { catmullRomPoint } from './secretLandRouteMath';
import './SecretLandPhaserScene.css';

const WORLD_WIDTH = 14554;
const WORLD_HEIGHT = 1200;
const OPERATING_WALK_SPEED = 200;
const DEV_TEST_WALK_SPEED = 2000;
const PIKI_SCREEN_WIDTH = 116;
const WALK_FRAME_DISTANCE = 20;
const A_OCCLUSION_REVEAL_DISTANCE = 760;
const X0_INTEGRATED_PANEL_X = -900;
const X0_INTEGRATED_PANEL_WIDTH = 1800;
const X0_INTEGRATED_PANEL_HEIGHT = 1200;
const IDLE_FOOT_ANCHOR = { x: 668 / 1312, y: 1191 / 1199 };
const WALK_FOOT_ANCHOR = { x: 627 / 1254, y: 1198 / 1254 };
const RIG_ARTBOARD_SIZE = 1536;
const RIG_BASELINE_Y = 1450;
const RIG_BODY_PIVOT_X = 803.86;
const RIG_SCREEN_SCALE = PIKI_SCREEN_WIDTH / RIG_ARTBOARD_SIZE;
const RIG_STRIDE_ARTBOARD_PX = 250;
const RIG_REVIEW_SPEEDS = [50, 100, 200, 2000] as const;
const rigLayerUrls = import.meta.glob('../assets/characters/piki/rig-walk-v3-lab/layers/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const rigLayers = Object.entries(rigRegistration.layers).sort((a, b) => a[1].drawOrder - b[1].drawOrder);

type WorldArt = {
  key: string;
  src: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  highResolution?: { key: string; src: string; width: number; height: number };
  fade?: { left?: number; right?: number; top?: number; bottom?: number };
};
const WORLD_BACKDROPS: readonly WorldArt[] = [
  { key: 'backdrop-01', src: worldBackdrop01, x: 0, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-02', src: worldBackdrop02, x: 1579, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-03', src: worldBackdrop03, x: 3158, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-04', src: worldBackdrop04, x: 4738, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-05', src: worldBackdrop05, x: 6317, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-06', src: worldBackdrop06, x: 7896, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-07', src: worldBackdrop07, x: 9476, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-08', src: worldBackdrop08, x: 11055, y: -40, width: 1920, height: 1280, depth: 0 },
  { key: 'backdrop-09', src: worldBackdrop09, x: 12634, y: -40, width: 1920, height: 1280, depth: 0 },
];
const WORLD_ART: readonly WorldArt[] = [
  // Option A: move only the existing landmark into the quieter right-hand
  // meadow.  The source PNG is kept intact, while the general meadow flowers,
  // grass and rocks remain in their original world layer and coordinates.
  { key: 'sprout-landmark', src: sproutLandmark, x: 850, y: 180, width: 1100, height: 733, depth: 3 },
  { key: 'connector-sprout-spring', src: connectorSproutSpring, x: 1500, y: 300, width: 2172, height: 724, depth: 1 },
  { key: 'terrain-spring', src: springArea, x: 3550, y: 140, width: 1500, height: 768, depth: 3 },
  { key: 'connector-spring-bridge', src: connectorSpringBridge, x: 4870, y: 300, width: 2172, height: 724, depth: 1 },
  { key: 'bridge-stream', src: bridgeStream, x: 7490, y: 720, width: 1254, height: 1254, depth: 4, fade: { top: 120 } },
  { key: 'terrain-bridge', src: bridgeArea, x: 6790, y: 90, width: 2080, height: 1057, depth: 6, fade: { left: 145, right: 145, bottom: 130 } },
  { key: 'connector-bridge-cloud', src: connectorBridgeCloud, x: 8190, y: 230, width: 2172, height: 724, depth: 1 },
  { key: 'terrain-cloud', src: cloudArea, x: 10200, y: 20, width: 1250, height: 833, depth: 6 },
  { key: 'connector-cloud-starlight', src: connectorCloudStarlight, x: 11250, y: 190, width: 2172, height: 724, depth: 1 },
  { key: 'terrain-starlight', src: starlightArea, x: 13250, y: 70, width: 1304, height: 734, depth: 9 },
];

type Point = { x: number; y: number };
type RouteNode = Point & { width: number };
type RouteSample = Point & { distance: number; width: number; segmentIndex: number };
type RigLayerConfig = (typeof rigLayers)[number][1];
type RigLayerSprite = { name: string; config: RigLayerConfig; sprite: Phaser.GameObjects.Image };
type DirectionalCutoutSet = {
  body: Phaser.GameObjects.Image;
  leftLeg: Phaser.GameObjects.Image;
  rightLeg: Phaser.GameObjects.Image;
  leftPivot: readonly [number, number];
  rightPivot: readonly [number, number];
};
type RigContactDebug = { side: 'near' | 'far'; target: Point; ankle: Point; sole: [Point, Point]; soleArea: 'inside' | 'outside' | 'unknown'; support: boolean };
type RigDebugLayers = { walkArea: boolean; routeLine: boolean; nearFoot: boolean; farFoot: boolean; anchors: boolean; stairBranch: boolean };
type LockCloudLayer = {
  layer: Phaser.GameObjects.Container;
  maskShape: Phaser.GameObjects.Graphics;
  closed: Phaser.GameObjects.Image;
  opening: Phaser.GameObjects.Image;
  left: Phaser.GameObjects.Image;
  right: Phaser.GameObjects.Image;
  leftBaseX: number;
  rightBaseX: number;
  openingDistance: number;
  drift: number;
  reveal: { value: number };
};
type AmbientCloudLayer = {
  layer: Phaser.GameObjects.Graphics;
  worldX: number;
  worldY: number;
  drift: number;
  phase: number;
};
type LightRayLayer = {
  layer: Phaser.GameObjects.Graphics;
  worldX: number;
  worldY: number;
  phase: number;
};
type EnvironmentParticle = {
  x: number;
  y: number;
  color: number;
  radius: number;
  phase: number;
  drift: number;
};
type PassagePortalBurst = ScenePassagePortal & { sceneIndex: number; progress: number };
type SecretLandPhaserSceneOptions = { embedded?: boolean; initialRewards?: RewardSnapshot | null };
type LockedThemeNotice = { themeId: string; label: string; earnedBadgeCount: number; requiredBadgeCount: number | null; ruleActive: boolean };
type UnlockedThemeNotice = { themeId: string; label: string; earnedBadgeCount: number; requiredBadgeCount: number | null };

// Local, opaque tread repairs use the existing painted soil pixels, not a colored path stroke.
const PATH_REPAIRS = [
  // These repairs stop at the themed PNG's actual start.  The themed images
  // already contain their own painted paths; extending a repair across them
  // produced a second translucent soil strip and covered flowers/rocks.
  { key: 'sprout-exit', fromX: 1510, toX: 1550, width: 136, depth: 2 },
  { key: 'spring-entry', fromX: 3370, toX: 3550, width: 124, depth: 5 },
  { key: 'cloud-entry', fromX: 10020, toX: 10200, width: 132, depth: 7 },
  { key: 'gate-arrival', fromX: 13120, toX: 13250, width: 120, depth: 10 },
] as const;

// Route points follow the visible dirt path and bridge deck in the assembled world.
// The A안 hill is a cul-de-sac illustration, so the first local branch climbs
// its painted stones and returns through the same lower opening before joining
// the general path. The remaining inter-theme nodes are preserved.
const secretLandRoute: readonly RouteNode[] = [
  { x: 550, y: 920, width: 180 }, { x: 1070, y: 865, width: 180 },
  { x: 1290, y: 840, width: 160 }, { x: 1370, y: 795, width: 148 },
  { x: 1350, y: 720, width: 136 }, { x: 1320, y: 635, width: 128 },
  { x: 1315, y: 555, width: 122 }, { x: 1350, y: 475, width: 118 },
  { x: 1435, y: 415, width: 114 }, { x: 1350, y: 475, width: 118 },
  { x: 1315, y: 555, width: 122 }, { x: 1320, y: 635, width: 128 },
  { x: 1350, y: 720, width: 136 }, { x: 1370, y: 795, width: 148 },
  { x: 1510, y: 840, width: 160 }, { x: 1590, y: 825, width: 190 },
  { x: 2110, y: 800, width: 200 }, { x: 2630, y: 850, width: 210 }, { x: 3150, y: 810, width: 220 },
  { x: 3670, y: 790, width: 220 }, { x: 4190, y: 780, width: 220 }, { x: 4710, y: 800, width: 220 },
  { x: 5230, y: 840, width: 220 }, { x: 5750, y: 840, width: 220 }, { x: 6270, y: 840, width: 220 },
  { x: 6790, y: 825, width: 210 }, { x: 7310, y: 700, width: 190 }, { x: 7830, y: 550, width: 180 },
  { x: 8350, y: 610, width: 190 }, { x: 8870, y: 770, width: 200 }, { x: 9390, y: 780, width: 210 },
  { x: 9910, y: 770, width: 210 }, { x: 10430, y: 760, width: 210 }, { x: 10950, y: 760, width: 210 },
  { x: 11470, y: 760, width: 210 }, { x: 11990, y: 770, width: 210 }, { x: 12510, y: 780, width: 210 },
  { x: 13030, y: 780, width: 210 }, { x: 13550, y: 700, width: 200 }, { x: 13950, y: 600, width: 150 },
];

const blockedZones = [
  { id: "spring-pool", label: "\uB9C8\uBC95 \uC0D8 \uBB3C", x: 4030, y: 390, width: 760, height: 300 },
  { id: "bridge-river", label: "\uB2E4\uB9AC \uC544\uB798 \uAC15\uBB3C", x: 7580, y: 700, width: 760, height: 480 },
] as const;

const themeZones = [
  // startX/endX retain the logical route bands.  visualStartX/visualEndX
  // describe the actual themed PNG, while entryX is the first world position
  // at which a locked theme may be entered or auto-unlocked.
  { id: "sprout", label: "\uC0C8\uC2F9 \uC5B8\uB355", startX: 0, endX: 2600, visualStartX: 0, visualEndX: 1500, entryX: 0, anchorX: 1000, startNode: 0, endNode: 17 },
  { id: "spring", label: "\uB9C8\uBC95 \uC0D8", startX: 2600, endX: 5950, visualStartX: 3550, visualEndX: 5050, entryX: 3550, anchorX: 4300, startNode: 17, endNode: 23 },
  { id: "bridge", label: "\uBB34\uC9C0\uAC1C \uB2E4\uB9AC", startX: 5950, endX: 9250, visualStartX: 6790, visualEndX: 8870, entryX: 6790, anchorX: 7600, startNode: 23, endNode: 29 },
  { id: "castle", label: "\uAD6C\uB984 \uC815\uC6D0", startX: 9250, endX: 12350, visualStartX: 10200, visualEndX: 11450, entryX: 10200, anchorX: 10700, startNode: 29, endNode: 35 },
  { id: "gate", label: "\uBCC4\uBE5B \uAD81\uC804", startX: 12350, endX: WORLD_WIDTH, visualStartX: 13250, visualEndX: WORLD_WIDTH, entryX: 13250, anchorX: 13800, startNode: 35, endNode: 39 },
];
type ThemeZone = { id: string; label: string; startX: number; endX: number; visualStartX: number; visualEndX: number; entryX: number; anchorX: number; startNode: number; endNode: number };

// Debug editing mutates nodes in place; callers invalidate this cache after edits.
const routeCache = new WeakMap<readonly RouteNode[], { subdivisions: number; samples: RouteSample[] }>();
function invalidateRouteSamples(points: readonly RouteNode[]) { routeCache.delete(points); }

function segmentLength(from: Point, to: Point) {
  return Math.hypot(to.x - from.x, to.y - from.y);
}

function routeSamples(points: readonly RouteNode[], subdivisions = 16): RouteSample[] {
  if (points.length === 0) return [];
  const cached = routeCache.get(points);
  if (cached?.subdivisions === subdivisions) return cached.samples;
  const samples: RouteSample[] = [{ ...points[0], distance: 0, segmentIndex: 0 }];
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[Math.max(0, index - 1)];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[Math.min(points.length - 1, index + 2)];
    for (let step = 1; step <= subdivisions; step += 1) {
      const point = catmullRomPoint(p0, p1, p2, p3, step / subdivisions);
      const previous = samples[samples.length - 1];
      samples.push({
        ...point,
        distance: previous.distance + segmentLength(previous, point),
        width: p1.width + (p2.width - p1.width) * (step / subdivisions),
        segmentIndex: index,
      });
    }
  }
  samples[0].width = points[0].width;
  routeCache.set(points, { subdivisions, samples });
  return samples;
}

function routeLength(points: readonly RouteNode[]) {
  const samples = routeSamples(points);
  return samples[samples.length - 1]?.distance ?? 0;
}

// Route nodes are ordered by traversal, even where the road bends back in X.
function routeDistanceAtNode(points: readonly RouteNode[], index: number) {
  const samples = routeSamples(points);
  const clampedIndex = Math.max(0, Math.min(points.length - 1, index));
  if (clampedIndex === 0) return 0;
  return samples.find(sample => sample.segmentIndex === clampedIndex - 1 &&
    Math.hypot(sample.x - points[clampedIndex].x, sample.y - points[clampedIndex].y) < 0.001)?.distance
    ?? samples[samples.length - 1]?.distance ?? 0;
}

function routeDistanceAtX(points: readonly RouteNode[], worldX: number) {
  const samples = routeSamples(points);
  if (!samples.length) return 0;
  // The sprout landmark route briefly returns along the same painted path.
  // Select the closest sample instead of assuming world X is monotonic.
  return samples.reduce((best, sample) => {
    return Math.abs(sample.x - worldX) < Math.abs(best.x - worldX) ? sample : best;
  }).distance;
}

function sampleAtDistance(points: readonly RouteNode[], distance: number): RouteSample {
  const samples = routeSamples(points);
  if (samples.length === 0) return { x: 0, y: 0, distance: 0, width: 0, segmentIndex: 0 };
  const clamped = Math.max(0, Math.min(samples[samples.length - 1].distance, distance));
  for (let index = 1; index < samples.length; index += 1) {
    const from = samples[index - 1];
    const to = samples[index];
    if (clamped <= to.distance) {
      const span = to.distance - from.distance;
      const ratio = span === 0 ? 0 : (clamped - from.distance) / span;
      return {
        x: from.x + (to.x - from.x) * ratio,
        y: from.y + (to.y - from.y) * ratio,
        distance: clamped,
        width: from.width + (to.width - from.width) * ratio,
        segmentIndex: to.segmentIndex,
      };
    }
  }
  return samples[samples.length - 1];
}

function pointAtDistance(points: readonly RouteNode[], distance: number): Point {
  const sample = sampleAtDistance(points, distance);
  return { x: sample.x, y: sample.y };
}

function routeWidthAtDistance(points: readonly RouteNode[], distance: number) {
  return sampleAtDistance(points, distance).width;
}

function nearestRouteDistance(points: readonly RouteNode[], target: Point, preferredAlong?: number) {
  const samples = routeSamples(points);
  let best: { distance: number; along: number; point: Point; segmentIndex: number } = { distance: Number.POSITIVE_INFINITY, along: 0, point: samples[0] ?? points[0], segmentIndex: 0 };
  for (let index = 1; index < samples.length; index += 1) {
    const from = samples[index - 1];
    const to = samples[index];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lengthSquared = dx * dx + dy * dy;
    const ratio = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((target.x - from.x) * dx + (target.y - from.y) * dy) / lengthSquared));
    const point = { x: from.x + dx * ratio, y: from.y + dy * ratio };
    const distance = Math.hypot(target.x - point.x, target.y - point.y);
    const along = from.distance + segmentLength(from, point);
    const better = preferredAlong === undefined ? distance < best.distance
      : distance < best.distance - 0.5 || (Math.abs(distance - best.distance) <= 0.5 && Math.abs(along - preferredAlong) < Math.abs(best.along - preferredAlong));
    if (better) best = { distance, along, point, segmentIndex: to.segmentIndex };
  }
  return best;
}

class SproutHillScene extends Phaser.Scene {
  private backdropLayers: Array<{ art: WorldArt; image: Phaser.GameObjects.Image }> = [];
  private worldLayers: Array<{ art: WorldArt; image: Phaser.GameObjects.Image }> = [];
  private aOcclusionLayers: Array<{ art: WorldArt; image: Phaser.GameObjects.Image }> = [];
  private x0IntegratedLayer?: { art: WorldArt; image: Phaser.GameObjects.Image };
  private traveler?: Phaser.GameObjects.Sprite;
  private rigLayers: RigLayerSprite[] = [];
  private directionalCutouts?: { front: DirectionalCutoutSet; back: DirectionalCutoutSet };
  private rigControlListener?: (event: Event) => void;
  private rigThemeListener?: (event: Event) => void;
  private rigSpeed = 200;
  private rigPaused = false;
  private rigStepRequested = false;
  private rigDebugEnabled = false;
  private rigDebugTextVisible = false;
  private rigReviewUiVisible = true;
  private springForegroundMode: 'auto' | 'show' | 'hide' = 'auto';
  private rigDebugLayers: RigDebugLayers = { walkArea: true, routeLine: true, nearFoot: true, farFoot: true, anchors: true, stairBranch: false };
  private areaPolygons: WalkablePolygon[] = [];
  private sourcePixelCache = new Map<string, Uint8Array | null>();
  private lastSurfaceWarning = 0;
  private areaDraft: WalkablePolygon | null = null;
  private areaEditing = false;
  private areaControlListener?: (event: Event) => void;
  private readonly areaStorageKey = 'pikipick:walkable-review:v1:full-world';
  private rigMoving = false;
  private rigWalkCycle = 0;
  private rigContacts: RigContactDebug[] = [];
  private rigMaxError = 0;
  private rigRootOffset = 0;
  private rigDisplayScale = 1;
  private debugLayer?: Phaser.GameObjects.Graphics;
  private debugText?: Phaser.GameObjects.Text;
  private themeDebugLabels: Phaser.GameObjects.Text[] = [];
  private lockClouds = new Map<string, LockCloudLayer>();
  private ambientClouds: AmbientCloudLayer[] = [];
  private lightRays: LightRayLayer[] = [];
  private environmentEffectLayer?: Phaser.GameObjects.Graphics;
  private environmentParticles: EnvironmentParticle[] = [];
  private lastEnvironmentEffectRender = 0;
  private revealingThemes = new Set<string>();
  private unlockedThemes = new Set<string>();
  private rewardSnapshotInitialized = false;
  private earnedBadgeCount = 0;
  private requiredBadgesByTheme = new Map<string, { count: number | null; active: boolean }>();
  private autoUnlockTargetTheme: string | null = null;
  private autoUnlockQueue: string[] = [];
  private autoUnlockArrivalPause = false;
  private discoveredThemeIds = new Set<string>();
  private lockedAttemptLatch: string | null = null;
  private leftKey?: Phaser.Input.Keyboard.Key;
  private rightKey?: Phaser.Input.Keyboard.Key;
  private aKey?: Phaser.Input.Keyboard.Key;
  private dKey?: Phaser.Input.Keyboard.Key;
  private distance = 0;
  private targetDistance: number | null = null;
  private facing: 'left' | 'right' = 'right';
  private walkDirection: 'front' | 'back' | 'left' | 'right' = 'front';
  private routeTravelSign: -1 | 1 = 1;
  private walkedDistance = 0;
  private initialPositioned = false;
  private transitioningAtSpring = false;
  private sequenceSceneIndex = 0;
  private sequenceExitAutoWalk = false;
  private entryWalkRemaining = 0;
  private activeSequenceArt?: WorldArt;
  private sceneTransitionCue?: Phaser.GameObjects.Rectangle;
  private portalForeground?: Phaser.GameObjects.Image;
  private portalEntering = false;
  private portalEntryProgress = 0;
  private portalComplete = false;
  private passagePortalBurst?: PassagePortalBurst;
  private activeWorldHeight = WORLD_HEIGHT;
  private viewportScale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private cameraX = 0;
  private cameraY = 0;
  private cameraZoom = 1;
  private cameraInitialized = false;
  private sproutRevealProgress = 0;
  private baseFitScale = 1;
  private debugEnabled = false;
  private routeEditEnabled = false;
  private routeOverlayEnabled = false;
  private debugCleanView = false;
  private editableRoute: RouteNode[] = secretLandRoute.map(point => ({ ...point }));
  private draggedRouteIndex: number | null = null;
  private selectedRouteIndex: number | null = null;
  private lastDebugTap?: { time: number; x: number; y: number };
  private lastThemeId?: string;
  private copyRouteListener?: () => void;
  private downloadRouteListener?: () => void;
  private adjustWidthListener?: (event: Event) => void;
  private rewardsListener?: (event: Event) => void;
  private readonly devWalkTestMode: boolean;
  private readonly embeddedMode: boolean;
  private readonly rigReviewMode: boolean;
  private readonly initialRewards: RewardSnapshot | null;
  private readonly passageTransition = themePassageTransitionConfig(true);
  private readonly walkSpeed: number;
  private readonly unifiedPreviewMode: boolean;
  private readonly panoramaPreviewMode: boolean;
  private readonly longWalkPrototypeMode: boolean;
  private readonly longWalkExtendedMode: boolean;
  private readonly sproutSpringRouteEditor: boolean;
  private readonly remainingThemesMode: boolean;
  private readonly feature098AMode: boolean;
  private readonly fullWorldMode: boolean;
  private readonly rigPreviewMode: boolean;
  private readonly directionalWalkPreview: boolean;
  private readonly occlusionAExperiment: boolean;
  private readonly x0IntegratedExperiment: boolean;
  private readonly allowAConnectorTest: boolean;
  private worldWidth: number;
  private readonly worldMinX: number;
  private zones: readonly ThemeZone[];
  private readonly sceneSequenceMode: boolean;
  private readonly highResolutionRequested: boolean;
  private readonly sproutReviewWidth: number;

  constructor(options: SecretLandPhaserSceneOptions = {}) {
    super('sprout-hill');
    this.embeddedMode = options.embedded === true;
    this.initialRewards = options.initialRewards ?? null;
    const query = new URLSearchParams(window.location.search);
    this.highResolutionRequested = import.meta.env.DEV && query.get('texture2x') === '1';
    this.sproutReviewWidth = sproutCameraReviewWidth(window.location.search, import.meta.env.DEV);
    this.devWalkTestMode = isExplicitDevWalkReviewEnabled(window.location.search, import.meta.env.DEV);
    this.directionalWalkPreview = this.embeddedMode && import.meta.env.DEV && query.get('directionalWalk') === '1';
    this.walkSpeed = this.devWalkTestMode ? DEV_TEST_WALK_SPEED : OPERATING_WALK_SPEED;
    this.longWalkPrototypeMode = this.devWalkTestMode && query.get('prototypeLongWalk') === '1';
    this.longWalkExtendedMode = this.devWalkTestMode && query.get('prototypeLongWalk') === '2';
    this.sproutSpringRouteEditor = import.meta.env.DEV && this.longWalkExtendedMode && query.get('routeEdit') === '1';
    // FEATURE-096 candidate remains quarantined until theme order and route
    // direction are approved; it requires an explicit second preview flag.
    this.remainingThemesMode = this.devWalkTestMode && query.get('prototypeLongWalk') === '3' && query.get('previewRemaining') === '1';
    this.feature098AMode = this.devWalkTestMode && query.get('prototypeLongWalk') === '5';
    this.rigPreviewMode = this.embeddedMode || (this.devWalkTestMode && query.get('prototypeRig') === '1');
    this.rigReviewMode = !this.embeddedMode && this.rigPreviewMode;
    // A rig review without an explicit legacy candidate must use the latest
    // full-world preview. Previously prototypeRig=1 fell through to the
    // operating WORLD_ART/secretLandRoute pair and showed the old short world.
    const requestedLongWalk = query.get('prototypeLongWalk');
    this.fullWorldMode = this.embeddedMode || (this.devWalkTestMode && (
      requestedLongWalk === '6' || (this.rigPreviewMode && !requestedLongWalk)
    ));
    this.sceneSequenceMode = this.embeddedMode || (this.fullWorldMode && this.rigPreviewMode);
    this.rigDebugEnabled = this.rigReviewMode && query.get('rigDebug') === '1';
    this.panoramaPreviewMode = this.devWalkTestMode && !this.usesLongWalkPrototype && !this.remainingThemesMode && !this.feature098AMode && !this.fullWorldMode && query.get('previewPanorama') === '1';
    this.unifiedPreviewMode = this.devWalkTestMode && !this.usesLongWalkPrototype && !this.remainingThemesMode && !this.feature098AMode && !this.fullWorldMode && !this.panoramaPreviewMode && query.get('previewUnified') === '1';
    this.occlusionAExperiment = this.unifiedPreviewMode && query.get('occlusionA') === '1';
    this.x0IntegratedExperiment = this.unifiedPreviewMode && query.get('integratedX0') === '1';
    this.allowAConnectorTest = this.unifiedPreviewMode && query.get('verifyA') === '1';
    this.worldMinX = this.fullWorldMode ? 0 : this.feature098AMode ? FEATURE_098_A_MIN_X : this.unifiedPreviewMode ? UNIFIED_PREVIEW_MIN_X : 0;
    const firstSequenceScene = SECRET_LAND_SCENE_SEQUENCE[0];
    this.worldWidth = this.sceneSequenceMode ? firstSequenceScene.worldWidth : this.fullWorldMode ? FULL_WORLD_WIDTH : this.feature098AMode ? FEATURE_098_A_MAX_X : this.remainingThemesMode ? REMAINING_THEMES_WIDTH : this.longWalkExtendedMode ? LONG_WALK_EXTENDED_WIDTH : this.longWalkPrototypeMode ? LONG_WALK_PROTOTYPE_WIDTH : this.panoramaPreviewMode ? PANORAMA_PREVIEW_WIDTH : this.unifiedPreviewMode ? UNIFIED_PREVIEW_RIGHT_X : WORLD_WIDTH;
    this.activeWorldHeight = this.sceneSequenceMode ? firstSequenceScene.worldHeight : WORLD_HEIGHT;
    this.zones = this.sceneSequenceMode ? firstSequenceScene.zones : this.fullWorldMode ? FULL_WORLD_ZONES : this.feature098AMode ? FEATURE_098_A_ZONES : this.remainingThemesMode ? REMAINING_THEMES_ZONES : this.longWalkExtendedMode ? LONG_WALK_EXTENDED_ZONES : this.longWalkPrototypeMode ? LONG_WALK_PROTOTYPE_ZONES : this.panoramaPreviewMode ? PANORAMA_PREVIEW_ZONES : this.unifiedPreviewMode ? UNIFIED_PREVIEW_ZONES : themeZones;
    if (this.rigReviewMode || (this.embeddedMode && this.devWalkTestMode)) {
      this.unlockedThemes = new Set(this.sceneSequenceMode ? SECRET_LAND_SCENE_SEQUENCE.flatMap(scene => scene.zones.map(zone => zone.id)) : this.zones.map(zone => zone.id));
    }
    if (this.sceneSequenceMode) this.editableRoute = firstSequenceScene.route.map(point => ({ ...point }));
    else if (this.fullWorldMode) this.editableRoute = FULL_WORLD_ROUTE.map(point => ({ ...point }));
    else if (this.feature098AMode) this.editableRoute = FEATURE_098_A_ROUTE.map(point => ({ ...point }));
    else if (this.remainingThemesMode) this.editableRoute = REMAINING_THEMES_ROUTE.map(point => ({ ...point }));
    else if (this.longWalkExtendedMode) this.editableRoute = LONG_WALK_EXTENDED_ROUTE.map(point => ({ ...point }));
    else if (this.longWalkPrototypeMode) this.editableRoute = LONG_WALK_PROTOTYPE_ROUTE.map(point => ({ ...point }));
    else if (this.panoramaPreviewMode) this.editableRoute = PANORAMA_PREVIEW_ROUTE.map(point => ({ ...point }));
    else if (this.unifiedPreviewMode) this.editableRoute = UNIFIED_PREVIEW_ROUTE.map(point => ({ ...point }));
  }

  private get usesPreviewWorld() {
    return this.unifiedPreviewMode || this.panoramaPreviewMode || this.usesLongWalkPrototype || this.remainingThemesMode || this.feature098AMode || this.fullWorldMode;
  }

  private get usesLongWalkPrototype() {
    return this.longWalkPrototypeMode || this.longWalkExtendedMode;
  }

  preload() {
    if (this.fullWorldMode) {
      if (this.sceneSequenceMode) SECRET_LAND_SCENE_SEQUENCE.forEach(scene => {
        this.load.image(scene.art.key, scene.art.src);
      });
      else {
        WORLD_BACKDROPS.forEach(art => this.load.image(art.key, art.src));
        FULL_WORLD_ART.forEach(art => this.load.image(art.key, art.src));
      }
    } else if (this.feature098AMode) {
      this.load.image(FEATURE_098_A_ART.key, FEATURE_098_A_ART.src);
    } else if (this.remainingThemesMode) {
      this.load.image(REMAINING_THEMES_ART.key, REMAINING_THEMES_ART.src);
    } else if (this.longWalkExtendedMode) {
      this.load.image(LONG_WALK_EXTENDED_ART.key, LONG_WALK_EXTENDED_ART.src);
    } else if (this.longWalkPrototypeMode) {
      this.load.image(LONG_WALK_PROTOTYPE_ART.key, LONG_WALK_PROTOTYPE_ART.src);
    } else if (this.panoramaPreviewMode) {
      this.load.image(PANORAMA_PREVIEW_ART.key, PANORAMA_PREVIEW_ART.src);
    } else if (this.unifiedPreviewMode) {
      UNIFIED_PREVIEW_PANELS.forEach(art => this.load.image(art.key, art.src));
      if (this.occlusionAExperiment) {
        this.load.image('a-occlusion-foreground', sproutPathForegroundCluster);
        this.load.image('a-occlusion-path-strip', sproutSpringPathStrip);
      }
      if (this.x0IntegratedExperiment) this.load.image('x0-integrated-panel', '/src/assets/secret-land/phaser-world-v1/continuity-v3/sprout-x0-integrated-junction-v1.png');
    } else {
      this.load.image('repair-soil-source', approachPath);
      WORLD_BACKDROPS.forEach(art => this.load.image(art.key, art.src));
      WORLD_ART.forEach(art => this.load.image(art.key, art.src));
    }
    if (this.sceneSequenceMode) this.load.image('sequence-starlight-portal-foreground', portalForeground);
    if (this.rigPreviewMode) {
      this.load.image('piki-rig-master', rigMaster);
      rigLayers.forEach(([name, layer]) => {
        const path = Object.keys(rigLayerUrls).find(key => key.endsWith(layer.file));
        if (path) this.load.image(`piki-rig-${name}`, rigLayerUrls[path]);
      });
    }
    if (this.directionalWalkPreview) {
      this.load.image('piki-direction-front-body', frontCutoutBody);
      this.load.image('piki-direction-front-left-leg', frontCutoutLeftLeg);
      this.load.image('piki-direction-front-right-leg', frontCutoutRightLeg);
      this.load.image('piki-direction-back-body', backCutoutBody);
      this.load.image('piki-direction-back-left-leg', backCutoutLeftLeg);
      this.load.image('piki-direction-back-right-leg', backCutoutRightLeg);
    }
    this.load.image('lock-cloud-closed', lockCloudClosed);
    this.load.image('lock-cloud-opening', lockCloudOpening);
    this.load.image('lock-cloud-open-left', lockCloudOpenLeft);
    this.load.image('lock-cloud-open-right', lockCloudOpenRight);
    this.load.image('piki-idle-front', explorerIdle);
    this.load.image('piki-walk-left-01', explorerWalkLeft01);
    this.load.image('piki-walk-left-02', explorerWalkLeft02);
    this.load.image('piki-walk-left-03', explorerWalkLeft03);
    this.load.image('piki-walk-left-04', explorerWalkLeft04);
    this.load.image('piki-walk-right-01', explorerWalkRight01);
    this.load.image('piki-walk-right-02', explorerWalkRight02);
    this.load.image('piki-walk-right-03', explorerWalkRight03);
    this.load.image('piki-walk-right-04', explorerWalkRight04);
  }

  create() {
    const query = new URLSearchParams(window.location.search);
    this.debugEnabled = import.meta.env.DEV && query.get('debug') === 'route';
    this.routeEditEnabled = this.sproutSpringRouteEditor;
    this.routeOverlayEnabled = this.debugEnabled || this.routeEditEnabled || (this.devWalkTestMode && query.get('showRoute') === '1') || this.rigDebugEnabled;
    this.debugCleanView = this.routeOverlayEnabled && query.has('debugClean');
    this.backdropLayers = ((this.sceneSequenceMode || this.unifiedPreviewMode || this.panoramaPreviewMode || this.usesLongWalkPrototype || this.remainingThemesMode || this.feature098AMode) ? [] : WORLD_BACKDROPS).map(art => ({
      art,
      image: this.add.image(art.x, art.y, art.key).setOrigin(0, 0).setDisplaySize(art.width, art.height).setDepth(art.depth),
    }));
    const selectedArt = this.sceneSequenceMode ? [SECRET_LAND_SCENE_SEQUENCE[0].art] : this.fullWorldMode ? FULL_WORLD_ART : this.feature098AMode ? [FEATURE_098_A_ART] : this.remainingThemesMode ? [REMAINING_THEMES_ART] : this.longWalkExtendedMode ? [LONG_WALK_EXTENDED_ART] : this.longWalkPrototypeMode ? [LONG_WALK_PROTOTYPE_ART] : this.panoramaPreviewMode ? [PANORAMA_PREVIEW_ART] : this.unifiedPreviewMode ? UNIFIED_PREVIEW_PANELS : WORLD_ART;
    if (this.sceneSequenceMode) this.activeSequenceArt = SECRET_LAND_SCENE_SEQUENCE[0].art;
    this.worldLayers = selectedArt.map(art => ({
      art,
      image: this.add.image(art.x, art.y, this.terrainTextureKey(art)).setOrigin(0, 0).setDisplaySize(art.width, art.height).setDepth(art.depth),
    }));
    if (this.sceneSequenceMode) this.loadHighResolutionForReview(SECRET_LAND_SCENE_SEQUENCE[0].art);
    if (this.longWalkExtendedMode || this.fullWorldMode) this.createLongWalkSpringForeground();
    if (this.x0IntegratedExperiment) this.createX0IntegratedLayer();
    if (this.occlusionAExperiment) this.createAOcclusionLayers();
    if (!this.sceneSequenceMode) this.createEnvironmentalLayers();
    this.createThemeClouds();
    if (this.rigPreviewMode) {
      this.createRigLayers();
      this.unlockedThemes.forEach(id => {
        const cloud = this.lockClouds.get(id);
        if (cloud) cloud.reveal.value = 1;
      });
    }
    if (this.directionalWalkPreview) this.createDirectionalCutoutLayers();
    if (this.sceneSequenceMode) this.createSequencePortalEffects();
    if (!this.unifiedPreviewMode && !this.panoramaPreviewMode && !this.usesLongWalkPrototype && !this.remainingThemesMode && !this.feature098AMode && !this.fullWorldMode) this.refreshPathRepairs();
    this.traveler = this.add.sprite(0, 0, 'piki-idle-front').setDepth(35).setVisible(!this.rigPreviewMode || this.directionalWalkPreview);
    if (this.sceneSequenceMode) this.createPortalForeground();
    if (this.unifiedPreviewMode) this.createUnifiedBridgeForeground();
    if (this.panoramaPreviewMode) this.createPanoramaBridgeForeground();
    this.debugLayer = this.add.graphics().setDepth(50);
    if (this.sceneSequenceMode) {
      this.sceneTransitionCue = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0xffefd2, 0)
        .setOrigin(0, 0).setScrollFactor(0).setDepth(48).setVisible(false);
    }
    if (this.debugEnabled || this.routeEditEnabled || (this.rigPreviewMode && this.rigDebugEnabled)) {
      this.debugText = this.add.text(16, 104, '', { color: '#fff', backgroundColor: '#49372fcc', padding: { x: 8, y: 6 }, fontSize: '13px' }).setScrollFactor(0).setDepth(60);
      this.themeDebugLabels = this.zones.map(zone => this.add.text(0, 0, zone.label, {
        color: '#49372f',
        backgroundColor: '#fffaf0dd',
        padding: { x: 8, y: 4 },
        fontSize: '14px',
        fontStyle: 'bold',
      }).setOrigin(0.5, 0).setDepth(60));
    }

    this.leftKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT);
    this.rightKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT);
    this.aKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.A);
    this.dKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.D);
    this.input.on('pointerdown', this.handlePointer, this);
    if (this.debugEnabled || this.routeEditEnabled) {
      this.input.on('pointermove', this.handleDebugPointerMove, this);
      this.input.on('pointerup', this.endDebugDrag, this);
      this.copyRouteListener = () => void this.copyRouteCoordinates();
      window.addEventListener('pikipick:copy-phaser-route', this.copyRouteListener);
      this.downloadRouteListener = () => this.downloadRouteJson();
      window.addEventListener('pikipick:download-phaser-route', this.downloadRouteListener);
      this.adjustWidthListener = (event: Event) => {
        const delta = (event as CustomEvent<{ delta?: number }>).detail?.delta ?? 0;
        this.adjustSelectedNodeWidth(delta);
      };
      window.addEventListener('pikipick:adjust-phaser-route-width', this.adjustWidthListener);
      this.publishRouteCoordinates();
    }
    this.rewardsListener = (event: Event) => this.applyRewardSnapshot((event as CustomEvent<RewardSnapshot>).detail);
    window.addEventListener('pikipick:rewards-updated', this.rewardsListener);
    window.addEventListener('pikipick:reward-animation-updated', this.resumeUnlockWalk);
    this.applyRewardSnapshot(this.initialRewards);
    if (this.rigReviewMode) {
      this.rigControlListener = (event: Event) => this.handleRigControl(event);
      this.rigThemeListener = (event: Event) => {
        const id = (event as CustomEvent<{ id?: string }>).detail?.id;
        if (id) this.jumpToRigTheme(id);
      };
      window.addEventListener('pikipick:rig-control', this.rigControlListener);
      window.addEventListener('pikipick:rig-theme-jump', this.rigThemeListener);
      if (this.fullWorldMode) {
        try {
          const saved = JSON.parse(localStorage.getItem(this.areaStorageKey) ?? '[]') as unknown;
          if (Array.isArray(saved)) this.areaPolygons = saved.filter((p): p is WalkablePolygon =>
            typeof p?.artKey === 'string' && Array.isArray(p.points) && p.points.length >= 3 &&
            p.points.every((v: { x?: unknown; y?: unknown }) => Number.isFinite(v?.x) && Number.isFinite(v?.y)));
        } catch { this.areaPolygons = []; }
        this.areaControlListener = (event: Event) => this.handleAreaControl(event);
        window.addEventListener('pikipick:walkable-area-control', this.areaControlListener);
      }
    }
    this.events.once('shutdown', this.cleanupDebugTools, this);
    this.scale.on('resize', this.layout, this);
    this.layout();
  }

  update(_time: number, delta: number) {
    const elapsed = Math.min(40, delta) / 1000;
    if (this.portalComplete) return;
    if (this.transitioningAtSpring) {
      this.renderWorldLayers();
      if (this.sceneSequenceMode) this.renderEnvironmentalLayers(_time);
      // Keep the pose refreshed during the floor-portal burst. Once the burst
      // ends, leave sprite alpha to the existing scene-transition tweens.
      if (!this.sceneSequenceMode || this.passagePortalBurst) this.renderTraveler();
      if (this.routeOverlayEnabled) this.renderDebug();
      return;
    }
    const left = Boolean(this.leftKey?.isDown || this.aKey?.isDown);
    const right = Boolean(this.rightKey?.isDown || this.dKey?.isDown);
    const inputDirection = left === right ? 0 : left ? -1 : 1;
    const autoUnlockDirection = this.autoUnlockTravelDirection();
    const portalWasEntering = this.portalEntering;
    const previousPortalProgress = this.portalEntryProgress;
    const direction = this.portalEntering ? 0 : this.autoUnlockTargetTheme
      ? autoUnlockDirection
      : this.sceneSequenceMode && this.sequenceExitAutoWalk
        ? this.routeTravelSign
        : inputDirection || (this.sceneSequenceMode && this.entryWalkRemaining > 0 ? this.routeTravelSign : 0);
    if (this.sceneSequenceMode && inputDirection !== 0 && !this.sequenceExitAutoWalk) this.entryWalkRemaining = 0;
    const previousDistance = this.distance;
    const paused = this.rigPreviewMode && this.rigPaused;
    const simulationElapsed = paused
      ? (this.rigStepRequested ? 1 / 60 : 0)
      : elapsed;
    this.rigStepRequested = false;
    const activePortalEntry = this.sceneSequenceMode
      ? SECRET_LAND_SCENE_SEQUENCE[this.sequenceSceneIndex]?.portalEntry
      : undefined;
    if (portalWasEntering && activePortalEntry && simulationElapsed > 0) {
      this.portalEntryProgress = Math.min(
        1,
        this.portalEntryProgress + simulationElapsed * 1000 / starlightPortalEntryDuration(this.devWalkTestMode),
      );
    }
    const activeWalkSpeed = this.rigPreviewMode ? this.rigSpeed : this.walkSpeed;
    if (direction !== 0 && simulationElapsed > 0) {
      this.targetDistance = null;
      if (inputDirection !== 0 || autoUnlockDirection !== 0) this.routeTravelSign = direction < 0 ? -1 : 1;
      const autoTargetDistance = autoUnlockDirection !== 0 && this.autoUnlockTargetTheme
        ? this.autoUnlockRouteDistance(this.autoUnlockTargetTheme)
        : null;
      let proposedDistance = Math.max(0, Math.min(routeLength(this.editableRoute), this.distance + direction * activeWalkSpeed * simulationElapsed));
      if (autoTargetDistance !== null && autoUnlockDirection !== 0) {
        proposedDistance = autoUnlockDirection > 0
          ? Math.min(proposedDistance, autoTargetDistance)
          : Math.max(proposedDistance, autoTargetDistance);
      }
      const exitStartDistance = this.sequenceExitStartDistance();
      const nextDistance = clampAtTransitionStart(
        this.sceneSequenceMode && !this.sequenceExitAutoWalk && exitStartDistance !== undefined,
        direction,
        this.distance,
        proposedDistance,
        exitStartDistance ?? Number.POSITIVE_INFINITY,
      );
      this.unlockDevelopmentThemeAtDistance(nextDistance);
      if (this.canMoveTo(nextDistance)) this.distance = nextDistance;
      this.releaseLockedAttemptLatchIfMoved(previousDistance);
    } else if (!this.autoUnlockTargetTheme && this.targetDistance !== null && simulationElapsed > 0) {
      const difference = this.targetDistance - this.distance;
      this.routeTravelSign = difference < 0 ? -1 : 1;
      const step = activeWalkSpeed * simulationElapsed;
      this.unlockDevelopmentThemeAtDistance(this.distance + Math.sign(difference) * step);
      const proposedDistance = Math.abs(difference) <= step ? this.targetDistance : this.distance + Math.sign(difference) * step;
      const exitStartDistance = this.sequenceExitStartDistance();
      const nextDistance = clampAtTransitionStart(
        this.sceneSequenceMode && !this.sequenceExitAutoWalk && exitStartDistance !== undefined,
        Math.sign(difference),
        this.distance,
        proposedDistance,
        exitStartDistance ?? Number.POSITIVE_INFINITY,
      );
      if (Math.abs(difference) <= step) {
        if (this.canMoveTo(nextDistance)) this.distance = nextDistance;
        this.targetDistance = null;
      } else {
        if (this.canMoveTo(nextDistance)) this.distance = nextDistance;
        else this.targetDistance = null;
      }
    }
    if (this.sceneSequenceMode && this.entryWalkRemaining > 0 && direction === this.routeTravelSign && this.distance !== previousDistance) {
      this.entryWalkRemaining = Math.max(0, this.entryWalkRemaining - Math.abs(this.distance - previousDistance));
    }
    const movedDirection = this.distance > previousDistance ? 1 : this.distance < previousDistance ? -1 : 0;
    this.maybeStartSequenceExit(previousDistance, movedDirection);
    if (this.sceneSequenceMode && this.maybeTransitionAtSceneBoundary(previousDistance)) {
      this.renderWorldLayers();
      this.renderEnvironmentalLayers(_time);
      this.renderTraveler();
      if (this.routeOverlayEnabled) this.renderDebug();
      return;
    }
    this.finishAutoUnlockWalkIfArrived();
    if (!this.sceneSequenceMode && this.maybeTransitionAtSpring(previousDistance)) return;
    const finalSceneIndex = SECRET_LAND_SCENE_SEQUENCE.length - 1;
    const routeEnd = routeLength(this.editableRoute);
    if (
      this.sceneSequenceMode && this.sequenceSceneIndex === finalSceneIndex && !this.portalEntering &&
      movedDirection > 0 && this.distance >= routeEnd && previousDistance < routeEnd
    ) {
      this.portalEntering = true;
      this.portalEntryProgress = 0;
      this.targetDistance = null;
      this.routeTravelSign = 1;
      this.facing = 'left';
      this.entryWalkRemaining = 0;
    }
    const portalProgressDistance = this.portalEntering && activePortalEntry
      ? Math.hypot(activePortalEntry.end.x - activePortalEntry.start.x, activePortalEntry.end.y - activePortalEntry.start.y) * Math.max(0, this.portalEntryProgress - previousPortalProgress)
      : 0;
    const routeProgressDistance = Math.abs(this.distance - previousDistance);
    this.rigMoving = routeProgressDistance > 0 || portalProgressDistance > 0;
    if (this.rigMoving) this.walkedDistance += routeProgressDistance + portalProgressDistance;
    this.updateCamera(Math.min(40, delta));
    if (this.rigMoving && this.rigPreviewMode) {
      if (this.directionalWalkPreview) this.updateFourWayFacingFromRoute();
      else this.updateFacingFromRoute();
      const portalPose = this.portalEntering && activePortalEntry ? starlightPortalEntryPose(this.portalEntryProgress) : undefined;
      const routePoint = pointAtDistance(this.editableRoute, this.distance);
      const point = portalPose ? { ...routePoint, ...portalPose.point } : routePoint;
      const characterScale = this.rigProjectedScale(point, this.distance) * (portalPose?.scale ?? 1);
      const cycleDistance = RIG_STRIDE_ARTBOARD_PX * characterScale / Math.max(this.viewportScale, 0.001);
      this.rigWalkCycle += (routeProgressDistance + portalProgressDistance) / Math.max(cycleDistance, 0.001);
    }
    this.renderWorldLayers();
    this.renderEnvironmentalLayers(_time);
    this.renderThemeClouds(_time);
    this.renderTraveler();
    if (this.portalEntering && this.portalEntryProgress >= 1) {
      this.portalComplete = true;
      this.targetDistance = null;
    }
    const currentPoint = pointAtDistance(this.editableRoute, this.distance);
    // Theme discovery must occur at the visible themed artwork, not at the
    // beginning of the wider logical connector band.
    const theme = this.zones.find(zone => currentPoint.x >= zone.entryX && currentPoint.x <= zone.endX);
    if (theme && theme.id !== this.lastThemeId) {
      this.lastThemeId = theme.id;
      window.dispatchEvent(new CustomEvent('pikipick:phaser-theme-changed', {
        detail: {
          id: theme.id, label: theme.label, autoWalk: this.autoUnlockTargetTheme === theme.id,
          // The spawn point may already be inside sprout's logical band.
          // A queued walk owns discovery until the visible destination is reached.
          canDiscover: this.unlockedThemes.has(theme.id) && !this.discoveredThemeIds.has(theme.id)
            && !this.autoUnlockQueue.includes(theme.id),
        },
      }));
    }
    if (this.routeOverlayEnabled) this.renderDebug();
  }

  private createRigLayers() {
    this.rigLayers = rigLayers.flatMap(([name, config]) => {
      const key = `piki-rig-${name}`;
      if (!this.textures.exists(key)) return [];
      const sprite = this.add.image(0, 0, key)
        .setOrigin(config.pivot[0] / RIG_ARTBOARD_SIZE, config.pivot[1] / RIG_ARTBOARD_SIZE)
        .setDepth(35 + config.drawOrder / 100)
        .setVisible(false);
      return [{ name, config, sprite }];
    });
  }

  private createDirectionalCutoutLayers() {
    const createSet = (direction: 'front' | 'back', leftPivot: readonly [number, number], rightPivot: readonly [number, number]): DirectionalCutoutSet => ({
      leftLeg: this.add.image(0, 0, `piki-direction-${direction}-left-leg`).setOrigin(leftPivot[0] / 1254, leftPivot[1] / 1254).setDepth(33).setVisible(false),
      rightLeg: this.add.image(0, 0, `piki-direction-${direction}-right-leg`).setOrigin(rightPivot[0] / 1254, rightPivot[1] / 1254).setDepth(34).setVisible(false),
      body: this.add.image(0, 0, `piki-direction-${direction}-body`).setOrigin(0, 0).setDepth(35).setVisible(false),
      leftPivot,
      rightPivot,
    });
    this.directionalCutouts = {
      front: createSet('front', [542.42, 1104.54], [697.56, 1104.54]),
      back: createSet('back', [548.99, 1032.22], [710.87, 1032.22]),
    };
  }

  private transitionTravelerSprites() {
    return [
      ...(this.traveler ? [this.traveler] : []),
      ...(this.directionalCutouts ? Object.values(this.directionalCutouts).flatMap(set => [set.leftLeg, set.rightLeg, set.body]) : []),
      ...this.rigLayers.map(layer => layer.sprite),
    ];
  }

  private createPortalForeground() {
    if (!this.sceneSequenceMode || !this.textures.exists('sequence-starlight-portal-foreground')) return;
    // This is the already-approved palace cutout, aligned 1:1 with its source
    // image. It sits above all V3 body parts, matching the legacy scene order.
    this.portalForeground = this.add.image(0, 0, 'sequence-starlight-portal-foreground')
      .setOrigin(0, 0)
      .setDepth(42)
      .setVisible(false);
  }

  private createSequencePortalEffects() {
    // Reuse the scene's Graphics-based environmental effect layer. These
    // floor marks are screen-projected from existing route endpoints only.
    this.environmentEffectLayer = this.add.graphics().setDepth(34);
  }

  private handleRigControl(event: Event) {
    const detail = (event as CustomEvent<{
      speed?: number;
      paused?: boolean;
      step?: boolean;
      reset?: boolean;
      debug?: boolean;
      debugText?: boolean;
      reviewUi?: boolean;
      springForeground?: 'auto' | 'show' | 'hide';
      layers?: Partial<RigDebugLayers>;
    }>).detail;
    if (!detail) return;
    if (RIG_REVIEW_SPEEDS.includes(detail.speed as (typeof RIG_REVIEW_SPEEDS)[number])) {
      this.rigSpeed = detail.speed as number;
    }
    if (typeof detail.paused === 'boolean') this.rigPaused = detail.paused;
    if (typeof detail.debugText === 'boolean') this.rigDebugTextVisible = detail.debugText;
    if (typeof detail.reviewUi === 'boolean') this.rigReviewUiVisible = detail.reviewUi;
    if (detail.springForeground === 'auto' || detail.springForeground === 'show' || detail.springForeground === 'hide') {
      this.springForegroundMode = detail.springForeground;
      this.renderWorldLayers();
    }
    if (typeof detail.debugText === 'boolean' || typeof detail.reviewUi === 'boolean') this.renderDebug();
    if (detail.layers) {
      this.rigDebugLayers = { ...this.rigDebugLayers, ...detail.layers };
      this.renderDebug();
    }
    if (detail.step) {
      this.rigPaused = true;
      this.rigStepRequested = true;
    }
    if (detail.reset) {
      this.sproutRevealProgress = 0;
      if (this.sceneSequenceMode) this.activateSequenceScene(0, 0, 1);
      else this.distance = 0;
      this.targetDistance = null;
      this.walkedDistance = 0;
      this.rigMoving = false;
      this.facing = 'right';
    }
    if (typeof detail.debug === 'boolean') {
      this.rigDebugEnabled = detail.debug;
      this.routeOverlayEnabled = this.debugEnabled || this.routeEditEnabled || detail.debug;
      this.renderDebug();
    }
  }

  private jumpToRigTheme(themeId: string) {
    if (!this.rigReviewMode) return;
    if (this.sceneSequenceMode) {
      const target = findSceneForTheme(themeId);
      if (!target) return;
      const nextRoute = target.scene.route.map(point => ({ ...point }));
      const anchorDistance = routeDistanceAtX(nextRoute, target.zone.anchorX);
      const exitStart = target.scene.transitionPath
        ? routeDistanceAtNode(nextRoute, target.scene.transitionPath.startNode)
        : Number.POSITIVE_INFINITY;
      const destination = target.zone.id === 'spring' && anchorDistance >= exitStart ? exitStart : anchorDistance;
      if (target.sceneIndex !== this.sequenceSceneIndex) this.activateSequenceScene(target.sceneIndex, destination, 1);
      else {
        this.distance = destination;
        this.targetDistance = null;
        this.walkedDistance = 0;
        this.rigMoving = false;
        this.facing = 'right';
        this.portalEntering = false;
        this.portalEntryProgress = 0;
        this.portalComplete = false;
        this.passagePortalBurst = undefined;
        this.sequenceExitAutoWalk = Number.isFinite(exitStart) && destination >= exitStart - 0.01 && destination < routeLength(nextRoute);
        this.entryWalkRemaining = 0;
      }
      this.unlockedThemes = new Set(SECRET_LAND_SCENE_SEQUENCE.flatMap(scene => scene.zones.map(zone => zone.id)));
      this.updateCamera(16.7, true);
      this.renderWorldLayers();
      this.renderTraveler();
      if (this.routeOverlayEnabled) this.renderDebug();
      return;
    }
    const zone = this.zones.find(item => item.id === themeId);
    if (!zone) return;
    const destination = routeDistanceAtX(this.editableRoute, zone.anchorX);
    if (this.fullWorldMode && !this.hasOpaqueSurface(pointAtDistance(this.editableRoute, destination))) {
      this.warnInvalidSurface();
      return;
    }
    this.unlockedThemes = new Set(this.zones.map(item => item.id));
    this.distance = destination;
    this.targetDistance = null;
    this.walkedDistance = 0;
    this.rigMoving = false;
    this.facing = 'right';
    this.updateCamera(16.7, true);
    this.renderWorldLayers();
    this.renderThemeClouds();
    this.renderTraveler();
    if (this.routeOverlayEnabled) this.renderDebug();
  }

  private routeAngleAtDistance(distance: number) {
    const total = routeLength(this.editableRoute);
    const before = pointAtDistance(this.editableRoute, Math.max(0, distance - 2));
    const after = pointAtDistance(this.editableRoute, Math.min(total, distance + 2));
    return Math.atan2(after.y - before.y, after.x - before.x);
  }

  private updateFacingFromRoute() {
    const sample = 4;
    const total = routeLength(this.editableRoute);
    const from = pointAtDistance(this.editableRoute, Math.max(0, Math.min(total, this.distance - this.routeTravelSign * sample)));
    const to = pointAtDistance(this.editableRoute, Math.max(0, Math.min(total, this.distance + this.routeTravelSign * sample)));
    const dx = to.x - from.x;
    if (Math.abs(dx) > 0.25) this.facing = dx < 0 ? 'left' : 'right';
  }

  private updateFourWayFacingFromRoute() {
    const sample = 8;
    const total = routeLength(this.editableRoute);
    const from = pointAtDistance(this.editableRoute, Phaser.Math.Clamp(this.distance - this.routeTravelSign * sample, 0, total));
    const to = pointAtDistance(this.editableRoute, Phaser.Math.Clamp(this.distance + this.routeTravelSign * sample, 0, total));
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const currentlyVertical = this.walkDirection === 'front' || this.walkDirection === 'back';
    if (currentlyVertical ? absX > absY * 1.25 : absY > absX * 1.25) {
      this.walkDirection = absX > absY
        ? (dx < 0 ? 'left' : 'right')
        : (dy < 0 ? 'back' : 'front');
    }
    this.facing = this.walkDirection === 'left' ? 'left' : 'right';
  }

  private rigCharacterScale(point: Point, distance: number) {
    if (this.longWalkExtendedMode || (this.fullWorldMode && (this.sceneSequenceMode ? this.sequenceSceneIndex === 0 : point.x <= LONG_WALK_EXTENDED_WIDTH))) {
      const depthScale = rigPerspective(point.y / (LONG_WALK_EXTENDED_HEIGHT / 724), routeWidthAtDistance(this.editableRoute, distance)).size;
      const sproutSequenceScale = this.sceneSequenceMode && this.sequenceSceneIndex === 0
        ? LONG_WALK_SPROUT_CHARACTER_SCALE_MULTIPLIER
        : 1;
      return RIG_SCREEN_SCALE * depthScale * sproutSequenceScale;
    }
    const depthRatio = Phaser.Math.Clamp((point.y / (LONG_WALK_EXTENDED_HEIGHT / 724) - 350) / 220, 0, 1);
    return RIG_SCREEN_SCALE * (LONG_WALK_FAR_CHARACTER_SCALE + depthRatio * (1 - LONG_WALK_FAR_CHARACTER_SCALE));
  }

  /** Project the sprout rig with the same camera transform as its background. */
  private rigProjectedScale(point: Point, distance: number) {
    const worldScale = this.rigCharacterScale(point, distance);
    return this.sceneSequenceMode && this.sequenceSceneIndex === 0
      ? worldScale * this.viewportScale
      : worldScale;
  }

  private renderRigTraveler() {
    if (!this.rigLayers.length) return;
    const facing = this.facing === 'left' ? -1 : 1;
    const routeSample = sampleAtDistance(this.editableRoute, this.distance);
    const portalEntry = this.sceneSequenceMode
      ? SECRET_LAND_SCENE_SEQUENCE[this.sequenceSceneIndex]?.portalEntry
      : undefined;
    const portalPose = this.portalEntering && portalEntry
      ? starlightPortalEntryPose(this.portalEntryProgress)
      : undefined;
    const routePoint = portalPose ? { ...routeSample, ...portalPose.point } : routeSample;
    const baseline = this.worldToScreen(routePoint);
    // The source painting shows a narrow rear forest path opening into a
    // wider foreground road. Scale the rig from the painted route depth, not
    // from the viewport, so the feet remain anchored while the character
    // grows gradually as it reaches the foreground.
    const characterScale = this.rigProjectedScale(routePoint, this.distance) * (portalPose?.scale ?? 1);
    const characterAlpha = portalPose?.alpha ?? 1;
    this.rigDisplayScale = characterScale / RIG_SCREEN_SCALE;
    const body = rigRegistration.layers.body.pivot;
    // Keep the last evaluated pose visible while a reviewer pauses or steps.
    const moving = this.rigMoving || (this.rigPaused && this.rigWalkCycle !== 0);
    if (import.meta.env.DEV) {
      this.game.canvas.dataset.walkState = JSON.stringify({
        sceneIndex: this.sequenceSceneIndex,
        distance: this.distance,
        cameraX: this.cameraX,
        cameraY: this.cameraY,
        screenX: baseline.x,
        screenY: baseline.y,
        moving,
        dDown: Boolean(this.dKey?.isDown),
        rightDown: Boolean(this.rightKey?.isDown),
        aDown: Boolean(this.aKey?.isDown),
        routeTravelSign: this.routeTravelSign,
        portalEntering: this.portalEntering,
        transitioning: this.transitioningAtSpring,
        inputReady: Boolean(this.input.keyboard),
      });
    }
    const cycle = this.rigWalkCycle;
    const draw = (name: string, x: number, y: number, rotation = 0) => {
      const layer = this.rigLayers.find(item => item.name === name);
      if (!layer) return;
      layer.sprite
        .setVisible(true)
        .setPosition(
          baseline.x + facing * (x - body[0]) * characterScale,
          baseline.y + (y - RIG_BASELINE_Y) * characterScale,
        )
        .setScale(facing * characterScale, characterScale)
        .setAlpha(characterAlpha)
        .setRotation(facing * rotation);
    };

    this.rigLayers.forEach(layer => draw(layer.name, layer.config.pivot[0], layer.config.pivot[1]));
    this.rigContacts = [];
    this.rigMaxError = 0;
    this.rigRootOffset = 0;
    if (!moving) return;

    const legs = (['near', 'far'] as const).map(side => {
      const thigh = rigRegistration.layers[`${side}-thigh`];
      const shin = rigRegistration.layers[`${side}-shin`];
      const boot = rigRegistration.layers[`${side}-boot`];
      const phase = (cycle + (side === 'near' ? 0 : 0.5)) % 1;
      const advanceArt = phase < 0.6
        ? (0.3 - phase) * RIG_STRIDE_ARTBOARD_PX
        : (-0.3 + ((phase - 0.6) / 0.4) * 0.6) * RIG_STRIDE_ARTBOARD_PX;
      const portalAngle = portalEntry
        ? Math.atan2(portalEntry.end.y - portalEntry.start.y, portalEntry.end.x - portalEntry.start.x)
        : 0;
      const routeAngleAtRoot = portalPose ? portalAngle : this.routeAngleAtDistance(this.distance);
      const travelDirection = this.routeTravelSign;
      const tangentX = Math.cos(routeAngleAtRoot) * travelDirection;
      const tangentY = Math.sin(routeAngleAtRoot) * travelDirection;
      const localFootX = facing * (boot.end[0] - body[0]) * characterScale;
      const localFootY = (boot.end[1] - RIG_BASELINE_Y) * characterScale;
      const neutralAlongRoute = (localFootX * tangentX + localFootY * tangentY) / Math.max(this.viewportScale, 0.001);
      const gaitAdvanceWorld = travelDirection * advanceArt * characterScale / Math.max(this.viewportScale, 0.001);
      const contactDistance = Math.max(0, Math.min(routeLength(this.editableRoute), this.distance + neutralAlongRoute + gaitAdvanceWorld));
      const portalContactProgress = portalEntry
        ? Phaser.Math.Clamp(this.portalEntryProgress + (neutralAlongRoute + gaitAdvanceWorld) / Math.max(1, Math.hypot(portalEntry.end.x - portalEntry.start.x, portalEntry.end.y - portalEntry.start.y)), 0, 1)
        : 0;
      const contact = portalPose && portalEntry
        ? {
          x: Phaser.Math.Linear(portalEntry.start.x, portalEntry.end.x, portalContactProgress),
          y: Phaser.Math.Linear(portalEntry.start.y, portalEntry.end.y, portalContactProgress),
        }
        : pointAtDistance(this.editableRoute, contactDistance);
      const contactScreen = this.worldToScreen(contact);
      const lift = phase < 0.6 ? 0 : Math.sin(Math.PI * (phase - 0.6) / 0.4) * 38;
      const boardContact = worldToRig(contact, routePoint, this.viewportScale, characterScale, facing, { x: body[0], y: RIG_BASELINE_Y });
      const contactBoardX = boardContact.x;
      const contactBoardY = boardContact.y - lift;
      // A bend in the painted forest trail is not a physical ground slope.
      // Keep the existing bridge behavior until its surface slope is measured.
      const angle = portalPose
        ? portalAngle
        : this.sceneSequenceMode
        ? (this.sequenceSceneIndex === 1 ? this.routeAngleAtDistance(contactDistance) + (travelDirection < 0 ? Math.PI : 0) : 0)
        : (this.longWalkExtendedMode || (this.fullWorldMode && contact.x <= LONG_WALK_EXTENDED_WIDTH))
          ? 0
          : this.routeAngleAtDistance(contactDistance) + (travelDirection < 0 ? Math.PI : 0);
      const soleDx = boot.end[0] - boot.pivot[0];
      const soleDy = boot.end[1] - boot.pivot[1];
      const ankleTarget = {
        x: contactBoardX - (soleDx * Math.cos(angle) - soleDy * Math.sin(angle)),
        y: contactBoardY - (soleDx * Math.sin(angle) + soleDy * Math.cos(angle)),
      };
      const hip = { x: thigh.pivot[0], y: thigh.pivot[1] };
      const upperLength = Math.hypot(shin.pivot[0] - hip.x, shin.pivot[1] - hip.y);
      const lowerLength = Math.hypot(boot.pivot[0] - shin.pivot[0], boot.pivot[1] - shin.pivot[1]);
      return { side, thigh, shin, boot, phase, hip, upperLength, lowerLength, ankleTarget, angle, contactScreen, support: phase < 0.6 };
    });

    const adjustment = minimalHipOffset(
      legs.filter(leg => leg.support).map(leg => ({ hip: leg.hip, target: leg.ankleTarget, reach: leg.upperLength + leg.lowerLength - 0.01 })),
      110,
    );
    this.rigRootOffset = adjustment.offset;
    this.rigLayers.forEach(layer => draw(layer.name, layer.config.pivot[0], layer.config.pivot[1] + this.rigRootOffset));
    legs.forEach(({ side, thigh, shin, boot, hip, upperLength, lowerLength, ankleTarget, angle, contactScreen, support }) => {
      hip.y += this.rigRootOffset;
      const solved = solveTwoBone(hip, ankleTarget, upperLength, lowerLength, side === 'near' ? -1 : 1);
      this.rigMaxError = Math.max(this.rigMaxError, solved.error * characterScale);
      const thighRotation = Math.atan2(solved.knee.y - hip.y, solved.knee.x - hip.x) - Math.atan2(shin.pivot[1] - thigh.pivot[1], shin.pivot[0] - thigh.pivot[0]);
      const shinRotation = Math.atan2(solved.ankle.y - solved.knee.y, solved.ankle.x - solved.knee.x) - Math.atan2(boot.pivot[1] - shin.pivot[1], boot.pivot[0] - shin.pivot[0]);
      draw(`${side}-thigh`, hip.x, hip.y, thighRotation);
      draw(`${side}-shin`, solved.knee.x, solved.knee.y, shinRotation);
      draw(`${side}-boot`, solved.ankle.x, solved.ankle.y, angle);
      const arm = rigRegistration.layers[`${side}-upper-arm`];
      const paw = rigRegistration.layers[`${side}-forearm-paw`];
      const armRotation = Math.sin(cycle * Math.PI * 2) * (side === 'near' ? 0.18 : -0.18);
      draw(`${side}-upper-arm`, arm.pivot[0], arm.pivot[1] + this.rigRootOffset, armRotation);
      const pawDx = paw.pivot[0] - arm.pivot[0];
      const pawDy = paw.pivot[1] - arm.pivot[1];
      draw(
        `${side}-forearm-paw`,
        arm.pivot[0] + pawDx * Math.cos(armRotation) - pawDy * Math.sin(armRotation),
        arm.pivot[1] + this.rigRootOffset + pawDx * Math.sin(armRotation) + pawDy * Math.cos(armRotation),
        armRotation,
      );
      const ankleScreen = {
        x: baseline.x + facing * (solved.ankle.x - body[0]) * characterScale,
        y: baseline.y + (solved.ankle.y - RIG_BASELINE_Y) * characterScale,
      };
      const sole = rigSoleScreenSegment(ankleScreen, boot.pivot, boot.solePixelMeasurement.bottomFourRowsXRange,
        boot.solePixelMeasurement.bottomY, characterScale, facing, angle);
      let soleArea: RigContactDebug['soleArea'] = 'inside';
      for (let sample = 0; sample <= 8; sample++) {
        const ratio = sample / 8;
        const world = this.screenToWorld(sole[0].x + (sole[1].x - sole[0].x) * ratio, sole[0].y + (sole[1].y - sole[0].y) * ratio);
        const art = (this.fullWorldMode || this.longWalkExtendedMode) ? this.areaProjectionAt(world) : undefined;
        const status = art ? walkableStatus(world, art, this.effectiveWalkablePolygons()) : 'unknown';
        if (status === 'outside') { soleArea = 'outside'; break; }
        if (status === 'unknown') soleArea = 'unknown';
      }
      this.rigContacts.push({
        side,
        target: contactScreen,
        ankle: ankleScreen,
        sole,
        soleArea,
        support,
      });
    });
  }

  // Only derived runtime textures receive fades; source files and the walking surface stay intact.
  private refreshPathRepairs() {
    this.worldLayers = this.worldLayers.filter(layer => {
      if (!layer.art.key.startsWith('path-repair-')) return true;
      layer.image.destroy();
      this.textures.remove(layer.art.key);
      return false;
    });
    const source = this.textures.get('repair-soil-source').getSourceImage() as HTMLImageElement;
    const samples = routeSamples(this.editableRoute);
    for (const repair of PATH_REPAIRS) {
      const route = samples.filter(point => point.x >= repair.fromX - 40 && point.x <= repair.toX + 40);
      if (!route.length) continue;
      const top = Math.floor(Math.min(...route.map(point => point.y)) - repair.width);
      const height = Math.ceil(Math.max(...route.map(point => point.y)) - top + repair.width);
      const width = repair.toX - repair.fromX;
      const key = `path-repair-${repair.key}`;
      const texture = this.textures.createCanvas(key, width, height);
      if (!texture) continue;
      const context = texture.getContext();
      let index = 1;
      for (let x = 0; x < width; x += 2) {
        const worldX = repair.fromX + x;
        while (index < samples.length - 1 && samples[index].x < worldX) index += 1;
        const before = samples[index - 1];
        const after = samples[index];
        const ratio = Math.max(0, Math.min(1, (worldX - before.x) / (after.x - before.x || 1)));
        const centerY = before.y + (after.y - before.y) * ratio - top;
        // The sprout exit samples only the clear soil center; its grassy verges
        // are deliberately omitted so they cannot cover the hill's foreground.
        const sourceY = repair.key === 'sprout-exit' ? 325 : 236;
        const sourceHeight = repair.key === 'sprout-exit' ? 70 : 232;
        const sourceX = (worldX * 1.5) % (source.width - 4);
        context.filter = repair.key === 'gate-arrival' ? 'brightness(.78) saturate(.65)' : 'none';
        context.drawImage(source, sourceX, sourceY, 4, sourceHeight, x, centerY - repair.width / 2, 2, repair.width);
        context.filter = 'none';
        context.save();
        context.beginPath(); context.rect(x, 0, 2, height); context.clip();
        context.globalCompositeOperation = 'destination-in';
        const edge = context.createLinearGradient(0, centerY - repair.width / 2, 0, centerY + repair.width / 2);
        edge.addColorStop(0, '#0000'); edge.addColorStop(.12, '#000');
        edge.addColorStop(.88, '#000'); edge.addColorStop(1, '#0000');
        context.fillStyle = edge;
        context.fillRect(x, 0, 2, height);
        context.restore();
      }
      context.globalCompositeOperation = 'destination-in';
      const ends = context.createLinearGradient(0, 0, width, 0);
      ends.addColorStop(0, '#0000'); ends.addColorStop(Math.min(.2, 85 / width), '#000');
      ends.addColorStop(1 - Math.min(.2, 85 / width), '#000'); ends.addColorStop(1, '#0000');
      context.fillStyle = ends; context.fillRect(0, 0, width, height);
      context.globalCompositeOperation = 'source-over'; texture.refresh();
      const art: WorldArt = { key, src: approachPath, x: repair.fromX, y: top, width, height, depth: repair.depth };
      this.worldLayers.push({ art, image: this.add.image(art.x, art.y, key).setOrigin(0, 0).setDepth(art.depth) });
    }
  }

  private terrainTextureKey(art: WorldArt) {
    const high = art.highResolution;
    const supported = Boolean(high && this.highResolutionRequested && this.supportsTextureSize(Math.max(high.width, high.height)));
    const loaded = Boolean(high && supported && this.textures.exists(high.key));
    const uploaded = Boolean(high && loaded && this.textureUploadSucceeded(high.key));
    const renderKey = high && canUseHighResolutionTexture(this.highResolutionRequested, supported, loaded, uploaded) ? high.key : art.key;
    if (!art.fade) return renderKey;
    const source = this.textures.get(renderKey).getSourceImage() as HTMLImageElement;
    const key = `${art.key}-edgefade`;
    const texture = this.textures.createCanvas(key, source.width, source.height);
    if (!texture) return renderKey;
    const context = texture.getContext();
    context.drawImage(source, 0, 0);
    context.globalCompositeOperation = 'destination-in';
    for (const [side, worldSize] of Object.entries(art.fade)) {
      const horizontal = side === 'left' || side === 'right';
      const extent = horizontal ? source.width : source.height;
      const size = worldSize * extent / (horizontal ? art.width : art.height);
      const start = side === 'left' || side === 'top';
      const gradient = horizontal
        ? context.createLinearGradient(start ? 0 : extent - size, 0, start ? size : extent, 0)
        : context.createLinearGradient(0, start ? 0 : extent - size, 0, start ? size : extent);
      gradient.addColorStop(0, start ? '#0000' : '#000');
      gradient.addColorStop(1, start ? '#000' : '#0000');
      context.fillStyle = gradient;
      context.fillRect(0, 0, source.width, source.height);
    }
    context.globalCompositeOperation = 'source-over';
    texture.refresh();
    return key;
  }

  private supportsTextureSize(size: number) {
    const renderer = this.game.renderer as unknown as { gl?: WebGLRenderingContext };
    if (!renderer.gl || renderer.gl.isContextLost()) return false;
    try {
      return Number(renderer.gl.getParameter(renderer.gl.MAX_TEXTURE_SIZE)) >= size;
    } catch {
      return false;
    }
  }

  /** Render the original first; an optional review texture can never block scene creation. */
  private loadHighResolutionForReview(art: WorldArt) {
    const high = art.highResolution;
    if (!this.highResolutionRequested || !high || !this.supportsTextureSize(Math.max(high.width, high.height))) return;
    const image = new Image();
    image.onload = () => {
      if (!this.sys.isActive() || image.naturalWidth !== high.width || image.naturalHeight !== high.height || !this.supportsTextureSize(Math.max(high.width, high.height))) return;
      try {
        if (!this.textures.exists(high.key)) this.textures.addImage(high.key, image);
        if (!this.textureUploadSucceeded(high.key)) {
          if (this.textures.exists(high.key)) this.textures.remove(high.key);
          return;
        }
        const layer = this.worldLayers.find(item => item.art.key === art.key);
        if (layer) {
          layer.image.setTexture(high.key);
          this.renderWorldLayers();
        }
      } catch {
        // Original texture remains in use on decode, allocation or upload failure.
        if (this.textures.exists(high.key)) this.textures.remove(high.key);
      }
    };
    image.onerror = () => { /* Keep the original texture. */ };
    image.src = high.src;
  }

  private textureUploadSucceeded(key: string) {
    const gl = (this.game.renderer as unknown as { gl?: WebGLRenderingContext }).gl;
    if (!gl || gl.isContextLost()) return false;
    try {
      const source = this.textures.get(key).source[0] as unknown as { glTexture?: { webGLTexture?: WebGLTexture | null } };
      const texture = source.glTexture?.webGLTexture;
      return Boolean(texture && gl.isTexture(texture) && gl.getError() === gl.NO_ERROR);
    } catch {
      return false;
    }
  }

  /**
   * Development-only A transition experiment.  The route and camera remain
   * unchanged; existing transparent foreground/path artwork is placed above
   * the two distant panels so the scene can be evaluated without joining or
   * crossfading their source pixels.  It is never created in the normal world.
   */
  private createAOcclusionLayers() {
    const connector = UNIFIED_PREVIEW_PANELS.find(panel => panel.key === 'unified-transition-1');
    if (!connector) return;
    const layers: WorldArt[] = [
      {
        key: 'a-occlusion-foreground',
        src: sproutPathForegroundCluster,
        x: connector.x - 260,
        y: 430,
        width: 2460,
        height: 820,
        depth: 12,
      },
      {
        key: 'a-occlusion-path-strip',
        src: sproutSpringPathStrip,
        x: connector.x - 180,
        y: 500,
        width: 2280,
        height: 760,
        depth: 13,
      },
    ];
    this.aOcclusionLayers = layers.map(art => ({
      art,
      image: this.add.image(art.x, art.y, art.key).setOrigin(0, 0).setDepth(art.depth),
    }));
  }

  /**
   * Development-only single-panel replacement for the x=0 junction.  The
   * original approach and approved sprout images remain in the world, but
   * this opaque panel owns the broad -900..900 junction area so the two source
   * PNGs never meet at x=0 in this experiment.
   */
  private createX0IntegratedLayer() {
    const art: WorldArt = {
      key: 'x0-integrated-panel',
      src: '/src/assets/secret-land/phaser-world-v1/continuity-v3/sprout-x0-integrated-junction-v1.png',
      x: X0_INTEGRATED_PANEL_X,
      y: 0,
      width: X0_INTEGRATED_PANEL_WIDTH,
      height: X0_INTEGRATED_PANEL_HEIGHT,
      depth: 5,
    };
    this.x0IntegratedLayer = {
      art,
      image: this.add.image(art.x, art.y, art.key).setOrigin(0, 0).setDepth(art.depth),
    };
  }

  private createUnifiedBridgeForeground() {
    const panel = UNIFIED_PREVIEW_PANELS.find(item => item.key === 'unified-bridge');
    if (!panel) return;
    const texture = this.textures.createCanvas('unified-bridge-foreground', panel.imageWidth, panel.imageHeight);
    if (!texture) return;
    const ctx = texture.getContext();
    ctx.beginPath();
    ctx.moveTo(960,472);
    [[980,467],[1000,455],[1030,446],[1100,410],[1200,383],[1300,379],
      [1400,390],[1500,416],[1550,438],[1585,448],[1610,448],[1610,800],[960,800]]
      .forEach(([x,y]) => ctx.lineTo(x,y));
    ctx.closePath();
    ctx.moveTo(1029,443); ctx.ellipse(1009,443,20,20,0,0,Math.PI*2);
    ctx.moveTo(1605,416); ctx.ellipse(1584,416,21,21,0,0,Math.PI*2);
    ctx.save(); ctx.clip();
    ctx.drawImage(this.textures.get(panel.key).getSourceImage() as CanvasImageSource,0,0);
    ctx.restore(); texture.refresh();
    const art: WorldArt = { ...panel, key:'unified-bridge-foreground', depth:36 };
    this.worldLayers.push({ art, image:this.add.image(art.x,art.y,art.key).setOrigin(0,0).setDepth(art.depth) });
  }

  /**
   * The continuous preview is one opaque canvas.  Keep the painted front rim
   * of its rainbow bridge above Piki without reusing any of the legacy bridge
   * panels.  The crop is deliberately restricted to the lower arch/rim; the
   * deck stays beneath Piki so their feet remain readable on the walkway.
   */
  private createPanoramaBridgeForeground() {
    const texture = this.textures.createCanvas('continuous-panorama-bridge-foreground', 2172, 724);
    if (!texture) return;
    const ctx = texture.getContext();
    ctx.beginPath();
    ctx.moveTo(1120, 452);
    [[1145, 445], [1180, 424], [1220, 407], [1260, 398], [1300, 400], [1340, 414], [1380, 433], [1425, 456], [1472, 462], [1472, 724], [1120, 724]]
      .forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.closePath();
    ctx.save();
    ctx.clip();
    ctx.drawImage(this.textures.get(PANORAMA_PREVIEW_ART.key).getSourceImage() as CanvasImageSource, 0, 0);
    ctx.restore();
    texture.refresh();
    const art: WorldArt = { ...PANORAMA_PREVIEW_ART, key: 'continuous-panorama-bridge-foreground', depth: 36 };
    this.worldLayers.push({ art, image: this.add.image(art.x, art.y, art.key).setOrigin(0, 0).setDepth(art.depth) });
  }

  /**
   * Derive the Magic Spring exit cover from the same approved painting. This
   * keeps the flowers and rocks pixel-aligned with the background while
   * allowing them to occlude the V3 rig at the marked exit.
   */
  private createLongWalkSpringForeground() {
    const sourceTexture = this.textures.get(LONG_WALK_EXTENDED_ART.key);
    const texture = this.textures.createCanvas('long-walk-spring-foreground', LONG_WALK_EXTENDED_WIDTH, LONG_WALK_EXTENDED_HEIGHT);
    if (!sourceTexture || !texture) return;
    const context = texture.getContext();
    const source = sourceTexture.getSourceImage() as CanvasImageSource;
    const scale = LONG_WALK_EXTENDED_ART.width / 2172;
    // Keep this depth layer on the painted rock/flower cluster above the
    // trail. The lower road remains behind the character, so Piki is occluded
    // by scenery instead of appearing to sink into the path.
    const polygon: Array<[number, number]> = [
      [1744, 376], [1752, 361], [1766, 350], [1784, 345],
      [1804, 350], [1817, 363], [1824, 382], [1818, 399],
      [1804, 406], [1784, 409], [1766, 405], [1753, 398],
      [1744, 388],
    ];
    context.save();
    context.beginPath();
    polygon.forEach(([x, y], index) => {
      const drawX = x * scale;
      const drawY = y * scale;
      if (index === 0) context.moveTo(drawX, drawY); else context.lineTo(drawX, drawY);
    });
    context.closePath();
    context.clip();
    context.drawImage(source, 0, 0, LONG_WALK_EXTENDED_WIDTH, LONG_WALK_EXTENDED_HEIGHT);
    context.restore();
    texture.refresh();
    const art: WorldArt = {
      key: 'long-walk-spring-foreground',
      src: LONG_WALK_EXTENDED_ART.src,
      x: 0,
      y: 0,
      width: LONG_WALK_EXTENDED_WIDTH,
      height: LONG_WALK_EXTENDED_HEIGHT,
      depth: 36,
    };
    this.worldLayers.push({ art, image: this.add.image(art.x, art.y, art.key).setOrigin(0, 0).setDepth(art.depth) });
  }

  private sequenceScenePointIsOpaque(scene: SecretLandSceneData, point: Point) {
    try {
      const image = this.textures.get(scene.art.key).getSourceImage() as HTMLImageElement;
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth || image.width;
      canvas.height = image.naturalHeight || image.height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return false;
      context.drawImage(image, 0, 0);
      const nativeX = Math.floor((point.x - scene.art.x) * canvas.width / scene.art.width);
      const nativeY = Math.floor((point.y - scene.art.y) * canvas.height / scene.art.height);
      if (nativeX < 0 || nativeY < 0 || nativeX >= canvas.width || nativeY >= canvas.height) return false;
      return context.getImageData(nativeX, nativeY, 1, 1).data[3] >= 192;
    } catch {
      return false;
    }
  }

  private activateSequenceScene(sceneIndex: number, distance: number, direction: -1 | 1) {
    const scene = SECRET_LAND_SCENE_SEQUENCE[sceneIndex];
    if (!scene) return false;
    this.sequenceSceneIndex = sceneIndex;
    this.sequenceExitAutoWalk = false;
    this.portalEntering = false;
    this.portalEntryProgress = 0;
    this.portalComplete = false;
    this.passagePortalBurst = undefined;
    this.activeSequenceArt = scene.art;
    this.worldWidth = scene.worldWidth;
    this.activeWorldHeight = scene.worldHeight;
    this.zones = scene.zones;
    this.editableRoute = scene.route.map(point => ({ ...point }));
    this.distance = Math.max(0, Math.min(routeLength(this.editableRoute), distance));
    this.targetDistance = null;
    this.routeTravelSign = direction;
    const exitStartDistance = scene.transitionPath ? routeDistanceAtNode(this.editableRoute, scene.transitionPath.startNode) : undefined;
    this.sequenceExitAutoWalk = direction > 0 && exitStartDistance !== undefined && this.distance >= exitStartDistance - 0.01 && this.distance < routeLength(this.editableRoute);
    this.facing = direction > 0 ? 'right' : 'left';
    this.walkedDistance = 0;
    this.rigMoving = false;
    this.entryWalkRemaining = this.sequenceExitAutoWalk ? 0 : this.passageTransition.entryWalkDistance;
    this.lastThemeId = undefined;
    this.worldLayers.forEach(({ image }) => image.destroy());
    const art = scene.art as WorldArt;
    this.worldLayers = [{ art, image: this.add.image(art.x, art.y, this.terrainTextureKey(art)).setOrigin(0, 0).setDepth(art.depth) }];
    if (sceneIndex === 0 && this.textures.exists('long-walk-spring-foreground')) {
      const cover: WorldArt = { ...LONG_WALK_EXTENDED_ART, key: 'long-walk-spring-foreground', depth: 36 };
      this.worldLayers.push({ art: cover, image: this.add.image(cover.x, cover.y, cover.key).setOrigin(0, 0).setDepth(cover.depth) });
    }
    this.cameraZoom = sceneIndex === 0 ? LONG_WALK_ENTRY_CAMERA_ZOOM : 1;
    this.cameraInitialized = false;
    this.updateCamera(16.7, true);
    this.renderWorldLayers();
    this.renderTraveler();
    if (this.routeOverlayEnabled) this.renderDebug();
    return true;
  }

  private maybeTransitionAtSceneBoundary(previousDistance: number) {
    if (!this.sceneSequenceMode || this.transitioningAtSpring) return false;
    const routeEnd = routeLength(this.editableRoute);
    const direction: -1 | 1 = this.routeTravelSign < 0 ? -1 : 1;
    const forward = direction > 0 && previousDistance < routeEnd && this.distance >= routeEnd;
    const backward = direction < 0 && previousDistance > 0 && this.distance <= 0;
    if (!forward && !backward) return false;
    const nextIndex = sceneTransitionDestination(this.sequenceSceneIndex, direction);
    if (nextIndex === null) return false;
    const destinationScene = SECRET_LAND_SCENE_SEQUENCE[nextIndex];
    const destinationPoint = direction > 0
      ? destinationScene.route[0]
      : destinationScene.route[destinationScene.route.length - 1];
    if (!isSceneSequenceDestinationUnlocked(destinationScene, direction, this.unlockedThemes)) {
      const lockedZone = direction > 0 ? destinationScene.zones[0] : destinationScene.zones[destinationScene.zones.length - 1];
      if (lockedZone) this.notifyLockedTheme(lockedZone.id, lockedZone.label);
      this.distance = previousDistance;
      this.targetDistance = null;
      return false;
    }
    if (!destinationPoint || !this.sequenceScenePointIsOpaque(destinationScene, destinationPoint)) {
      this.distance = previousDistance;
      this.targetDistance = null;
      this.warnInvalidSurface();
      return false;
    }

    const destinationDistance = direction > 0
      ? 0
      : destinationScene.transitionPath
        ? routeDistanceAtNode(destinationScene.route, destinationScene.transitionPath.startNode)
        : routeLength(destinationScene.route);
    const sprites = this.transitionTravelerSprites();
    if (!sprites.length || !this.sceneTransitionCue) return false;
    this.transitioningAtSpring = true;
    this.targetDistance = null;
    this.rigMoving = false;

    const portal = scenePassagePortalAtBoundary(this.sequenceSceneIndex, direction);
    if (portal) {
      const burst: PassagePortalBurst = { ...portal, progress: 0 };
      this.passagePortalBurst = burst;
      this.tweens.add({
        targets: burst,
        progress: 1,
        duration: scenePassagePortalActivationDuration(this.devWalkTestMode),
        ease: 'Sine.easeOut',
        onComplete: () => {
          this.passagePortalBurst = undefined;
          this.beginSequenceSceneTransition(nextIndex, destinationDistance, direction);
        },
      });
      return true;
    }

    this.beginSequenceSceneTransition(nextIndex, destinationDistance, direction);
    return true;
  }

  private beginSequenceSceneTransition(nextIndex: number, destinationDistance: number, direction: -1 | 1) {
    const sprites = this.transitionTravelerSprites();
    if (!sprites.length || !this.sceneTransitionCue) {
      this.transitioningAtSpring = false;
      return;
    }
    this.transitioningAtSpring = true;
    this.tweens.killTweensOf(sprites);
    this.sceneTransitionCue.setSize(this.scale.width, this.scale.height).setVisible(true).setAlpha(0);
    this.tweens.add({
      targets: this.sceneTransitionCue,
      alpha: this.passageTransition.cueAlpha,
      duration: this.passageTransition.cueDurationMs,
      ease: 'Sine.inOut',
      yoyo: true,
      onComplete: () => this.sceneTransitionCue?.setVisible(false).setAlpha(0),
    });
    this.tweens.add({
      targets: sprites,
      alpha: 0,
      duration: 150,
      ease: 'Sine.easeIn',
      onComplete: () => {
        const changed = this.activateSequenceScene(nextIndex, destinationDistance, direction);
        if (!changed) {
          this.transitioningAtSpring = false;
          sprites.forEach(sprite => sprite.setAlpha(1));
          return;
        }
        sprites.forEach(sprite => sprite.setAlpha(0));
        this.tweens.add({
          targets: sprites,
          alpha: 1,
          duration: 210,
          ease: 'Sine.easeOut',
          onComplete: () => { this.transitioningAtSpring = false; },
        });
      },
    });
  }

  private maybeStartSequenceExit(previousDistance: number, direction: number) {
    if (!this.sceneSequenceMode || this.sequenceExitAutoWalk || direction <= 0 || this.distance <= previousDistance) return;
    const exitStart = this.sequenceExitStartDistance();
    if (exitStart !== undefined && shouldStartSequenceExit(this.sequenceExitAutoWalk, direction, previousDistance, this.distance, exitStart)) {
      this.sequenceExitAutoWalk = true;
      this.entryWalkRemaining = 0;
      this.routeTravelSign = 1;
    }
  }

  private sequenceExitStartDistance() {
    const transitionPath = this.sceneSequenceMode ? SECRET_LAND_SCENE_SEQUENCE[this.sequenceSceneIndex]?.transitionPath : undefined;
    return transitionPath ? routeDistanceAtNode(this.editableRoute, transitionPath.startNode) : undefined;
  }

  private maybeTransitionAtSpring(previousDistance: number) {
    if (!this.fullWorldMode || !this.rigPreviewMode || this.transitioningAtSpring) return false;
    const springExitDistance = routeDistanceAtNode(this.editableRoute, LONG_WALK_EXTENDED_ROUTE.length - 1);
    const nextEntryDistance = routeDistanceAtNode(this.editableRoute, LONG_WALK_EXTENDED_ROUTE.length);
    const forward = previousDistance < springExitDistance && this.distance >= springExitDistance;
    const backward = previousDistance >= nextEntryDistance && this.distance < nextEntryDistance;
    if (!forward && !backward) return false;

    const destination = forward ? nextEntryDistance : springExitDistance;
    if (!this.hasOpaqueSurface(pointAtDistance(this.editableRoute, destination))) {
      this.distance = previousDistance;
      this.targetDistance = null;
      this.warnInvalidSurface();
      return false;
    }
    const nextFacing = forward ? 'right' : 'left';
    const sprites = this.transitionTravelerSprites();
    if (!sprites.length) return false;
    this.transitioningAtSpring = true;
    this.targetDistance = null;
    this.rigMoving = false;
    this.tweens.add({
      targets: sprites,
      alpha: 0,
      duration: 170,
      ease: 'Sine.easeIn',
      onComplete: () => {
        this.distance = destination;
        this.facing = nextFacing;
        this.updateCamera(16.7, true);
        this.renderWorldLayers();
        this.renderEnvironmentalLayers(0);
        this.renderThemeClouds();
        this.renderTraveler();
        if (this.routeOverlayEnabled) this.renderDebug();
        this.tweens.add({
          targets: sprites,
          alpha: 1,
          duration: 230,
          ease: 'Sine.easeOut',
          onComplete: () => { this.transitioningAtSpring = false; },
        });
      },
    });
    return true;
  }

  private handlePointer(pointer: Phaser.Input.Pointer) {
    if (this.autoUnlockTargetTheme) return;
    const target = this.screenToWorld(pointer.x, pointer.y);
    if (this.areaEditing && this.fullWorldMode) {
      const art = this.areaProjectionAt(target);
      if (!art || (this.areaDraft && this.areaDraft.artKey !== art.key)) return;
      // This artwork uses the checked-in source boundary, not local overrides.
      if (art.key === LONG_WALK_EXTENDED_ART.key) return;
      if (!this.areaDraft) this.areaDraft = { artKey: art.key, points: [] };
      this.areaDraft.points.push(worldToNative(target, art));
      this.renderDebug();
      return;
    }
    if (this.debugEnabled || this.routeEditEnabled) {
      const nativeEvent = pointer.event as MouseEvent;
      if (nativeEvent.altKey && this.deleteRouteNode(pointer)) return;
      const now = performance.now();
      const lastTap = this.lastDebugTap;
      const isDoubleTap = Boolean(lastTap && now - lastTap.time < 360 && Math.hypot(pointer.x - lastTap.x, pointer.y - lastTap.y) < 24);
      this.lastDebugTap = { time: now, x: pointer.x, y: pointer.y };
      if (isDoubleTap && this.addRouteNode(pointer)) return;
      if (this.startDebugDrag(pointer)) return;
    }
    if (this.isBlockedPoint(target)) return;
    const nearest = nearestRouteDistance(this.editableRoute, target, this.usesPreviewWorld ? this.distance : undefined);
    if (nearest.distance > routeWidthAtDistance(this.editableRoute, nearest.along) / 2) return;
    const routePoint = pointAtDistance(this.editableRoute, nearest.along);
    const lockedZone = this.zones.find(zone => routePoint.x >= zone.entryX && routePoint.x <= zone.endX && !this.unlockedThemes.has(zone.id));
    if (lockedZone) {
      this.notifyLockedTheme(lockedZone.id, lockedZone.label);
      return;
    }
    this.targetDistance = nearest.along;
    this.facing = nearest.along < this.distance ? 'left' : 'right';
  }

  private startDebugDrag(pointer: Phaser.Input.Pointer) {
    let closestIndex: number | null = null;
    let closestScreenDistance = Number.POSITIVE_INFINITY;
    this.editableRoute.forEach((routePoint, index) => {
      const screenPoint = this.worldToScreen(routePoint);
      const screenDistance = Math.hypot(pointer.x - screenPoint.x, pointer.y - screenPoint.y);
      if (screenDistance < closestScreenDistance) {
        closestScreenDistance = screenDistance;
        closestIndex = index;
      }
    });
    if (closestIndex === null || closestScreenDistance > 28) return false;
    this.draggedRouteIndex = closestIndex;
    this.selectedRouteIndex = closestIndex;
    this.targetDistance = null;
    this.updateDraggedRoutePoint(this.screenToWorld(pointer.x, pointer.y));
    return true;
  }

  private handleDebugPointerMove(pointer: Phaser.Input.Pointer) {
    if ((!this.debugEnabled && !this.routeEditEnabled) || this.draggedRouteIndex === null || !pointer.isDown) return;
    this.updateDraggedRoutePoint(this.screenToWorld(pointer.x, pointer.y));
  }

  private updateDraggedRoutePoint(target: Point) {
    if (this.draggedRouteIndex === null) return;
    const currentPoint = pointAtDistance(this.editableRoute, this.distance);
    this.editableRoute[this.draggedRouteIndex] = {
      x: Math.max(this.worldMinX, Math.min(this.worldWidth, target.x)),
      y: Math.max(0, Math.min(this.activeWorldHeight, target.y)),
      width: this.editableRoute[this.draggedRouteIndex].width,
    };
    invalidateRouteSamples(this.editableRoute);
    this.distance = nearestRouteDistance(this.editableRoute, currentPoint).along;
    this.publishRouteCoordinates();
    this.renderTraveler();
    this.renderDebug();
  }

  private endDebugDrag() {
    this.draggedRouteIndex = null;
  }

  private adjustSelectedNodeWidth(delta: number) {
    if (this.selectedRouteIndex === null || !delta) return;
    const node = this.editableRoute[this.selectedRouteIndex];
    if (!node) return;
    node.width = Math.max(36, Math.min(180, node.width + delta));
    this.publishRouteCoordinates();
    this.renderDebug();
  }

  private isWalkableAtDistance(distance: number) {
    return this.isWalkablePoint(pointAtDistance(this.editableRoute, distance));
  }

  private canMoveTo(distance: number) {
    if (this.unifiedPreviewMode && previewCrossesUnverifiedSeam(
      pointAtDistance(this.editableRoute, this.distance).x, pointAtDistance(this.editableRoute, distance).x,
      this.allowAConnectorTest ? UNIFIED_PREVIEW_A_SEAMS : [],
    )) return false;
    const transitionPath = this.sceneSequenceMode && this.sequenceExitAutoWalk
      ? SECRET_LAND_SCENE_SEQUENCE[this.sequenceSceneIndex]?.transitionPath
      : undefined;
    const transitionStart = transitionPath ? routeDistanceAtNode(this.editableRoute, transitionPath.startNode) : Number.POSITIVE_INFINITY;
    const transitionEnd = transitionPath ? routeDistanceAtNode(this.editableRoute, transitionPath.endNode) : Number.NEGATIVE_INFINITY;
    const onSequenceExitPath = isTransitionPathMoveAllowed(Boolean(transitionPath), this.distance, distance, transitionStart, transitionEnd);
    if (this.rigPreviewMode && (this.fullWorldMode || this.longWalkExtendedMode)) {
      const span = distance - this.distance;
      // Check the traversed arc as well as the endpoint, including at 2000px/s.
      const steps = Math.max(1, Math.ceil(Math.abs(span) / 2));
      for (let step = 1; step <= steps; step++) {
        const point = pointAtDistance(this.editableRoute, this.distance + span * step / steps);
        const lockedZone = this.zones.find(zone => point.x >= zone.entryX && point.x <= zone.endX && !this.unlockedThemes.has(zone.id));
        if (lockedZone) { this.notifyLockedTheme(lockedZone.id, lockedZone.label); return false; }
        if (this.fullWorldMode && !this.hasOpaqueSurface(point)) { this.warnInvalidSurface(); return false; }
        const art = this.areaProjectionAt(point);
        if (art && walkableStatus(point, art, this.effectiveWalkablePolygons()) === 'outside' && !onSequenceExitPath) return false;
      }
    }
    return onSequenceExitPath || this.isWalkableAtDistance(distance);
  }

  private warnInvalidSurface() {
    const now = performance.now();
    if (now - this.lastSurfaceWarning < 1200) return;
    this.lastSurfaceWarning = now;
    window.dispatchEvent(new CustomEvent('pikipick:rig-surface-warning', { detail: '배경이 투명하거나 없는 지점이라 이동을 멈췄어요. 경로와 원화 확인이 필요해요.' }));
  }

  private hasOpaqueSurface(point: Point) {
    const art = this.areaProjectionAt(point);
    if (!art) return false;
    if (!this.sourcePixelCache.has(art.key)) {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = art.nativeWidth; canvas.height = art.nativeHeight;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) { this.sourcePixelCache.set(art.key, null); return false; }
        context.drawImage(this.textures.get(art.key).getSourceImage() as CanvasImageSource, 0, 0);
        const rgba = context.getImageData(0, 0, art.nativeWidth, art.nativeHeight).data;
        const alpha = new Uint8Array(art.nativeWidth * art.nativeHeight);
        for (let index = 0; index < alpha.length; index++) alpha[index] = rgba[index * 4 + 3];
        this.sourcePixelCache.set(art.key, alpha);
      } catch { this.sourcePixelCache.set(art.key, null); }
    }
    const pixels = this.sourcePixelCache.get(art.key);
    return !!pixels && sourcePixelOpaque(point, art, pixels);
  }

  private effectiveWalkablePolygons(): WalkablePolygon[] {
    // Old, locally drawn polygons must not silently widen the project boundary
    // for the approved long-walk image. Other images remain reviewable locally.
    return [...LONG_WALK_WALKABLE_POLYGONS, ...this.areaPolygons.filter(p => p.artKey !== LONG_WALK_EXTENDED_ART.key)];
  }

  private areaProjectionAt(point: Point): ArtProjection | undefined {
    const art = this.sceneSequenceMode
      ? this.activeSequenceArt
      : FULL_WORLD_ART.find(item => point.x >= item.x && point.x < item.x + item.width && point.y >= item.y && point.y <= item.y + item.height);
    if (art && (point.x < art.x || point.x > art.x + art.width || point.y < art.y || point.y > art.y + art.height)) return undefined;
    if (!art || !this.textures.exists(art.key)) return undefined;
    const image = this.textures.get(art.key).getSourceImage() as HTMLImageElement;
    return { key: art.key, x: art.x, y: art.y, width: art.width, height: art.height, nativeWidth: image.width, nativeHeight: image.height };
  }

  private handleAreaControl(event: Event) {
    const action = (event as CustomEvent<{ action: string }>).detail?.action;
    if (action === 'edit') { this.areaEditing = !this.areaEditing; this.areaDraft = null; this.routeOverlayEnabled = true; }
    if (action === 'undo') this.areaDraft?.points.pop();
    if (action === 'remove-last') {
      this.areaPolygons.pop();
      try { localStorage.setItem(this.areaStorageKey, JSON.stringify(this.areaPolygons)); } catch { /* keep in memory */ }
    }
    if (action === 'finish' && this.areaDraft && this.areaDraft.points.length >= 3) {
      this.areaPolygons.push(this.areaDraft);
      this.areaDraft = null;
      try { localStorage.setItem(this.areaStorageKey, JSON.stringify(this.areaPolygons)); } catch { /* export remains available */ }
    }
    if (action === 'export') {
      const data = { version: 1, coordinateSpace: 'native-image-pixels', world: 'full-world-review', polygons: this.effectiveWalkablePolygons() };
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = 'secret-land-walkable-review.json'; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    window.dispatchEvent(new CustomEvent('pikipick:walkable-area-status', { detail: { editing: this.areaEditing, polygons: this.areaPolygons.length, vertices: this.areaDraft?.points.length ?? 0 } }));
    this.renderDebug();
  }

  private isWalkablePoint(point: Point) {
    return !this.isBlockedPoint(point) && this.isThemeUnlocked(point.x);
  }

  private isThemeUnlocked(worldX: number) {
    const theme = this.zones.find(zone => worldX >= zone.entryX && worldX <= zone.endX);
    if (!theme || !this.unlockedThemes.has(theme.id)) return !theme;
    const cloud = this.lockClouds.get(theme.id);
    return !cloud || cloud.reveal.value >= 1;
  }

  private autoUnlockRouteDistance(themeId: string) {
    const target = findSceneForTheme(themeId);
    if (!target || target.sceneIndex !== this.sequenceSceneIndex) return null;
    return routeDistanceAtX(this.editableRoute, target.zone.anchorX);
  }

  private autoUnlockTravelDirection(): -1 | 0 | 1 {
    if (!this.sceneSequenceMode || !this.autoUnlockTargetTheme || this.portalEntering || this.transitioningAtSpring) return 0;
    const target = findSceneForTheme(this.autoUnlockTargetTheme);
    if (!target) { this.autoUnlockTargetTheme = null; return 0; }
    if (this.sequenceSceneIndex < target.sceneIndex) return 1;
    if (this.sequenceSceneIndex > target.sceneIndex) return -1;
    const targetDistance = routeDistanceAtX(this.editableRoute, target.zone.anchorX);
    if (Math.abs(targetDistance - this.distance) <= 2) return 0;
    const cloud = this.lockClouds.get(this.autoUnlockTargetTheme);
    if (cloud && cloud.reveal.value < 1) return 0;
    return targetDistance > this.distance ? 1 : -1;
  }

  private finishAutoUnlockWalkIfArrived() {
    if (!this.autoUnlockTargetTheme || this.autoUnlockTravelDirection() !== 0) return;
    const target = findSceneForTheme(this.autoUnlockTargetTheme);
    if (!target || target.sceneIndex !== this.sequenceSceneIndex) return;
    const cloud = this.lockClouds.get(this.autoUnlockTargetTheme);
    if (cloud && cloud.reveal.value < 1) return;
    const targetDistance = routeDistanceAtX(this.editableRoute, target.zone.anchorX);
    if (Math.abs(targetDistance - this.distance) > 3) return;
    this.autoUnlockTargetTheme = null;
    this.targetDistance = null;
    this.rigMoving = false;
    this.discoveredThemeIds.add(target.zone.id);
    window.dispatchEvent(new CustomEvent('pikipick:secret-land-auto-walk-arrived', {
      detail: { themeId: target.zone.id, label: target.zone.label },
    }));
    const themeSlugs: Record<string, string> = {
      sprout: 'sprout-hill',
      spring: 'magic-spring',
      bridge: 'rainbow-bridge',
      castle: 'cloud-garden',
      gate: 'starlight-palace',
    };
    const themeSlug = themeSlugs[target.zone.id];
    if (themeSlug) {
      void learningRecordingService.markThemeDiscovered(themeSlug).then(snapshot => {
        if (snapshot) window.dispatchEvent(new CustomEvent('pikipick:rewards-updated', { detail: snapshot }));
      });
    }
    if (this.autoUnlockQueue.length > 0) {
      this.autoUnlockArrivalPause = true;
      this.time.delayedCall(2400, () => {
        this.autoUnlockArrivalPause = false;
        this.startNextAutoUnlockWalk();
      });
    }
  }

  private queueAutoUnlockWalks(targets: readonly { id: string; label: string; required: number | null }[]) {
    if (!this.sceneSequenceMode || targets.length === 0) return;
    const scheduled = new Set(this.autoUnlockQueue);
    if (this.autoUnlockTargetTheme) scheduled.add(this.autoUnlockTargetTheme);
    for (const target of targets) {
      if (scheduled.has(target.id) || this.discoveredThemeIds.has(target.id)) continue;
      scheduled.add(target.id);
      this.autoUnlockQueue.push(target.id);
    }
    if (!this.autoUnlockTargetTheme && !this.autoUnlockArrivalPause) this.startNextAutoUnlockWalk();
  }

  private readonly resumeUnlockWalk = () => this.startNextAutoUnlockWalk();

  private startNextAutoUnlockWalk() {
    // The first visit must remain visible after delivery and the first guide.
    if (this.autoUnlockArrivalPause || this.autoUnlockTargetTheme || !this.autoUnlockQueue.length) return;
    if (this.embeddedMode && (hasQueuedArtwork() ||
        (this.unlockedThemes.has('sprout') && this.earnedBadgeCount > 0 && !guideComplete('theme')))) return;
    while (!this.autoUnlockTargetTheme && this.autoUnlockQueue.length > 0) {
      const themeId = this.autoUnlockQueue.shift();
      if (!themeId) return;
      const target = findSceneForTheme(themeId);
      if (!target || this.discoveredThemeIds.has(themeId)) continue;
      this.autoUnlockTargetTheme = themeId;
      window.dispatchEvent(new CustomEvent('pikipick:secret-land-theme-unlocked', {
        detail: {
          themeId,
          label: target.zone.label,
          earnedBadgeCount: this.earnedBadgeCount,
          requiredBadgeCount: this.requiredBadgesByTheme.get(themeId)?.count ?? null,
        },
      }));
    }
  }

  private notifyLockedTheme(themeId: string, label: string) {
    if (this.lockedAttemptLatch === themeId) return;
    this.lockedAttemptLatch = themeId;
    window.dispatchEvent(new CustomEvent('pikipick:secret-land-locked-attempt', {
      detail: {
        themeId,
        label,
        earnedBadgeCount: this.earnedBadgeCount,
        requiredBadgeCount: this.requiredBadgesByTheme.get(themeId)?.count ?? null,
        ruleActive: this.requiredBadgesByTheme.get(themeId)?.active ?? false,
      },
    }));
  }

  private releaseLockedAttemptLatchIfMoved(previousDistance: number) {
    if (Math.abs(this.distance - previousDistance) < 0.01 || !this.lockedAttemptLatch) return;
    const point = pointAtDistance(this.editableRoute, this.distance);
    const theme = this.zones.find(zone => point.x >= zone.entryX && point.x <= zone.endX);
    if (!theme || theme.id !== this.lockedAttemptLatch) this.lockedAttemptLatch = null;
  }

  private unlockDevelopmentThemeAtDistance(distance: number) {
    if (!this.devWalkTestMode) return;
    const point = pointAtDistance(this.editableRoute, distance);
    const zone = this.zones.find(item => point.x >= item.entryX && point.x <= item.endX);
    if (!zone || zone.id === 'sprout' || this.unlockedThemes.has(zone.id)) return;
    this.unlockedThemes.add(zone.id);
    const cloud = this.lockClouds.get(zone.id);
    if (cloud) {
      cloud.reveal.value = 0;
      this.revealingThemes.delete(zone.id);
    }
  }

  private createEnvironmentalLayers() {
    const clouds = (this.panoramaPreviewMode || this.usesLongWalkPrototype) ? [
      { x: 360, y: 120, width: 460, height: 170, drift: 14, phase: 0.2, depth: 2 },
      { x: 1160, y: 155, width: 500, height: 180, drift: 12, phase: 1.8, depth: 2 },
      { x: 2100, y: 120, width: 450, height: 165, drift: 16, phase: 2.6, depth: 2 },
      { x: 2740, y: 180, width: 510, height: 185, drift: 11, phase: 3.4, depth: 3 },
      { x: 3300, y: 150, width: 430, height: 160, drift: 9, phase: 4.1, depth: 4 },
    ] : [
      { x: 1340, y: 150, width: 460, height: 170, drift: 14, phase: 0.2, depth: 2 },
      { x: 3040, y: 180, width: 520, height: 190, drift: 12, phase: 1.8, depth: 2 },
      { x: 5690, y: 120, width: 440, height: 150, drift: 16, phase: 2.6, depth: 2 },
      { x: 8830, y: 150, width: 500, height: 190, drift: 11, phase: 3.4, depth: 2 },
      { x: 10020, y: 230, width: 430, height: 165, drift: 13, phase: 4.1, depth: 4 },
      { x: 11860, y: 150, width: 540, height: 195, drift: 10, phase: 4.9, depth: 2 },
      { x: 13600, y: 135, width: 410, height: 150, drift: 9, phase: 5.5, depth: 4 },
    ];
    clouds.forEach(cloud => {
      const layer = this.add.graphics().setDepth(cloud.depth);
      this.drawAmbientCloud(layer, cloud.width, cloud.height);
      this.ambientClouds.push({ layer, worldX: cloud.x, worldY: cloud.y, drift: cloud.drift, phase: cloud.phase });
    });

    const rays = (this.panoramaPreviewMode || this.usesLongWalkPrototype) ? [
      { x: 210, y: 40, phase: 0.2 }, { x: 1220, y: 30, phase: 1.2 },
      { x: 2060, y: 60, phase: 2.1 }, { x: 2800, y: 20, phase: 3 }, { x: 3320, y: 30, phase: 4.2 },
    ] : [
      { x: 300, y: 40, phase: 0.2 },
      { x: 3900, y: 30, phase: 1.2 },
      { x: 7200, y: 60, phase: 2.1 },
      { x: 10280, y: 20, phase: 3 },
      { x: 13350, y: 30, phase: 4.2 },
    ];
    rays.forEach(ray => {
      const layer = this.add.graphics().setDepth(2);
      layer.fillStyle(0xfff4b8, 0.09);
      layer.fillTriangle(0, 0, 230, 0, 470, 710);
      layer.fillStyle(0xffffff, 0.055);
      layer.fillTriangle(150, 0, 330, 0, 610, 730);
      this.lightRays.push({ layer, worldX: ray.x, worldY: ray.y, phase: ray.phase });
    });

    const particleSeeds: Array<[number, number, number, number, number, number]> = (this.panoramaPreviewMode || this.usesLongWalkPrototype) ? [
      [350, 760, 0xfff4a3, 3, 0.2, 18], [760, 650, 0xffdf78, 2, 1.1, 13], [1050, 720, 0xffffff, 2, 2.1, 16],
      [1320, 610, 0xa8f4ff, 3, 0.6, 12], [1510, 560, 0xffffff, 2, 1.5, 17], [1730, 690, 0x8de9ff, 2, 2.4, 11],
      [2080, 560, 0xfff5a3, 2, 0.7, 14], [2240, 590, 0xffffff, 3, 1.7, 12], [2390, 650, 0xa8e9ff, 2, 2.8, 18],
      [2760, 500, 0xffffff, 3, 0.5, 15], [2940, 570, 0xffd9f1, 2, 1.3, 13], [3080, 490, 0xfff7b1, 2, 2.5, 16],
      [3270, 470, 0xfff3a6, 2, 0.3, 10], [3420, 420, 0xffffff, 3, 1.8, 13], [3510, 560, 0xe7d2ff, 2, 2.9, 11],
    ] : [
      [520, 690, 0xfff4a3, 3, 0.2, 18], [920, 610, 0xffdf78, 2, 1.1, 13], [1280, 720, 0xffffff, 2, 2.1, 16],
      [3900, 560, 0xa8f4ff, 3, 0.6, 12], [4350, 500, 0xffffff, 2, 1.5, 17], [4790, 640, 0x8de9ff, 2, 2.4, 11],
      [7240, 420, 0xfff5a3, 2, 0.7, 14], [7800, 470, 0xffffff, 3, 1.7, 12], [8420, 530, 0xa8e9ff, 2, 2.8, 18],
      [10250, 490, 0xffffff, 3, 0.5, 15], [10800, 580, 0xffd9f1, 2, 1.3, 13], [11300, 470, 0xfff7b1, 2, 2.5, 16],
      [13320, 470, 0xfff3a6, 2, 0.3, 10], [13780, 410, 0xffffff, 3, 1.8, 13], [14100, 560, 0xe7d2ff, 2, 2.9, 11],
    ];
    this.environmentParticles = particleSeeds.map(([x, y, color, radius, phase, drift]) => ({ x, y, color, radius, phase, drift }));
    this.environmentEffectLayer = this.add.graphics().setDepth(24);
  }

  private drawAmbientCloud(layer: Phaser.GameObjects.Graphics, width: number, height: number) {
    layer.fillStyle(0xffffff, 0.31);
    layer.fillEllipse(width * 0.18, height * 0.58, width * 0.38, height * 0.42);
    layer.fillEllipse(width * 0.45, height * 0.4, width * 0.46, height * 0.56);
    layer.fillEllipse(width * 0.76, height * 0.6, width * 0.42, height * 0.4);
    layer.fillStyle(0xdcedff, 0.19);
    layer.fillEllipse(width * 0.48, height * 0.76, width * 0.92, height * 0.32);
  }

  private createThemeClouds() {
    this.zones.forEach((zone, index) => {
      const width = zone.visualEndX - zone.visualStartX;
      const lock = this.createLockCloudLayer(width);
      lock.layer.setDepth(30);
      this.lockClouds.set(zone.id, {
        ...lock,
        drift: 8 + index * 2,
        reveal: { value: this.unlockedThemes.has(zone.id) ? 1 : 0 },
      });
    });
  }

  private createLockCloudLayer(width: number) {
    const layer = this.add.container(0, 0);
    const sourceWidth = 2172;
    const sourceHeight = 724;
    // Fit the original, feathered cloud within its theme region and limit its
    // height so a short zone cannot scale it to the full world height.
    const scale = Math.min(width / sourceWidth, this.activeWorldHeight * 0.38 / sourceHeight);
    const fullWidth = sourceWidth * scale;
    const cloudY = 36;
    const closed = this.add.image(0, cloudY, 'lock-cloud-closed').setOrigin(0.5, 0).setScale(scale);
    const opening = this.add.image(0, cloudY, 'lock-cloud-opening').setOrigin(0.5, 0).setScale(scale).setAlpha(0);
    const leftBaseX = -fullWidth / 4;
    const rightBaseX = fullWidth / 4;
    // The opening pieces are already half-width source assets; don't crop
    // them with the full-cloud dimensions.
    const left = this.add.image(leftBaseX, cloudY, 'lock-cloud-open-left').setOrigin(0.5, 0).setScale(scale).setAlpha(0);
    const right = this.add.image(rightBaseX, cloudY, 'lock-cloud-open-right').setOrigin(0.5, 0).setScale(scale).setAlpha(0);
    const maskShape = this.add.graphics().setDepth(-100);
    [closed, opening, left, right].forEach(image => {
      image.filters?.internal.addMask(maskShape, false, this.cameras.main, 'world');
    });
    layer.add([closed, opening, left, right]);
    return {
      layer,
      maskShape,
      closed,
      opening,
      left,
      right,
      leftBaseX,
      rightBaseX,
      openingDistance: Math.max(260, fullWidth * 0.2),
    };
  }

  private renderEnvironmentalLayers(time: number) {
    const elapsed = time / 1000;
    this.ambientClouds.forEach(cloud => {
      const drift = Math.sin(elapsed * 0.08 + cloud.phase) * cloud.drift;
      const point = this.worldToScreen({ x: cloud.worldX + drift, y: cloud.worldY });
      cloud.layer.setPosition(point.x, point.y).setScale(this.viewportScale);
    });
    this.lightRays.forEach(ray => {
      const point = this.worldToScreen({ x: ray.worldX + Math.sin(elapsed * 0.06 + ray.phase) * 16, y: ray.worldY });
      ray.layer.setPosition(point.x, point.y).setScale(this.viewportScale).setAlpha(0.72 + Math.sin(elapsed * 0.24 + ray.phase) * 0.12);
    });
    if (!this.environmentEffectLayer || (!this.sceneSequenceMode && time - this.lastEnvironmentEffectRender < 66)) return;
    this.lastEnvironmentEffectRender = time;
    this.environmentEffectLayer.clear();
    this.environmentParticles.forEach(particle => {
      const point = this.worldToScreen({
        x: particle.x + Math.sin(elapsed * 0.55 + particle.phase) * particle.drift,
        y: particle.y + Math.cos(elapsed * 0.78 + particle.phase) * 7,
      });
      if (point.x < -16 || point.x > this.scale.width + 16 || point.y < -16 || point.y > this.scale.height + 16) return;
      const shimmer = 0.3 + (Math.sin(elapsed * 1.6 + particle.phase) + 1) * 0.18;
      this.environmentEffectLayer?.fillStyle(particle.color, shimmer);
      this.environmentEffectLayer?.fillCircle(point.x, point.y, particle.radius);
      this.environmentEffectLayer?.lineStyle(1, particle.color, shimmer * 0.8);
      this.environmentEffectLayer?.lineBetween(point.x - particle.radius * 1.8, point.y, point.x + particle.radius * 1.8, point.y);
      this.environmentEffectLayer?.lineBetween(point.x, point.y - particle.radius * 1.8, point.x, point.y + particle.radius * 1.8);
    });
    if (this.sceneSequenceMode) this.renderSequencePassagePortals(time);
  }

  private renderSequencePassagePortals(time: number) {
    const graphics = this.environmentEffectLayer;
    const scene = SECRET_LAND_SCENE_SEQUENCE[this.sequenceSceneIndex];
    if (!graphics || !scene) return;
    scene.passagePortals?.forEach((portal, portalIndex) => {
      const point = scene.route[portal.nodeIndex];
      if (point) this.drawPassagePortal(graphics, portal.style, this.worldToScreen(point), point.width, time, portalIndex);
    });

    const burst = this.passagePortalBurst;
    if (!burst || burst.sceneIndex !== this.sequenceSceneIndex) return;
    const point = scene.route[burst.nodeIndex];
    if (!point) return;
    const center = this.worldToScreen(point);
    const width = Math.max(26, point.width * this.viewportScale * 1.45);
    const height = Math.max(9, width * 0.27);
    const progress = Phaser.Math.Clamp(burst.progress, 0, 1);
    const colors = this.passagePortalPalette(burst.style);
    graphics.lineStyle(3, colors.primary, 0.62 * (1 - progress));
    graphics.strokeEllipse(center.x, center.y, width * (0.9 + progress * 1.4), height * (0.9 + progress * 1.4));
    for (let index = 0; index < 8; index += 1) {
      const angle = index * Math.PI / 4 + time * 0.00035;
      const x = center.x + Math.cos(angle) * width * (0.2 + progress * 0.54);
      const y = center.y + Math.sin(angle) * height * (0.2 + progress * 0.72);
      this.drawPassagePortalParticle(graphics, burst.style, x, y, 3.5 + (index % 3), 0.8 * (1 - progress), colors.particle);
    }
  }

  private passagePortalPalette(style: ScenePassagePortal['style']) {
    if (style === 'spring') return { primary: 0x71dff3, secondary: 0xd4fbff, particle: 0xb9f5ff };
    if (style === 'rainbow') return { primary: 0xf5d5ff, secondary: 0xfff1ad, particle: 0xfff2c4 };
    return { primary: 0xe2d4ff, secondary: 0xffffff, particle: 0xf5efff };
  }

  private drawPassagePortal(graphics: Phaser.GameObjects.Graphics, style: ScenePassagePortal['style'], center: Point, worldWidth: number, time: number, phase: number) {
    const width = Math.max(26, worldWidth * this.viewportScale * 1.45);
    const height = Math.max(9, width * 0.27);
    const pulse = (Math.sin(time * Math.PI * 2 / 2300 + phase * 0.8) + 1) * 0.5;
    const colors = this.passagePortalPalette(style);
    graphics.fillStyle(colors.primary, 0.075 + pulse * 0.055);
    graphics.fillEllipse(center.x, center.y, width, height);
    if (style === 'rainbow') {
      const rainbow = [0xffc9d8, 0xffe4a0, 0xd9f3a1, 0x9deaff, 0xd5baff];
      rainbow.forEach((color, index) => {
        graphics.lineStyle(2, color, 0.28 + pulse * 0.18);
        const inset = index * 0.105;
        graphics.strokeEllipse(center.x, center.y, width * (1 - inset), height * (1 - inset));
      });
    } else {
      graphics.lineStyle(3, colors.primary, 0.34 + pulse * 0.2);
      graphics.strokeEllipse(center.x, center.y, width * (0.92 + pulse * 0.08), height * (0.88 + pulse * 0.12));
      graphics.lineStyle(1.5, colors.secondary, 0.42 + pulse * 0.22);
      graphics.strokeEllipse(center.x, center.y, width * 0.66, height * 0.56);
    }

    for (let index = 0; index < 5; index += 1) {
      const angle = time * 0.00048 + index * Math.PI * 2 / 5 + phase;
      const x = center.x + Math.cos(angle) * width * 0.36;
      const y = center.y + Math.sin(angle) * height * 0.37;
      const alpha = 0.38 + (Math.sin(time * 0.0011 + index + phase) + 1) * 0.1;
      this.drawPassagePortalParticle(graphics, style, x, y, 2.5 + (index % 2), alpha, index % 2 ? colors.secondary : colors.particle);
    }
  }

  private drawPassagePortalParticle(graphics: Phaser.GameObjects.Graphics, style: ScenePassagePortal['style'], x: number, y: number, size: number, alpha: number, color: number) {
    graphics.fillStyle(color, alpha);
    if (style === 'spring') {
      graphics.fillCircle(x, y, size * 0.7);
      graphics.fillTriangle(x, y + size * 1.8, x - size * 0.55, y, x + size * 0.55, y);
    } else if (style === 'cloud-garden') {
      graphics.fillCircle(x - size * 0.5, y, size * 0.62);
      graphics.fillCircle(x + size * 0.4, y - size * 0.2, size * 0.76);
      graphics.fillCircle(x + size, y + size * 0.1, size * 0.55);
    } else {
      graphics.fillCircle(x, y, Math.max(1, size * 0.38));
      graphics.lineStyle(Math.max(1, size * 0.28), color, alpha * 0.9);
      graphics.lineBetween(x - size, y, x + size, y);
      graphics.lineBetween(x, y - size, x, y + size);
    }
  }

  private applyRewardSnapshot(snapshot: RewardSnapshot | null | undefined) {
    if (this.devWalkTestMode) return;
    if (!snapshot?.schema_ready || !snapshot.themes) return;
    const isInitialSnapshot = !this.rewardSnapshotInitialized;
    const previouslyUnlocked = this.unlockedThemes;
    const phaserIds: Record<string, string> = {
      'sprout-hill': 'sprout',
      'magic-spring': 'spring',
      'rainbow-bridge': 'bridge',
      'cloud-garden': 'castle',
      'starlight-palace': 'gate',
    };
    const unlockedThemes = new Set<string>();
    this.earnedBadgeCount = Math.max(0, snapshot.earned_badge_count ?? 0);
    this.requiredBadgesByTheme.clear();
    const pendingUnlockWalks: Array<{ id: string; label: string; order: number; required: number | null }> = [];
    snapshot.themes.forEach(theme => {
      const phaserId = phaserIds[theme.theme_slug];
      if (!phaserId) return;
      if (theme.discovered_at) this.discoveredThemeIds.add(phaserId);
      this.requiredBadgesByTheme.set(phaserId, {
        count: typeof theme.required_badges === 'number' ? theme.required_badges : null,
        active: theme.is_active !== false,
      });
      const cloud = this.lockClouds.get(phaserId);
      if (!theme.unlocked) {
        this.revealingThemes.delete(phaserId);
        if (cloud) {
          this.tweens.killTweensOf(cloud.reveal);
          cloud.reveal.value = 0;
        }
        return;
      }
      unlockedThemes.add(phaserId);
      const alreadyUnlocked = previouslyUnlocked.has(phaserId);
      // Entering the world with an unlocked, undiscovered theme is a pending
      // first visit. Keep it in the real walk queue; visited themes never replay.
      if (!theme.discovered_at) {
        pendingUnlockWalks.push({ id: phaserId, label: theme.theme_name ?? findSceneForTheme(phaserId)?.zone.label ?? phaserId, order: theme.theme_order ?? 0, required: theme.required_badges ?? null });
      }
      if ((isInitialSnapshot || alreadyUnlocked || theme.discovered_at) && cloud) {
        this.revealingThemes.delete(phaserId);
        this.tweens.killTweensOf(cloud.reveal);
        cloud.reveal.value = 1;
      } else if (cloud) {
        this.revealingThemes.delete(phaserId);
        this.tweens.killTweensOf(cloud.reveal);
        cloud.reveal.value = 0;
        cloud.layer.setVisible(true);
      }
    });
    this.unlockedThemes = unlockedThemes;
    this.rewardSnapshotInitialized = true;
    this.renderThemeClouds();
    const ordered = pendingUnlockWalks.sort((a, b) => a.order - b.order);
    this.queueAutoUnlockWalks(ordered);
  }

  private renderThemeClouds(time = 0) {
    const elapsed = time / 1000;
    this.lockClouds.forEach((cloud, id) => {
      const zone = this.zones.find(item => item.id === id);
      if (!zone) return;
      const unlocked = this.unlockedThemes.has(id);
      if (unlocked && cloud.reveal.value < 1 && !this.revealingThemes.has(id)) {
        this.revealingThemes.add(id);
        this.tweens.add({
          targets: cloud.reveal,
          value: 1,
          duration: 1900,
          ease: 'Sine.easeInOut',
          onComplete: () => cloud.layer.setVisible(false),
        });
      } else if (!unlocked) {
        this.revealingThemes.delete(id);
        cloud.reveal.value = 0;
      }
      const reveal = cloud.reveal.value;
      const openingBlend = Phaser.Math.Clamp((reveal - 0.06) / 0.26, 0, 1);
      const split = Phaser.Math.Clamp((reveal - 0.14) / 0.86, 0, 1);
      const fade = Phaser.Math.Clamp((reveal - 0.56) / 0.44, 0, 1);
      const drift = Math.sin(elapsed * 0.16 + zone.startX) * cloud.drift;
      const screen = this.worldToScreen({ x: (zone.visualStartX + zone.visualEndX) / 2 + drift, y: 0 });
      cloud.closed.setAlpha(1 - openingBlend);
      cloud.opening.setAlpha(openingBlend * Math.max(0, 0.8 - split) * 0.65);
      cloud.left
        .setX(cloud.leftBaseX - split * cloud.openingDistance)
        .setAlpha(openingBlend * (0.84 + split * 0.16) * (1 - fade * 0.56));
      cloud.right
        .setX(cloud.rightBaseX + split * cloud.openingDistance)
        .setAlpha(openingBlend * (0.84 + split * 0.16) * (1 - fade * 0.56));
      cloud.layer
        .setPosition(screen.x, screen.y)
        .setScale(this.viewportScale * (1 + reveal * 0.035))
        .setAlpha(1 - fade * 0.78)
        .setVisible(!unlocked || reveal < 1);
      this.renderLockCloudMask(zone, cloud.maskShape);
    });
  }

  private renderLockCloudMask(zone: ThemeZone, maskShape: Phaser.GameObjects.Graphics) {
    // The supplied cloud artwork already has a soft lower alpha edge.  The
    // previous route-shaped top/bottom mask cut that edge with a horizontal
    // line at the walking corridor.  Keep only the regional viewport mask;
    // the cloud crop itself ends above the route, so Piki and the path remain
    // visible without carving an artificial strip through the cloud.
    const screenLeft = this.worldToScreen({ x: zone.visualStartX, y: 0 }).x;
    const screenRight = this.worldToScreen({ x: zone.visualEndX, y: 0 }).x;
    maskShape.clear().fillStyle(0xffffff, 1).fillRect(screenLeft, 0, Math.max(1, screenRight - screenLeft), this.scale.height);
  }

  private isBlockedPoint(point: Point) {
    // The isolated preview is constrained to its painted route and stops at
    // unverified seams; legacy water rectangles belong to the old artwork.
    if (this.usesPreviewWorld) return false;
    return blockedZones.some(zone => point.x >= zone.x && point.x <= zone.x + zone.width && point.y >= zone.y && point.y <= zone.y + zone.height);
  }

  private addRouteNode(pointer: Phaser.Input.Pointer) {
    const target = this.screenToWorld(pointer.x, pointer.y);
    const nearest = nearestRouteDistance(this.editableRoute, target);
    const segmentWidth = routeWidthAtDistance(this.editableRoute, nearest.along);
    if (nearest.distance > segmentWidth / 2 + 36) return false;
    this.editableRoute.splice(nearest.segmentIndex + 1, 0, { ...nearest.point, width: segmentWidth });
    this.selectedRouteIndex = nearest.segmentIndex + 1;
    this.publishRouteCoordinates();
    this.renderDebug();
    return true;
  }

  private deleteRouteNode(pointer: Phaser.Input.Pointer) {
    if (this.editableRoute.length <= 2) return false;
    let closestIndex: number | null = null;
    let closestScreenDistance = Number.POSITIVE_INFINITY;
    this.editableRoute.forEach((routePoint, index) => {
      const screenPoint = this.worldToScreen(routePoint);
      const screenDistance = Math.hypot(pointer.x - screenPoint.x, pointer.y - screenPoint.y);
      if (screenDistance < closestScreenDistance) {
        closestScreenDistance = screenDistance;
        closestIndex = index;
      }
    });
    if (closestIndex === null || closestScreenDistance > 28) return false;
    this.editableRoute.splice(closestIndex, 1);
    invalidateRouteSamples(this.editableRoute);
    this.selectedRouteIndex = null;
    this.distance = Math.min(this.distance, routeLength(this.editableRoute));
    this.publishRouteCoordinates();
    this.renderTraveler();
    this.renderDebug();
    return true;
  }

  private routeText() {
    return JSON.stringify(this.editableRoute.map(point => ({ x: Math.round(point.x), y: Math.round(point.y), width: Math.round(point.width) })), null, 2);
  }

  private publishRouteCoordinates() {
    invalidateRouteSamples(this.editableRoute);
    if (this.worldLayers.length && !this.usesPreviewWorld) this.refreshPathRepairs();
    window.dispatchEvent(new CustomEvent('pikipick:phaser-route-updated', { detail: { text: this.routeText() } }));
  }

  private async copyRouteCoordinates() {
    if (!this.debugEnabled && !this.routeEditEnabled) return;
    try {
      await navigator.clipboard.writeText(this.routeText());
      window.dispatchEvent(new CustomEvent('pikipick:phaser-route-copied', { detail: { success: true } }));
    } catch {
      window.dispatchEvent(new CustomEvent('pikipick:phaser-route-copied', { detail: { success: false } }));
    }
  }

  private downloadRouteJson() {
    if (!this.routeEditEnabled) return;
    const blob = new Blob([this.routeText()], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'secret-land-sprout-spring-route.json';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private cleanupDebugTools() {
    if (this.copyRouteListener) window.removeEventListener('pikipick:copy-phaser-route', this.copyRouteListener);
    if (this.downloadRouteListener) window.removeEventListener('pikipick:download-phaser-route', this.downloadRouteListener);
    if (this.adjustWidthListener) window.removeEventListener('pikipick:adjust-phaser-route-width', this.adjustWidthListener);
    if (this.rewardsListener) window.removeEventListener('pikipick:rewards-updated', this.rewardsListener);
    window.removeEventListener('pikipick:reward-animation-updated', this.resumeUnlockWalk);
    if (this.rigControlListener) window.removeEventListener('pikipick:rig-control', this.rigControlListener);
    if (this.rigThemeListener) window.removeEventListener('pikipick:rig-theme-jump', this.rigThemeListener);
    if (this.areaControlListener) window.removeEventListener('pikipick:walkable-area-control', this.areaControlListener);
    this.copyRouteListener = undefined;
    this.downloadRouteListener = undefined;
    this.adjustWidthListener = undefined;
    this.rewardsListener = undefined;
    this.rigControlListener = undefined;
    this.rigThemeListener = undefined;
    this.input.off('pointermove', this.handleDebugPointerMove, this);
    this.input.off('pointerup', this.endDebugDrag, this);
  }

  private screenToWorld(x: number, y: number): Point {
    return { x: (x - this.offsetX) / this.viewportScale + this.cameraX, y: (y - this.offsetY) / this.viewportScale + this.cameraY };
  }

  private worldToScreen(point: Point): Point {
    return { x: this.offsetX + (point.x - this.cameraX) * this.viewportScale, y: this.offsetY + (point.y - this.cameraY) * this.viewportScale };
  }

  /** Read-only diagnostics for explicit development comparisons. */
  public cameraReviewMetrics() {
    const canvas = this.game.canvas;
    const rect = canvas.getBoundingClientRect();
    const gl = (this.game.renderer as unknown as { gl?: WebGLRenderingContext }).gl;
    const texture = this.worldLayers[0]?.image.texture;
    let maxTexture = 'Canvas';
    try { if (gl && !gl.isContextLost()) maxTexture = String(gl.getParameter(gl.MAX_TEXTURE_SIZE)); } catch { maxTexture = 'unavailable'; }
    return `CSS ${Math.round(rect.width)}×${Math.round(rect.height)} | Canvas ${canvas.width}×${canvas.height} | DPR ${window.devicePixelRatio || 1}\ntexture ${texture?.key ?? 'loading'} ${texture?.source[0]?.width ?? 0}×${texture?.source[0]?.height ?? 0} | GPU max ${maxTexture}\nzoom ${this.cameraZoom.toFixed(2)} | visible width ${Math.round(this.scale.width / Math.max(.001, this.viewportScale))} world px`;
  }

  private updateCamera(deltaMs = 16.7, immediate = false) {
    const focusedSproutSequence = this.sceneSequenceMode && this.sequenceSceneIndex === 0;
    const startFocused = this.longWalkExtendedMode || (this.fullWorldMode && (!this.sceneSequenceMode || focusedSproutSequence));
    const initialZoom = focusedSproutSequence
      ? sproutCameraZoomForViewport(this.scale.width, this.scale.height, this.worldWidth, this.activeWorldHeight, this.sproutReviewWidth)
      : startFocused ? LONG_WALK_ENTRY_CAMERA_ZOOM : 1;
    const zoomReleaseDistance = focusedSproutSequence
      ? routeDistanceAtNode(this.editableRoute, LONG_WALK_SPROUT_CAMERA_RELEASE_NODE)
      : LONG_WALK_ENTRY_ZOOM_OUT_DISTANCE;
    if (focusedSproutSequence) {
      this.sproutRevealProgress = sproutCameraRevealProgress(this.distance, zoomReleaseDistance, this.sproutRevealProgress);
    }
    const rawZoomProgress = focusedSproutSequence ? this.sproutRevealProgress : startFocused
      ? Phaser.Math.Clamp(this.distance / Math.max(1, zoomReleaseDistance), 0, 1)
      : 1;
    const zoomOutProgress = rawZoomProgress * rawZoomProgress * (3 - 2 * rawZoomProgress);
    const activePortalEntry = this.sceneSequenceMode
      ? SECRET_LAND_SCENE_SEQUENCE[this.sequenceSceneIndex]?.portalEntry
      : undefined;
    const portalPose = this.portalEntering && activePortalEntry
      ? starlightPortalEntryPose(this.portalEntryProgress)
      : undefined;
    const routeTravelerPoint = pointAtDistance(this.editableRoute, this.distance);
    const travelerPoint = portalPose ? { ...routeTravelerPoint, ...portalPose.point } : routeTravelerPoint;
    const narrow = this.rigPreviewMode && (this.longWalkExtendedMode || (this.fullWorldMode && (this.sceneSequenceMode ? this.sequenceSceneIndex === 0 : travelerPoint.x <= LONG_WALK_EXTENDED_WIDTH)))
      ? rigPerspective(travelerPoint.y / (LONG_WALK_EXTENDED_HEIGHT / 724), routeWidthAtDistance(this.editableRoute, this.distance)).narrowness
      : 0;
    const entryZoom = initialZoom + (1 - initialZoom) * zoomOutProgress;
    const targetZoom = focusedSproutSequence ? entryZoom : Math.max(entryZoom, 1 + 0.18 * narrow);
    if (!this.cameraInitialized) this.cameraZoom = targetZoom;
    else if (immediate) this.cameraZoom = targetZoom;
    else this.cameraZoom += (targetZoom - this.cameraZoom) * (1 - Math.exp(-Math.max(1, deltaMs) / 1000 * 2.8));
    this.viewportScale = this.baseFitScale * this.cameraZoom;
    const visibleWidth = this.scale.width / this.viewportScale;
    const visibleHeight = this.scale.height / this.viewportScale;
    const maxCameraX = Math.max(this.worldMinX, this.worldWidth - visibleWidth);
    const maxCameraY = Math.max(0, this.activeWorldHeight - visibleHeight);
    const lookAhead = portalPose
      ? 0
      : focusedSproutSequence
      ? LONG_WALK_SPROUT_CAMERA_LOOK_AHEAD + (100 - LONG_WALK_SPROUT_CAMERA_LOOK_AHEAD) * zoomOutProgress
      : this.rigPreviewMode && this.rigMoving ? 100 : 0;
    const focusPoint = portalPose
      ? travelerPoint
      : focusedSproutSequence
      ? pointAtDistance(this.editableRoute, this.distance + this.routeTravelSign * lookAhead)
      : (() => {
        const direction = this.routeAngleAtDistance(this.distance);
        return {
          x: travelerPoint.x + Math.cos(direction) * this.routeTravelSign * lookAhead,
          y: travelerPoint.y + Math.sin(direction) * this.routeTravelSign * lookAhead,
        };
      })();
    // Limit look-ahead on short embedded hosts so the traveler remains visible.
    const focusX = focusedSproutSequence ? travelerPoint.x + Phaser.Math.Clamp(focusPoint.x - travelerPoint.x, -visibleWidth * .3, visibleWidth * .3) : focusPoint.x;
    const focusY = focusedSproutSequence
      ? travelerPoint.y - visibleHeight * .15 * (1 - zoomOutProgress)
        + Phaser.Math.Clamp(focusPoint.y - travelerPoint.y, -visibleHeight * .2, visibleHeight * .2) * zoomOutProgress
      : focusPoint.y;
    const targetX = Math.max(this.worldMinX, Math.min(maxCameraX, focusX - visibleWidth / 2));
    const targetY = Math.max(0, Math.min(maxCameraY, focusY - visibleHeight / 2));
    if (!this.cameraInitialized || immediate) {
      this.cameraX = targetX;
      this.cameraY = targetY;
      this.cameraInitialized = true;
    } else {
      const follow = 1 - Math.exp(-Math.max(1, deltaMs) / 1000 * 9);
      this.cameraX += (targetX - this.cameraX) * follow;
      this.cameraY += (targetY - this.cameraY) * follow;
    }
  }

  private layout() {
    const width = Math.max(1, this.scale.width);
    const height = Math.max(1, this.scale.height);
    const fitScale = Math.max(width / (this.worldWidth - this.worldMinX), height / this.activeWorldHeight);
    this.baseFitScale = fitScale;
    this.viewportScale = fitScale * this.cameraZoom;
    // Keep world origin at the top-left. Oversized viewports are handled by
    // cameraX/cameraY so the start landmark is not cropped by a centered offset.
    this.offsetX = 0;
    this.offsetY = 0;
    this.sceneTransitionCue?.setSize(width, height);

    if (!this.initialPositioned) {
      // The Phaser test route intentionally starts at Sprout Hill. The camera
      // then follows Piki instead of placing the first test frame in the
      // middle of the panorama.
      const debugQuery = this.debugEnabled ? new URLSearchParams(window.location.search) : null;
      const requestedDebugX = Number(debugQuery?.get('debugX'));
      const requestedDebugStart = debugQuery?.get('debugStart') ?? null;
      const previewStart = this.usesPreviewWorld ? new URLSearchParams(window.location.search).get('previewStart') : null;
      const startZone = this.zones.find(zone => zone.id === (previewStart ?? requestedDebugStart));
      this.distance = Number.isFinite(requestedDebugX) && debugQuery?.has('debugX')
        ? routeDistanceAtX(this.editableRoute, Math.max(this.worldMinX, Math.min(this.worldWidth, requestedDebugX)))
        : startZone ? routeDistanceAtX(this.editableRoute, startZone.anchorX) : 0;
      this.initialPositioned = true;
    }

    this.updateCamera(16.7, !this.cameraInitialized);
    this.renderWorldLayers();
    this.renderEnvironmentalLayers(0);
    this.renderThemeClouds();
    this.renderTraveler();
    if (this.routeOverlayEnabled) this.renderDebug();
  }

  private renderWorldLayers() {
    this.backdropLayers.forEach(({ art, image }) => {
      image
        .setPosition(this.offsetX + (art.x - this.cameraX) * this.viewportScale, this.offsetY + (art.y - this.cameraY) * this.viewportScale)
        .setDisplaySize(art.width * this.viewportScale, art.height * this.viewportScale);
    });
    this.worldLayers.forEach(({ art, image }) => {
      image
        .setPosition(this.offsetX + (art.x - this.cameraX) * this.viewportScale, this.offsetY + (art.y - this.cameraY) * this.viewportScale)
        .setDisplaySize(art.width * this.viewportScale, art.height * this.viewportScale);
      if (art.key === 'long-walk-spring-foreground') {
        const transitionPath = this.sceneSequenceMode ? SECRET_LAND_SCENE_SEQUENCE[this.sequenceSceneIndex]?.transitionPath : undefined;
        const exitStart = transitionPath ? routeDistanceAtNode(this.editableRoute, transitionPath.startNode) : Number.POSITIVE_INFINITY;
        const exitEnd = transitionPath ? routeDistanceAtNode(this.editableRoute, transitionPath.endNode) : Number.NEGATIVE_INFINITY;
        const atExit = this.sceneSequenceMode
          ? this.sequenceSceneIndex === 0 && this.sequenceExitAutoWalk && this.distance >= exitStart && this.distance <= exitEnd
          : (() => {
            const exitDistance = routeDistanceAtNode(this.editableRoute, LONG_WALK_EXTENDED_ROUTE.length - 1);
            return this.distance >= exitDistance - 28 && this.distance <= exitDistance + 1;
          })();
        image.setVisible(this.springForegroundMode === 'show' || (this.springForegroundMode === 'auto' && atExit));
      }
    });
    this.aOcclusionLayers.forEach(({ art, image }) => {
      image
        .setPosition(this.offsetX + (art.x - this.cameraX) * this.viewportScale, this.offsetY + (art.y - this.cameraY) * this.viewportScale)
        .setDisplaySize(art.width * this.viewportScale, art.height * this.viewportScale);
    });
    if (this.x0IntegratedLayer) {
      const { art, image } = this.x0IntegratedLayer;
      image
        .setPosition(this.offsetX + (art.x - this.cameraX) * this.viewportScale, this.offsetY + (art.y - this.cameraY) * this.viewportScale)
        .setDisplaySize(art.width * this.viewportScale, art.height * this.viewportScale);
    }
    this.renderPortalForeground();
    if (this.occlusionAExperiment) this.updateAOcclusionBackgroundReveal();
  }

  private renderPortalForeground() {
    const image = this.portalForeground;
    if (!image) return;
    const palaceIndex = SECRET_LAND_SCENE_SEQUENCE.length - 1;
    const art = this.activeSequenceArt;
    const visible = this.sceneSequenceMode && this.sequenceSceneIndex === palaceIndex && Boolean(art);
    image.setVisible(visible);
    if (!visible || !art) return;
    image
      .setPosition(this.offsetX + (art.x - this.cameraX) * this.viewportScale, this.offsetY + (art.y - this.cameraY) * this.viewportScale)
      .setDisplaySize(art.width * this.viewportScale, art.height * this.viewportScale);
  }

  private updateAOcclusionBackgroundReveal() {
    const springPanel = this.worldLayers.find(({ art }) => art.key === 'unified-spring');
    const springStart = UNIFIED_PREVIEW_PANELS.find(panel => panel.key === 'unified-spring')?.x;
    if (!springPanel || springStart === undefined) return;
    // The spring panel is revealed only while Piki is already inside the
    // foreground cover window.  This is a world-coordinate gate, not a
    // camera fade, so walking distance, direction and camera state continue.
    const currentX = pointAtDistance(this.editableRoute, this.distance).x;
    springPanel.image.setVisible(currentX >= springStart - A_OCCLUSION_REVEAL_DISTANCE);
  }

  private renderTraveler() {
    if (this.directionalWalkPreview) {
      this.renderDirectionalTraveler();
      return;
    }
    if (this.rigPreviewMode) {
      this.renderRigTraveler();
      return;
    }
    if (!this.traveler) return;
    const moving = this.targetDistance !== null || Boolean(this.leftKey?.isDown) || Boolean(this.rightKey?.isDown);
    const frameIndex = Math.floor(this.walkedDistance / WALK_FRAME_DISTANCE) % 4 + 1;
    const texture = moving ? `piki-walk-${this.facing}-${String(frameIndex).padStart(2, '0')}` : 'piki-idle-front';
    const footAnchor = moving ? WALK_FOOT_ANCHOR : IDLE_FOOT_ANCHOR;
    this.traveler.setTexture(texture).setOrigin(footAnchor.x, footAnchor.y);
    const point = this.worldToScreen(pointAtDistance(this.editableRoute, this.distance));
    if (import.meta.env.DEV) {
      const worldFoot = pointAtDistance(this.editableRoute, this.distance);
      this.game.canvas.dataset.walkState = JSON.stringify({ ...worldFoot, distance: this.distance, moving, facing: this.facing, frameIndex, cameraX: this.cameraX, scale: this.viewportScale, screenX: point.x, screenY: point.y });
    }
    // The traveler sprite is positioned in screen coordinates after worldToScreen.
    // Keep its intended UI pixel size independent of the panorama/camera zoom.
    const displayWidth = PIKI_SCREEN_WIDTH;
    const displayHeight = displayWidth * (moving ? 1 : 1199 / 1312);
    this.traveler.setPosition(point.x, point.y).setDisplaySize(displayWidth, displayHeight);
    this.traveler.setFlipX(false);
  }

  private renderDirectionalTraveler() {
    if (!this.traveler || !this.directionalCutouts) return;
    this.rigLayers.forEach(layer => layer.sprite.setVisible(false));
    const point = pointAtDistance(this.editableRoute, this.distance);
    const portalEntry = this.sceneSequenceMode ? SECRET_LAND_SCENE_SEQUENCE[this.sequenceSceneIndex]?.portalEntry : undefined;
    const portalPose = this.portalEntering && portalEntry ? starlightPortalEntryPose(this.portalEntryProgress) : undefined;
    const footPoint = portalPose ? { ...point, ...portalPose.point } : point;
    const foot = this.worldToScreen(footPoint);
    const scale = this.rigProjectedScale(point, this.distance) / RIG_SCREEN_SCALE * (1536 / 1254) * (portalPose?.scale ?? 1);
    const moving = this.rigMoving;
    if (import.meta.env.DEV) this.game.canvas.dataset.walkDirection = this.walkDirection;
    Object.values(this.directionalCutouts).forEach(set => [set.leftLeg, set.rightLeg, set.body].forEach(sprite => sprite.setVisible(false)));

    if (this.walkDirection === 'left' || this.walkDirection === 'right') {
      const frameIndex = moving ? Math.floor(this.walkedDistance / WALK_FRAME_DISTANCE) % 4 + 1 : 2;
      this.traveler
        .setTexture(`piki-walk-${this.walkDirection}-${String(moving ? frameIndex : 2).padStart(2, '0')}`)
        .setOrigin(WALK_FOOT_ANCHOR.x, WALK_FOOT_ANCHOR.y)
        .setPosition(foot.x, foot.y)
        .setDisplaySize(PIKI_SCREEN_WIDTH * scale, PIKI_SCREEN_WIDTH * scale)
        .setAlpha(portalPose?.alpha ?? 1)
        .setFlipX(false)
        .setVisible(true);
      return;
    }

    this.traveler.setVisible(false);
    const set = this.directionalCutouts[this.walkDirection];
    const artboard = 1254;
    const left = foot.x - artboard * 0.5 * scale;
    const top = foot.y - 1198 * scale;
    const swing = moving ? Math.sin(this.rigWalkCycle * Math.PI * 2) * 13 : 0;
    const placeLeg = (sprite: Phaser.GameObjects.Image, pivot: readonly [number, number], rotation: number) => {
      sprite.setPosition(left + pivot[0] * scale, top + pivot[1] * scale)
        .setDisplaySize(artboard * scale, artboard * scale)
        .setAngle(rotation)
        .setAlpha(portalPose?.alpha ?? 1)
        .setVisible(true);
    };
    // Front/back preview assets are whole-leg cutouts. Keep the torso steady
    // and use only a restrained alternating hip swing; this is not knee IK or
    // validated foot locking.
    placeLeg(set.leftLeg, set.leftPivot, swing);
    placeLeg(set.rightLeg, set.rightPivot, -swing);
    set.body.setPosition(left, top).setDisplaySize(artboard * scale, artboard * scale).setAlpha(portalPose?.alpha ?? 1).setVisible(true);
  }

  private renderDebug() {
    if (!this.debugLayer) return;
    if (!this.debugEnabled && !this.routeOverlayEnabled) {
      this.debugLayer.clear().setVisible(false);
      this.themeDebugLabels.forEach(label => label.setVisible(false));
      this.debugText?.setVisible(false);
      return;
    }
    this.debugLayer.clear();
    this.debugLayer.setVisible(!this.debugCleanView);
    this.themeDebugLabels.forEach(label => label.setVisible(!this.debugCleanView && (!this.rigPreviewMode || this.rigReviewUiVisible)));
    if (this.debugText) this.debugText.setVisible(!this.debugCleanView && (!this.rigPreviewMode || (this.rigDebugTextVisible && this.rigReviewUiVisible)));
    if (!this.debugCleanView) {
    if ((this.fullWorldMode || this.longWalkExtendedMode) && this.rigPreviewMode && this.rigDebugLayers.walkArea) {
      for (const polygon of [...this.effectiveWalkablePolygons(), ...(this.areaDraft ? [this.areaDraft] : [])]) {
        const artData = this.sceneSequenceMode
          ? this.activeSequenceArt?.key === polygon.artKey ? this.activeSequenceArt : undefined
          : FULL_WORLD_ART.find(art => art.key === polygon.artKey);
        const art = artData && this.areaProjectionAt({ x: artData.x + 1, y: artData.y + 1 });
        if (!art || !polygon.points.length) continue;
        this.debugLayer.lineStyle(2, 0x00d5ff, 0.95);
        this.debugLayer.beginPath();
        polygon.points.forEach((vertex, index) => {
          const screen = this.worldToScreen(nativeToWorld(vertex, art));
          if (index === 0) this.debugLayer?.moveTo(screen.x, screen.y); else this.debugLayer?.lineTo(screen.x, screen.y);
        });
        if (polygon !== this.areaDraft) this.debugLayer.closePath();
        this.debugLayer.strokePath();
      }
    }
    // Route widths are editing hints, not measured walkable terrain. Showing
    // them as a green area obscures the art and suggests false validation.
    if (!this.rigPreviewMode) {
      this.debugLayer.lineStyle(1, 0x65c878, 0.28);
      for (let distance = 0; distance <= routeLength(this.editableRoute); distance += 35) {
        const point = this.worldToScreen(pointAtDistance(this.editableRoute, distance));
        this.debugLayer.fillStyle(0x65c878, 0.18);
        this.debugLayer.fillCircle(point.x, point.y, routeWidthAtDistance(this.editableRoute, distance) * this.viewportScale / 2);
      }
    }
    if (!this.rigPreviewMode || this.rigDebugLayers.routeLine) {
    this.debugLayer.lineStyle(3, 0x43a85d, 0.95);
    this.debugLayer.beginPath();
    routeSamples(this.editableRoute).forEach((routeSample, index) => {
      const point = this.worldToScreen(routeSample);
      if (index === 0) this.debugLayer?.moveTo(point.x, point.y); else this.debugLayer?.lineTo(point.x, point.y);
    });
    this.debugLayer.strokePath();
    if (this.rigPreviewMode && (this.fullWorldMode || this.longWalkExtendedMode)) routeSamples(this.editableRoute).forEach((sample, index) => {
      if (index % 4 !== 0) return;
      const art = this.areaProjectionAt(sample);
      const status = art ? walkableStatus(sample, art, this.effectiveWalkablePolygons()) : 'unknown';
      const screen = this.worldToScreen(sample);
      this.debugLayer?.fillStyle(status === 'inside' ? 0x43e39b : status === 'outside' ? 0xff4a50 : 0xffc451, 0.95);
      this.debugLayer?.fillCircle(screen.x, screen.y, 3);
    });
    this.editableRoute.forEach(routePoint => {
      const point = this.worldToScreen(routePoint);
      const blocked = !this.isWalkablePoint(routePoint);
      this.debugLayer?.fillStyle(blocked ? 0xff5964 : 0xffd35a, 1);
      this.debugLayer?.fillCircle(point.x, point.y, this.selectedRouteIndex !== null && this.editableRoute[this.selectedRouteIndex] === routePoint ? 9 : 6);
    });
    }
    if (this.rigPreviewMode && this.rigDebugLayers.stairBranch && (this.longWalkExtendedMode || (this.fullWorldMode && (!this.sceneSequenceMode || this.sequenceSceneIndex === 0)))) {
      this.debugLayer.lineStyle(2, 0xe2aa48, 0.9);
      this.debugLayer.beginPath();
      LONG_WALK_STAIR_BRANCH.forEach((node, index) => {
        const point = this.worldToScreen(node);
        if (index === 0) this.debugLayer?.moveTo(point.x, point.y);
        else this.debugLayer?.lineTo(point.x, point.y);
      });
      this.debugLayer.strokePath();
    }
    (this.usesPreviewWorld ? [] : blockedZones).forEach(zone => {
      const topLeft = this.worldToScreen({ x: zone.x, y: zone.y });
      this.debugLayer?.fillStyle(0x39a9d6, 0.24);
      this.debugLayer?.fillRect(topLeft.x, topLeft.y, zone.width * this.viewportScale, zone.height * this.viewportScale);
    });
    this.zones.forEach(zone => {
      const top = this.worldToScreen({ x: zone.entryX, y: 84 });
      this.debugLayer?.lineStyle(2, 0xffa34d, 0.8);
      this.debugLayer?.lineBetween(top.x, top.y, top.x, this.scale.height - 20);
    });
    if ((this.longWalkExtendedMode || this.fullWorldMode) && (!this.rigPreviewMode || this.rigDebugLayers.anchors)) {
      const entry = this.worldToScreen(this.editableRoute[0]);
      const exitPoint = this.fullWorldMode && !this.sceneSequenceMode
        ? pointAtDistance(this.editableRoute, routeDistanceAtNode(this.editableRoute, LONG_WALK_EXTENDED_ROUTE.length - 1))
        : this.editableRoute[this.editableRoute.length - 1];
      const exit = this.worldToScreen(exitPoint);
      this.debugLayer.fillStyle(0x61e294, 1);
      this.debugLayer.fillCircle(entry.x, entry.y, 10);
      this.debugLayer.lineStyle(2, 0x61e294, 1);
      this.debugLayer.strokeCircle(entry.x, entry.y, 15);
      this.debugLayer.fillStyle(0xf24ed4, 1);
      this.debugLayer.fillCircle(exit.x, exit.y, 10);
      this.debugLayer.lineStyle(2, 0xf24ed4, 1);
      this.debugLayer.strokeCircle(exit.x, exit.y, 15);
      if (this.fullWorldMode && !this.sceneSequenceMode) {
        const nextEntry = this.worldToScreen(pointAtDistance(this.editableRoute, routeDistanceAtNode(this.editableRoute, LONG_WALK_EXTENDED_ROUTE.length)));
        this.debugLayer.fillStyle(0xffa34d, 1);
        this.debugLayer.fillCircle(nextEntry.x, nextEntry.y, 8);
        this.debugLayer.lineStyle(2, 0xffa34d, 1);
        this.debugLayer.strokeCircle(nextEntry.x, nextEntry.y, 13);
      }
    }
    this.zones.forEach((zone, index) => {
      const label = this.themeDebugLabels[index];
      const screenPoint = this.worldToScreen({ x: (zone.visualStartX + zone.visualEndX) / 2, y: this.cameraY + 150 / this.viewportScale });
      label?.setPosition(screenPoint.x, screenPoint.y);
      label?.setVisible((!this.rigPreviewMode || this.rigReviewUiVisible) && screenPoint.x >= -80 && screenPoint.x <= this.scale.width + 80);
    });
    const foot = this.worldToScreen(pointAtDistance(this.editableRoute, this.distance));
    this.debugLayer.lineStyle(3, 0xff4f6d, 1);
    this.debugLayer.strokeCircle(foot.x, foot.y, 9);
    if (this.rigPreviewMode && this.rigDebugEnabled) {
      this.rigContacts.filter(contact => contact.side === 'near' ? this.rigDebugLayers.nearFoot : this.rigDebugLayers.farFoot).forEach(contact => {
        this.debugLayer?.lineStyle(2, contact.support ? 0x4be0a0 : 0xf39c5a, 0.95);
        this.debugLayer?.lineBetween(contact.target.x, contact.target.y, contact.ankle.x, contact.ankle.y);
        this.debugLayer?.fillStyle(contact.support ? 0x4be0a0 : 0xf39c5a, 1);
        this.debugLayer?.fillCircle(contact.target.x, contact.target.y, 5);
        this.debugLayer?.lineStyle(2, 0xff4f6d, 1);
        this.debugLayer?.strokeCircle(contact.ankle.x, contact.ankle.y, 7);
        const soleColor = !contact.support ? 0xf3b35a : contact.soleArea === 'inside' ? 0x4be0a0 : contact.soleArea === 'outside' ? 0xff4f6d : 0xffc451;
        this.debugLayer?.lineStyle(3, soleColor, 1);
        this.debugLayer?.lineBetween(contact.sole[0].x, contact.sole[0].y, contact.sole[1].x, contact.sole[1].y);
      });
    }
    }
    const theme = this.zones.find(zone => {
      const point = pointAtDistance(this.editableRoute, this.distance);
      return point.x >= zone.entryX && point.x <= zone.endX;
    });
    if (theme && theme.id !== this.lastThemeId) {
      this.lastThemeId = theme.id;
      window.dispatchEvent(new CustomEvent('pikipick:phaser-theme-changed', { detail: { id: theme.id, label: theme.label } }));
    }
    if (this.debugText) {
      const worldRange = this.usesPreviewWorld ? `${this.worldMinX}..${this.worldWidth}` : `${this.worldWidth}`;
      const rigLine = this.rigPreviewMode
        ? `\nV3 rig: ${this.rigPaused ? 'paused' : 'playing'} | speed: ${this.rigSpeed}px/s | IK error: ${this.rigMaxError.toFixed(2)}px | root offset: ${(this.rigRootOffset * RIG_SCREEN_SCALE * this.rigDisplayScale).toFixed(2)}px`
        : '';
      this.debugText.setText(rigLine + `DEBUG  path points: ${this.editableRoute.length}  |  world: ${worldRange} x ${this.activeWorldHeight}\nzone: ${theme?.label ?? '연결 구간'}  |  cameraX: ${Math.round(this.cameraX)}\nwalk width: ${Math.round(routeWidthAtDistance(this.editableRoute, this.distance))}px  |  blue = blocked\nfoot contact: (${Math.round(pointAtDistance(this.editableRoute, this.distance).x)}, ${Math.round(pointAtDistance(this.editableRoute, this.distance).y)})\nYellow: drag  |  Double-click: add  |  Alt-click: delete\nRed ring: foot contact`);
    }
  }
}

export function SecretLandPhaserScene({ embedded = false, openOverlay, closeOverlay }: { embedded?: boolean; openOverlay?: (close: () => void) => void; closeOverlay?: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const query = new URLSearchParams(window.location.search);
  const showCameraMetrics = import.meta.env.DEV && query.get('cameraMetrics') === '1';
  const embeddedMode = embedded;
  const directionalWalkPreview = embeddedMode && import.meta.env.DEV && query.get('directionalWalk') === '1';
  const debugEnabled = !embeddedMode && import.meta.env.DEV && query.get('debug') === 'route';
  const devWalkTestMode = isExplicitDevWalkReviewEnabled(window.location.search, import.meta.env.DEV);
  const longWalkPrototypeMode = devWalkTestMode && query.get('prototypeLongWalk') === '1';
  const longWalkExtendedMode = devWalkTestMode && query.get('prototypeLongWalk') === '2';
  const remainingThemesMode = devWalkTestMode && query.get('prototypeLongWalk') === '3' && query.get('previewRemaining') === '1';
  const feature098AMode = devWalkTestMode && query.get('prototypeLongWalk') === '5';
  const rigPreviewMode = !embeddedMode && devWalkTestMode && query.get('prototypeRig') === '1';
  const routeEditorEnabled = import.meta.env.DEV && longWalkExtendedMode && query.get('routeEdit') === '1';
  const requestedLongWalk = query.get('prototypeLongWalk');
  const fullWorldMode = embeddedMode || (devWalkTestMode && (
    requestedLongWalk === '6' || (rigPreviewMode && !requestedLongWalk)
  ));
  const usesLongWalkPrototype = longWalkPrototypeMode || longWalkExtendedMode;
  const panoramaPreviewMode = devWalkTestMode && !usesLongWalkPrototype && !remainingThemesMode && !feature098AMode && !fullWorldMode && query.get('previewPanorama') === '1';
  const unifiedPreviewMode = devWalkTestMode && !usesLongWalkPrototype && !remainingThemesMode && !feature098AMode && !fullWorldMode && !panoramaPreviewMode && query.get('previewUnified') === '1';
  const [debugRouteText, setDebugRouteText] = useState('경로점을 드래그하면 좌표가 여기에 표시됩니다.');
  const [cameraMetrics, setCameraMetrics] = useState('카메라 정보를 불러오는 중');
  const [copyStatus, setCopyStatus] = useState('');
  const [currentTheme, setCurrentTheme] = useState('새싹 언덕');
  const [rigSpeed, setRigSpeed] = useState<number>(200);
  const [rigPaused, setRigPaused] = useState(false);
  const [rigDebug, setRigDebug] = useState(query.get('rigDebug') === '1');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewVisible, setReviewVisible] = useState(true);
  const [debugTextVisible, setDebugTextVisible] = useState(false);
  const [springForeground, setSpringForeground] = useState<'auto' | 'show' | 'hide'>('auto');
  const [rigLayersVisible, setRigLayersVisible] = useState({ walkArea: true, routeLine: true, nearFoot: true, farFoot: true, anchors: true, stairBranch: false });
  const [areaStatus, setAreaStatus] = useState({ editing: false, polygons: 0, vertices: 0 });
  const [surfaceWarning, setSurfaceWarning] = useState('');
  const [initialRewards, setInitialRewards] = useState<RewardSnapshot | null>(null);
  const [initialRewardsReady, setInitialRewardsReady] = useState(!embeddedMode || devWalkTestMode);
  const [lockedThemeNotice, setLockedThemeNotice] = useState<LockedThemeNotice | null>(null);
  const lockNoticeOpen = useRef(false);
  const overlayCallbacks = useRef({ openOverlay, closeOverlay });
  overlayCallbacks.current = { openOverlay, closeOverlay };
  const [unlockedThemeNotice, setUnlockedThemeNotice] = useState<UnlockedThemeNotice | null>(null);

  useEffect(() => {
    let unlockTimer = 0;
    const handleLockedAttempt = (event: Event) => {
      if (!lockNoticeOpen.current) {
        lockNoticeOpen.current = true;
        overlayCallbacks.current.openOverlay?.(() => { lockNoticeOpen.current = false; setLockedThemeNotice(null); });
      }
      setLockedThemeNotice((event as CustomEvent<LockedThemeNotice>).detail);
    };
    const handleThemeUnlocked = (event: Event) => {
      const detail = (event as CustomEvent<UnlockedThemeNotice>).detail;
      setUnlockedThemeNotice(detail);
      window.clearTimeout(unlockTimer);
      unlockTimer = window.setTimeout(() => setUnlockedThemeNotice(null), 2800);
    };
    window.addEventListener('pikipick:secret-land-locked-attempt', handleLockedAttempt);
    window.addEventListener('pikipick:secret-land-theme-unlocked', handleThemeUnlocked);
    return () => {
      window.clearTimeout(unlockTimer);
      window.removeEventListener('pikipick:secret-land-locked-attempt', handleLockedAttempt);
      window.removeEventListener('pikipick:secret-land-theme-unlocked', handleThemeUnlocked);
    };
  }, []);

  useEffect(() => {
    if (!embeddedMode || devWalkTestMode) {
      setInitialRewardsReady(true);
      return undefined;
    }
    let active = true;
    void learningRecordingService.readRewards().then(snapshot => {
      if (!active) return;
      setInitialRewards(snapshot);
      setInitialRewardsReady(true);
    });
    return () => { active = false; };
  }, [embeddedMode, devWalkTestMode]);

  const sendRigControl = (detail: { speed?: number; paused?: boolean; step?: boolean; reset?: boolean; debug?: boolean; debugText?: boolean; reviewUi?: boolean; springForeground?: 'auto' | 'show' | 'hide'; layers?: Partial<RigDebugLayers> }) => {
    window.dispatchEvent(new CustomEvent('pikipick:rig-control', { detail }));
  };

  useEffect(() => {
    if (!debugEnabled && !routeEditorEnabled) return undefined;
    const handleRouteUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: string }>).detail;
      if (detail?.text) setDebugRouteText(detail.text);
    };
    const handleRouteCopied = (event: Event) => {
      const success = (event as CustomEvent<{ success?: boolean }>).detail?.success;
      setCopyStatus(success ? '복사됨' : '브라우저 클립보드 권한을 확인하세요.');
    };
    const handleThemeChanged = (event: Event) => {
      const label = (event as CustomEvent<{ label?: string }>).detail?.label;
      if (label) setCurrentTheme(label);
    };
    window.addEventListener('pikipick:phaser-route-updated', handleRouteUpdate);
    window.addEventListener('pikipick:phaser-route-copied', handleRouteCopied);
    window.addEventListener('pikipick:phaser-theme-changed', handleThemeChanged);
    return () => {
      window.removeEventListener('pikipick:phaser-route-updated', handleRouteUpdate);
      window.removeEventListener('pikipick:phaser-route-copied', handleRouteCopied);
      window.removeEventListener('pikipick:phaser-theme-changed', handleThemeChanged);
    };
  }, [debugEnabled, routeEditorEnabled]);

  useEffect(() => {
    if (!rigPreviewMode) return undefined;
    const handleThemeChanged = (event: Event) => {
      const label = (event as CustomEvent<{ label?: string }>).detail?.label;
      if (label) setCurrentTheme(label);
    };
    window.addEventListener('pikipick:phaser-theme-changed', handleThemeChanged);
    const handleSurfaceWarning = (event: Event) => setSurfaceWarning((event as CustomEvent<string>).detail);
    window.addEventListener('pikipick:rig-surface-warning', handleSurfaceWarning);
    return () => {
      window.removeEventListener('pikipick:phaser-theme-changed', handleThemeChanged);
      window.removeEventListener('pikipick:rig-surface-warning', handleSurfaceWarning);
    };
  }, [rigPreviewMode]);

  useEffect(() => {
    if (!fullWorldMode || !rigPreviewMode) return undefined;
    const handle = (event: Event) => setAreaStatus((event as CustomEvent<typeof areaStatus>).detail);
    window.addEventListener('pikipick:walkable-area-status', handle);
    return () => window.removeEventListener('pikipick:walkable-area-status', handle);
  }, [fullWorldMode, rigPreviewMode]);

  useEffect(() => {
    if (devWalkTestMode) return undefined;
    let active = true;
    const syncRewards = async () => {
      const snapshot = await learningRecordingService.readRewards();
      if (active && snapshot) window.dispatchEvent(new CustomEvent('pikipick:rewards-updated', { detail: snapshot }));
    };
    void syncRewards();
    const timer = window.setInterval(() => void syncRewards(), 5000);
    const handleThemeChanged = (event: Event) => {
      if (devWalkTestMode) return;
      const detail = (event as CustomEvent<{ id?: string; autoWalk?: boolean; canDiscover?: boolean }>).detail;
      if (detail?.autoWalk || !detail?.canDiscover) return;
      const id = detail?.id;
      const slugs: Record<string, string> = { sprout: 'sprout-hill', spring: 'magic-spring', bridge: 'rainbow-bridge', castle: 'cloud-garden', gate: 'starlight-palace' };
      if (id && slugs[id]) {
        void learningRecordingService.markThemeDiscovered(slugs[id]).then(snapshot => {
          if (snapshot) window.dispatchEvent(new CustomEvent('pikipick:rewards-updated', { detail: snapshot }));
        });
      }
    };
    window.addEventListener('pikipick:phaser-theme-changed', handleThemeChanged);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('pikipick:phaser-theme-changed', handleThemeChanged);
    };
  }, [devWalkTestMode]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !initialRewardsReady || gameRef.current) return undefined;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host,
      transparent: false,
      backgroundColor: '#8fd0eb',
      scene: [new SproutHillScene({ embedded: embeddedMode, initialRewards })],
      scale: { mode: Phaser.Scale.RESIZE, width: 1280, height: 720 },
      render: { antialias: true, roundPixels: true },
    });
    gameRef.current = game;
    const resizeToHost = () => {
      const rect = host.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      if (width > 0 && height > 0 && (game.scale.width !== width || game.scale.height !== height)) {
        game.scale.resize(width, height);
      }
    };
    const resizeObserver = new ResizeObserver(resizeToHost);
    resizeObserver.observe(host);
    resizeToHost();
    return () => {
      resizeObserver.disconnect();
      game.destroy(true);
      if (gameRef.current === game) gameRef.current = null;
    };
  }, [embeddedMode, initialRewards, initialRewardsReady]);

  useEffect(() => {
    if (!showCameraMetrics) return undefined;
    const read = () => {
      try {
        const scene = gameRef.current?.scene.getScene('sprout-hill') as SproutHillScene | undefined;
        if (scene?.sys.isActive()) setCameraMetrics(scene.cameraReviewMetrics());
      } catch { /* The game may still be starting or shutting down. */ }
    };
    read();
    const timer = window.setInterval(read, 500);
    return () => window.clearInterval(timer);
  }, [showCameraMetrics]);

  const SceneRoot = embeddedMode ? 'div' : 'main';
  return <SceneRoot className={`secret-land-phaser${embeddedMode ? ' secret-land-phaser--embedded' : ''}`} aria-label="피키픽 비밀나라 Phaser 탐험 화면">
    <div ref={hostRef} className="secret-land-phaser__canvas" />
    {directionalWalkPreview && <div className="secret-land-phaser__directional-review" role="status">4방향 보행 검수 · 정면/후면은 컷아웃 다리 스윙 미리보기</div>}
    {embeddedMode && unlockedThemeNotice && <div className="lxp-secret__unlock-celebration" role="status" aria-live="polite">
      <strong>{unlockedThemeNotice.label}이(가) 열렸어요!</strong>
      <span>{unlockedThemeNotice.earnedBadgeCount}개 배지 · 피키가 새 길로 걸어가요</span>
    </div>}
    {embeddedMode && lockedThemeNotice && <div className="lxp-secret__lock-notice" role="dialog" aria-modal="false" aria-label="잠긴 탐험지 안내" onClick={event => event.stopPropagation()}>
      <strong>{lockedThemeNotice.label}</strong>
      <span>{lockedThemeNotice.ruleActive && lockedThemeNotice.requiredBadgeCount !== null
        ? `배지 ${lockedThemeNotice.earnedBadgeCount} / ${lockedThemeNotice.requiredBadgeCount}개를 모으면 열려요.`
        : '아직 열리지 않은 탐험지예요. 배지를 모아 조건을 확인해 보세요.'}</span>
      <button type="button" onClick={() => { if (overlayCallbacks.current.closeOverlay) overlayCallbacks.current.closeOverlay(); else { lockNoticeOpen.current = false; setLockedThemeNotice(null); } }}>닫기</button>
    </div>}
    {showCameraMetrics && <output className="secret-land-phaser__camera-metrics">{cameraMetrics}</output>}
    {embeddedMode && !initialRewardsReady && <div className="secret-land-phaser__loading" role="status">탐험길을 준비하고 있어요.</div>}
    {!embeddedMode && <div className="secret-land-phaser__hud">
      <div>
        <span>피키픽 비밀나라</span>
        <h1>{remainingThemesMode ? '마법 샘부터 별빛 궁전까지 검수' : longWalkExtendedMode ? '확장 장거리 숲길 검수' : longWalkPrototypeMode ? '장거리 보행로 시제품 검수' : panoramaPreviewMode ? '연속 파노라마 검수 중' : unifiedPreviewMode ? '통합 지형 검수 중' : '다섯 테마 탐험길'}</h1>
        <p>{remainingThemesMode ? '마법 샘에서 다리를 건너 구름 정원과 별빛 궁전까지 걸어가요' : longWalkExtendedMode ? '새싹 언덕을 내려와 긴 숲길을 지나 마법 샘으로 걸어가요' : longWalkPrototypeMode ? '새싹 언덕에서 마법 샘까지 긴 길을 걸어 확인해요' : panoramaPreviewMode ? '하나의 길을 따라 별빛 궁전까지 걸어가요' : unifiedPreviewMode ? '미검증 연결 경계 앞에서 멈춰요' : '방향키 또는 보행 가능한 길을 눌러 이동해요'}</p>
      </div>
      <a href="/play/world">기존 비밀나라로 돌아가기</a>
    </div>}
    {!embeddedMode && debugEnabled && <aside className="secret-land-phaser__debug-controls" aria-label="Phaser 경로 디버그 편집기">
      <details>
        <summary>경로 편집 도구 · {currentTheme}</summary>
        <div className="secret-land-phaser__debug-actions">
          <button type="button" onClick={() => window.dispatchEvent(new Event('pikipick:copy-phaser-route'))}>경로 좌표 복사</button>
          <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('pikipick:adjust-phaser-route-width', { detail: { delta: -8 } }))}>폭 −</button>
          <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('pikipick:adjust-phaser-route-width', { detail: { delta: 8 } }))}>폭 +</button>
        </div>
        {copyStatus && <span>{copyStatus}</span>}
        <pre>{debugRouteText}</pre>
      </details>
    </aside>}
    {!embeddedMode && rigPreviewMode && <>
      <div className="secret-land-phaser__review-toggle">
        {reviewVisible && <button type="button" aria-expanded={reviewOpen} onClick={() => setReviewOpen(!reviewOpen)}>검수 설정</button>}
        <button type="button" onClick={() => { const next = !reviewVisible; setReviewVisible(next); sendRigControl({ reviewUi: next }); }}>{reviewVisible ? '검수 UI 숨기기' : '검수 UI 보이기'}</button>
      </div>
      {reviewVisible && reviewOpen && <aside className="secret-land-phaser__rig-controls" aria-label="V3 리그 검수 설정">
        <strong>V3 Rig Review · {currentTheme}</strong>
        {surfaceWarning && <span role="status">{surfaceWarning}</span>}
        <div className="secret-land-phaser__rig-row">
          <button type="button" aria-pressed={debugTextVisible} onClick={() => { const next = !debugTextVisible; setDebugTextVisible(next); if (next && !rigDebug) { setRigDebug(true); sendRigControl({ debug: true, debugText: next }); } else sendRigControl({ debugText: next }); }}>DEBUG 정보 {debugTextVisible ? '숨기기' : '보기'}</button>
          <button type="button" onClick={() => { setRigPaused(true); sendRigControl({ paused: true, step: true }); }}>1 프레임</button>
          <label>샘 전경 <select aria-label="샘 전경 비교" value={springForeground} onChange={event => { const next = event.target.value as 'auto' | 'show' | 'hide'; setSpringForeground(next); sendRigControl({ springForeground: next }); }}><option value="auto">자동</option><option value="show">항상 표시</option><option value="hide">숨기기</option></select></label>
        </div>
      {fullWorldMode && <div className="secret-land-phaser__rig-row">
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('pikipick:walkable-area-control', { detail: { action: 'edit' } }))}>{areaStatus.editing ? '영역 편집 종료' : '영역 그리기'}</button>
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('pikipick:walkable-area-control', { detail: { action: 'undo' } }))}>점 취소</button>
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('pikipick:walkable-area-control', { detail: { action: 'finish' } }))}>영역 저장</button>
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('pikipick:walkable-area-control', { detail: { action: 'remove-last' } }))}>마지막 영역 삭제</button>
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('pikipick:walkable-area-control', { detail: { action: 'export' } }))}>영역 JSON</button>
        <span>추가 영역 {areaStatus.polygons} · 점 {areaStatus.vertices} · 첫 원화는 프로젝트 경계 사용 · 초록 안 / 빨강 밖 / 노랑 미지정</span>
      </div>}
      {rigDebug && <div className="secret-land-phaser__rig-row">
        {([['walkArea', '보행 경계'], ['routeLine', '경로'], ['nearFoot', '가까운 발'], ['farFoot', '먼 발'], ['anchors', '출입점'], ['stairBranch', '계단 분기']] as const).map(([key, label]) =>
          <button type="button" key={key} aria-pressed={rigLayersVisible[key]} onClick={() => {
            const next = { ...rigLayersVisible, [key]: !rigLayersVisible[key] };
            setRigLayersVisible(next);
            sendRigControl({ layers: next });
          }}>{label} {rigLayersVisible[key] ? 'ON' : 'OFF'}</button>)}
      </div>}
      <div className="secret-land-phaser__rig-row secret-land-phaser__rig-themes">
        {[['sprout', '새싹 언덕'], ['spring', '마법 샘'], ['bridge', '무지개 다리'], ['castle', '구름 정원'], ['gate', '별빛 궁전']].map(([id, label]) => <button key={id} type="button" onClick={() => window.dispatchEvent(new CustomEvent('pikipick:rig-theme-jump', { detail: { id } }))}>{label}</button>)}
      </div>
      {routeEditorEnabled && <div className="secret-land-phaser__rig-row">
        <span>경로점 드래그 · 초록=보행 중심선 · 파랑=물/보행 금지 · 초록/분홍=Entry/Exit</span>
        <button type="button" onClick={() => window.dispatchEvent(new Event('pikipick:download-phaser-route'))}>현재 경로 JSON 저장</button>
      </div>}
      </aside>}
      {reviewVisible && <div className="secret-land-phaser__rig-bar" aria-label="검수 빠른 조작">
        <button type="button" onClick={() => { const next = !rigPaused; setRigPaused(next); sendRigControl({ paused: next }); }}>{rigPaused ? '재생' : '일시정지'}</button>
        <button type="button" onClick={() => { setRigPaused(false); setRigDebug(false); sendRigControl({ reset: true, paused: false, debug: false }); }}>처음으로</button>
        <label>속도 <select aria-label="이동 속도" value={rigSpeed} onChange={event => { const speed = Number(event.target.value); setRigSpeed(speed); sendRigControl({ speed }); }}>{RIG_REVIEW_SPEEDS.map(speed => <option key={speed} value={speed}>{speed}px/s</option>)}</select></label>
        <button type="button" className={rigDebug ? 'is-active' : ''} onClick={() => { const next = !rigDebug; setRigDebug(next); sendRigControl({ debug: next }); }}>{rigDebug ? '디버그 끄기' : '디버그 켜기'}</button>
        {surfaceWarning && <button type="button" onClick={() => setSurfaceWarning('')} aria-label="이동 제한 안내 닫기">{surfaceWarning} ✕</button>}
      </div>}
    </> }
  </SceneRoot>;
}
