import remainingThemesPrototype from '../assets/secret-land/phaser-world-v1/long-walk-prototype-v3/spring-bridge-cloud-starlight-continuous-v1.png';

/** FEATURE-096: one continuous development canvas for the remaining themes. */
export const REMAINING_THEMES_HEIGHT = 1200;
export const REMAINING_THEMES_WIDTH = 3600;
const SOURCE_WIDTH = 2172;
const SOURCE_HEIGHT = 724;
const SCALE = REMAINING_THEMES_HEIGHT / SOURCE_HEIGHT;

export const REMAINING_THEMES_ART = {
  key: 'spring-bridge-cloud-starlight-continuous-v1',
  src: remainingThemesPrototype,
  x: 0,
  y: 0,
  width: REMAINING_THEMES_WIDTH,
  height: REMAINING_THEMES_HEIGHT,
  depth: 1,
} as const;

type NativeRouteNode = readonly [x: number, y: number, width: number];

// The road is measured on the single generated canvas: dry spring exit,
// bridge approach/uphill/crest/downhill/exit, cloud-garden road, then the
// twilight approach to the starlight portal. Water remains below or beside it.
const nativeRoute: readonly NativeRouteNode[] = [
  [35, 485, 230], [140, 490, 238], [260, 495, 242], [380, 495, 242], [500, 480, 238], [590, 452, 226],
  [660, 425, 198], [730, 390, 178], [805, 360, 166], [880, 345, 160], [955, 350, 164], [1025, 370, 174],
  [1090, 400, 186], [1160, 435, 204], [1210, 458, 220],
  [1280, 455, 236], [1360, 430, 242], [1430, 390, 234], [1490, 345, 220], [1545, 360, 214], [1600, 400, 218],
  [1660, 435, 226], [1730, 465, 234], [1810, 490, 244], [1890, 490, 250], [1960, 470, 244], [2010, 430, 226], [2045, 385, 204],
];

export const REMAINING_THEMES_ROUTE = nativeRoute.map(([x, y, width]) => ({
  x: x * SCALE,
  y: y * SCALE,
  width,
}));

export const REMAINING_THEMES_ZONES = [
  { id: 'spring', label: '마법 샘', startX: 0, endX: 1100, visualStartX: 0, visualEndX: 1100, entryX: 0, anchorX: 430, startNode: 0, endNode: 5 },
  { id: 'bridge', label: '무지개 다리', startX: 900, endX: 1950, visualStartX: 900, visualEndX: 1950, entryX: 1100, anchorX: 1500, startNode: 6, endNode: 14 },
  { id: 'castle', label: '구름 정원', startX: 1900, endX: 2800, visualStartX: 1900, visualEndX: 2800, entryX: 1950, anchorX: 2450, startNode: 15, endNode: 22 },
  { id: 'gate', label: '별빛 궁전', startX: 2700, endX: REMAINING_THEMES_WIDTH, visualStartX: 2700, visualEndX: REMAINING_THEMES_WIDTH, entryX: 2800, anchorX: 3350, startNode: 23, endNode: nativeRoute.length - 1 },
] as const;

const walkNativeLength = nativeRoute.slice(1).reduce((length, point, index) => {
  const previous = nativeRoute[index];
  return length + Math.hypot(point[0] - previous[0], point[1] - previous[1]);
}, 0);

export const REMAINING_THEMES_SOURCE = {
  width: SOURCE_WIDTH,
  height: SOURCE_HEIGHT,
  scale: SCALE,
  springExitNative: { x: 35, y: 485 },
  starlightArrivalNative: { x: 2045, y: 385 },
  routeLength: walkNativeLength * SCALE,
} as const;
