import longWalkPrototype from '../assets/secret-land/phaser-world-v1/long-walk-prototype-v1/sprout-spring-long-walk-prototype-v1.png';

/**
 * FEATURE-094: isolated technical prototype for a long, painted walking leg.
 * It uses FEATURE-092's one-canvas Sprout Hill → Magic Spring art unchanged.
 * No legacy terrain panel, production route, or approval asset is replaced.
 */
export const LONG_WALK_PROTOTYPE_HEIGHT = 1200;
export const LONG_WALK_PROTOTYPE_WIDTH = 3600;
const SOURCE_WIDTH = 2172;
const SOURCE_HEIGHT = 724;
const SCALE = LONG_WALK_PROTOTYPE_HEIGHT / SOURCE_HEIGHT;

export const LONG_WALK_PROTOTYPE_ART = {
  key: 'sprout-spring-long-walk-prototype-v1',
  src: longWalkPrototype,
  x: 0,
  y: 0,
  width: LONG_WALK_PROTOTYPE_WIDTH,
  height: LONG_WALK_PROTOTYPE_HEIGHT,
  depth: 1,
} as const;

type NativeRouteNode = readonly [x: number, y: number, width: number];

// Measured in the 2172 x 724 one-canvas painting.  The hill branch explicitly
// returns over the painted steps before the route follows the 1,000px-plus
// world-space lower forest road into the spring entrance.
const nativeRoute: readonly NativeRouteNode[] = [
  [70, 395, 150], [120, 400, 160], [190, 415, 172], [270, 425, 184], [340, 455, 198],
  [400, 500, 210], [455, 520, 222], [540, 530, 232], [630, 535, 236], [700, 530, 220],
  [748, 500, 178], [772, 468, 155], [782, 432, 142], [780, 385, 132], [800, 350, 124],
  [830, 320, 118], [822, 285, 112],
  [830, 320, 118], [800, 350, 124], [780, 385, 132], [782, 432, 142], [772, 468, 155],
  [748, 500, 178], [700, 530, 220], [810, 542, 235], [920, 550, 245], [1040, 552, 252],
  [1160, 546, 252], [1280, 535, 244], [1400, 523, 236], [1510, 521, 228], [1610, 530, 218],
  [1700, 536, 208], [1790, 532, 198], [1870, 526, 190], [1950, 520, 184], [2030, 503, 176],
  [2100, 482, 168], [2160, 468, 160],
];

export const LONG_WALK_PROTOTYPE_ROUTE = nativeRoute.map(([x, y, width]) => ({
  x: x * SCALE,
  y: y * SCALE,
  width,
}));

export const LONG_WALK_PROTOTYPE_ZONES = [
  {
    id: 'sprout', label: '새싹 언덕', startX: 0, endX: 2450,
    visualStartX: 0, visualEndX: 2450, entryX: 0, anchorX: 720, startNode: 0, endNode: 29,
  },
  {
    id: 'spring', label: '마법 샘', startX: 2450, endX: LONG_WALK_PROTOTYPE_WIDTH,
    visualStartX: 2450, visualEndX: LONG_WALK_PROTOTYPE_WIDTH, entryX: 2450, anchorX: 3020, startNode: 30, endNode: nativeRoute.length - 1,
  },
] as const;

export const LONG_WALK_PROTOTYPE_SOURCE = {
  width: SOURCE_WIDTH,
  height: SOURCE_HEIGHT,
  scale: SCALE,
  // From the end of the hill-return branch (native x=700) to the start of
  // the spring entrance zone (native x=1510) is roughly 1,343 world pixels.
  connectorLength: (1510 - 700) * SCALE,
} as const;
