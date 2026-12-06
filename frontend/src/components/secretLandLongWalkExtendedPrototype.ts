import longWalkExtendedPrototype from '../assets/secret-land/phaser-world-v1/long-walk-prototype-v2/sprout-spring-long-walk-extended-v1.png';
import longWalkExtendedPrototype2x from '../assets/secret-land/phaser-world-v1/long-walk-prototype-v2/sprout-spring-long-walk-extended-v1-2x.png';
import walkableSource from './secretLandLongWalkWalkable.json';

/**
 * FEATURE-095: a development-only extension of FEATURE-094.
 *
 * Unlike the first technical prototype, this art was generated as one painted
 * canvas with a longer lower forest trail, a gentle grassy rise and a flower
 * forest before the Magic Spring approach. It deliberately does not replace
 * the operating world or the FEATURE-094 comparison asset.
 */
export const LONG_WALK_EXTENDED_HEIGHT = 1200;
export const LONG_WALK_EXTENDED_WIDTH = 3600;
export const LONG_WALK_ENTRY_CAMERA_ZOOM = 1.52;
export const LONG_WALK_ENTRY_ZOOM_OUT_DISTANCE = 900;
// The V3 scene-sequence camera starts on the rear forest trail, then opens
// until the route reaches the broad foreground road at the measured node.
export const LONG_WALK_SPROUT_CAMERA_START_ZOOM = 2.35;
export const LONG_WALK_SPROUT_CAMERA_LOOK_AHEAD = 150;
export const LONG_WALK_SPROUT_CAMERA_REFERENCE_VIEWPORT = { width: 1440, height: 900 } as const;
// Width in world pixels of the initial rear forest framing.
export const LONG_WALK_SPROUT_INITIAL_VIEW_WIDTH = 540;
export const SPROUT_CAMERA_REVIEW_WIDTHS = { A: 750, B: 900, C: 1000 } as const;

/** Only explicit development review parameters affect the live world. */
export function sproutCameraReviewWidth(search: string, development: boolean) {
  if (!development) return LONG_WALK_SPROUT_INITIAL_VIEW_WIDTH;
  const choice = new URLSearchParams(search).get('cameraFrame');
  return choice === 'A' || choice === 'B' || choice === 'C'
    ? SPROUT_CAMERA_REVIEW_WIDTHS[choice]
    : LONG_WALK_SPROUT_INITIAL_VIEW_WIDTH;
}

export function canUseHighResolutionTexture(requested: boolean, supported: boolean, loaded: boolean, uploaded: boolean) {
  return requested && supported && loaded && uploaded;
}
export const LONG_WALK_FAR_CHARACTER_SCALE = 0.55;
// The actual route already supplies its perspective scale. Keep the rear-path
// character at that authored size instead of applying an extra global-looking bump.
export const LONG_WALK_SPROUT_CHARACTER_SCALE_MULTIPLIER = 1;

/**
 * Keeps the authored first forest-path framing consistent when the same
 * scene is shown in the shorter dashboard host. Character world scale stays
 * on its route-depth calculation; the camera projects the whole scene.
 */
export function sproutCameraZoomForViewport(
  viewportWidth: number,
  viewportHeight: number,
  worldWidth = LONG_WALK_EXTENDED_WIDTH,
  worldHeight = LONG_WALK_EXTENDED_HEIGHT,
  initialViewWidth = LONG_WALK_SPROUT_INITIAL_VIEW_WIDTH,
) {
  const width = Math.max(1, viewportWidth);
  const height = Math.max(1, viewportHeight);
  const fitScale = Math.max(width / Math.max(1, worldWidth), height / Math.max(1, worldHeight));
  return Math.max(1, width / (fitScale * Math.max(1, initialViewWidth)));
}

/** Once the foreground is revealed, backtracking does not restart the intro. */
export function sproutCameraRevealProgress(distance: number, releaseDistance: number, previous: number) {
  const progress = Math.max(0, Math.min(1, distance / Math.max(1, releaseDistance)));
  return Math.max(previous, progress);
}
const SOURCE_WIDTH = 2172;
const SOURCE_HEIGHT = 724;
const SCALE = LONG_WALK_EXTENDED_HEIGHT / SOURCE_HEIGHT;

export const LONG_WALK_EXTENDED_ART = {
  key: 'sprout-spring-long-walk-extended-v1',
  src: longWalkExtendedPrototype,
  x: 0,
  y: 0,
  width: LONG_WALK_EXTENDED_WIDTH,
  height: LONG_WALK_EXTENDED_HEIGHT,
  depth: 1,
  highResolution: {
    key: 'sprout-spring-long-walk-extended-v1-2x',
    src: longWalkExtendedPrototype2x,
    width: SOURCE_WIDTH * 2,
    height: SOURCE_HEIGHT * 2,
  },
} as const;

// Traced on the source PNG. This project data does not depend on route width;
// the boundary and contact points still require visual review.
export const LONG_WALK_WALKABLE_POLYGONS = walkableSource.polygons.map(polygon => ({
  artKey: walkableSource.artKey,
  points: polygon.points,
}));

type NativeRouteNode = readonly [x: number, y: number, width: number];

// Measured against the single 2172 x 724 FEATURE-095 painting. The route
// begins on the visible rear forest trail, follows its full bend into the
// foreground road, then follows the road centerline to the dry Magic Spring
// approach. The stone-step branch is kept separate from ordinary travel.
// Coordinates are native source-image pixels before SCALE.
const nativeRoute: readonly NativeRouteNode[] = [
  // The rear path has two small bends before it reaches the foreground.
  // These points are measured in the approved source image, not screen pixels.
  [150, 316, 18], [156, 319, 20], [153, 321, 22], [145, 323, 24],
  [137, 325, 26], [132, 327, 28], [134, 330, 30], [145, 334, 34],
  [158, 338, 38], [170, 342, 42], [177, 346, 46], [178, 351, 50],
  [169, 356, 54], [153, 361, 60], [134, 367, 68], [117, 373, 76],
  [102, 380, 86], [92, 389, 100], [87, 399, 110], [90, 410, 120],
  [99, 421, 130], [112, 434, 140], [130, 448, 150], [154, 463, 160],
  [180, 478, 170], [210, 493, 180], [245, 508, 190], [285, 523, 200],
  [330, 538, 210], [375, 550, 220], [420, 559, 228],
  // Continue on the lower dirt road past the separate stone-step branch.
  [470, 566, 236], [520, 566, 234], [570, 560, 230],
  [630, 554, 232], [680, 548, 222], [780, 538, 238], [900, 525, 244],
  [1030, 498, 246], [1160, 475, 244], [1290, 483, 238], [1410, 500, 228],
  [1520, 515, 220], [1620, 515, 208], [1720, 520, 196],
  [1810, 515, 180], [1870, 500, 160], [1900, 485, 145],
  [1890, 470, 135], [1850, 450, 125], [1800, 435, 115],
  [1750, 420, 105], [1710, 405, 90], [1690, 392, 78],
  [1700, 380, 70], [1730, 372, 65],
];

const stairBranchNativeRoute: readonly NativeRouteNode[] = [
  [570, 560, 150], [550, 535, 142], [535, 495, 134], [520, 465, 126],
  [500, 435, 120], [485, 405, 116], [480, 375, 112], [490, 345, 108],
  [510, 315, 104], [535, 285, 100],
];

export const LONG_WALK_EXTENDED_ROUTE = nativeRoute.map(([x, y, width]) => ({
  x: x * SCALE,
  y: y * SCALE,
  width,
}));
export const LONG_WALK_SPROUT_CAMERA_RELEASE_NODE = nativeRoute.findIndex(([x, y]) => x === 420 && y === 559);

/** Optional stone-step branch for explicit inspection; excluded from the main walking spine. */
export const LONG_WALK_STAIR_BRANCH = stairBranchNativeRoute.map(([x, y, width]) => ({
  x: x * SCALE,
  y: y * SCALE,
  width,
}));

const springEntryNode = nativeRoute.findIndex(([x]) => x >= 1620);

export const LONG_WALK_EXTENDED_ZONES = [
  {
    id: 'sprout', label: '새싹 언덕', startX: 0, endX: 3000,
    visualStartX: 0, visualEndX: 3000, entryX: 0, anchorX: 820, startNode: 0, endNode: springEntryNode - 1,
  },
  {
    id: 'spring', label: '마법 샘', startX: 3000, endX: LONG_WALK_EXTENDED_WIDTH,
    visualStartX: 3000, visualEndX: LONG_WALK_EXTENDED_WIDTH, entryX: 3000, anchorX: 3260, startNode: springEntryNode, endNode: nativeRoute.length - 1,
  },
] as const;

// Keep the main-road distance separate from the optional stone-step branch.
const hillExitIndex = nativeRoute.findIndex(([x, y]) => x === 420 && y === 559);
const connectorNativeRoute = nativeRoute.slice(hillExitIndex, springEntryNode + 1);
const connectorNativeLength = connectorNativeRoute.slice(1).reduce(
  (length, point, index) => {
    const previous = connectorNativeRoute[index];
    return length + Math.hypot(point[0] - previous[0], point[1] - previous[1]);
  },
  0,
);

export const LONG_WALK_EXTENDED_SOURCE = {
  width: SOURCE_WIDTH,
  height: SOURCE_HEIGHT,
  scale: SCALE,
  sproutEntryNative: { x: 150, y: 316 },
  sproutEntryWorld: { x: 150 * SCALE, y: 316 * SCALE },
  hillExitNative: { x: 420, y: 559 },
  springEntryNative: { x: 1620, y: 515 },
  springExitNative: { x: 1730, y: 372 },
  springExitWorld: { x: 1730 * SCALE, y: 372 * SCALE },
  // Node-polyline distance from hill exit to spring entry, not the Catmull-Rom
  // curve length or the additional S-bend to the spring exit.
  connectorLength: connectorNativeLength * SCALE,
} as const;
