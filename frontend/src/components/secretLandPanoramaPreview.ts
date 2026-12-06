import panoramaPreview from '../assets/secret-land/phaser-world-v1/panorama-preview-v1/secret-land-continuous-preview-v1.png';

/**
 * FEATURE-093 development-only world data.
 *
 * The source is one generated canvas, rather than a set of independently
 * rendered panels.  Its native 3:1 aspect ratio maps exactly to a 3600 x
 * 1200 Phaser world without distorting the painting.
 */
export const PANORAMA_PREVIEW_HEIGHT = 1200;
export const PANORAMA_PREVIEW_WIDTH = 3600;
const SOURCE_WIDTH = 2172;
const SOURCE_HEIGHT = 724;
const SCALE = PANORAMA_PREVIEW_HEIGHT / SOURCE_HEIGHT;

export const PANORAMA_PREVIEW_ART = {
  key: 'continuous-panorama-preview-v1',
  src: panoramaPreview,
  x: 0,
  y: 0,
  width: PANORAMA_PREVIEW_WIDTH,
  height: PANORAMA_PREVIEW_HEIGHT,
  depth: 1,
} as const;

type NativeRouteNode = readonly [x: number, y: number, width: number];

// These points are measured in the single-canvas source image.  The first
// branch visits the sprout's stone steps and returns to the lower road before
// continuing to the spring, bridge, garden and portal.
const nativeRoute: readonly NativeRouteNode[] = [
  [35, 476, 150], [95, 470, 160], [160, 480, 168], [230, 497, 176], [300, 510, 180],
  [350, 508, 176], [393, 482, 150], [420, 449, 138], [405, 414, 130], [383, 385, 122],
  [405, 350, 116], [435, 327, 112], [460, 306, 108], [472, 282, 104],
  [460, 306, 108], [435, 327, 112], [405, 350, 116], [383, 385, 122], [405, 414, 130],
  [420, 449, 138], [393, 482, 150], [350, 508, 164], [450, 520, 186], [555, 520, 200],
  [650, 516, 205], [740, 510, 205], [825, 498, 195], [900, 496, 185], [975, 503, 175],
  [1040, 492, 168], [1090, 468, 160],
  [1135, 440, 145], [1175, 402, 135], [1215, 370, 124], [1255, 354, 118], [1295, 356, 118],
  [1335, 371, 124], [1375, 398, 134], [1420, 430, 145], [1470, 450, 156],
  [1525, 438, 170], [1580, 414, 180], [1635, 387, 188], [1690, 352, 180], [1745, 337, 170],
  [1795, 350, 164], [1840, 372, 160], [1888, 388, 154], [1938, 382, 148], [1988, 363, 140],
  [2030, 350, 132], [2064, 358, 126],
];

export const PANORAMA_PREVIEW_ROUTE = nativeRoute.map(([x, y, width]) => ({
  x: x * SCALE,
  y: y * SCALE,
  width,
}));

type ZoneSeed = {
  id: 'sprout' | 'spring' | 'bridge' | 'castle' | 'gate';
  label: string;
  startX: number;
  endX: number;
  anchorX: number;
  startNode: number;
  endNode: number;
};

const zones: readonly ZoneSeed[] = [
  { id: 'sprout', label: '새싹 언덕', startX: 0, endX: 1060, anchorX: 500, startNode: 0, endNode: 22 },
  { id: 'spring', label: '마법 샘', startX: 1060, endX: 1850, anchorX: 1450, startNode: 23, endNode: 30 },
  { id: 'bridge', label: '무지개 다리', startX: 1850, endX: 2500, anchorX: 2150, startNode: 31, endNode: 39 },
  { id: 'castle', label: '구름 정원', startX: 2500, endX: 3140, anchorX: 2810, startNode: 40, endNode: 47 },
  { id: 'gate', label: '별빛 궁전', startX: 3140, endX: PANORAMA_PREVIEW_WIDTH, anchorX: 3400, startNode: 48, endNode: nativeRoute.length - 1 },
];

export const PANORAMA_PREVIEW_ZONES = zones.map(zone => ({
  ...zone,
  visualStartX: zone.startX,
  visualEndX: zone.endX,
  entryX: zone.startX,
}));

export const PANORAMA_PREVIEW_SOURCE = {
  width: SOURCE_WIDTH,
  height: SOURCE_HEIGHT,
  scale: SCALE,
} as const;
