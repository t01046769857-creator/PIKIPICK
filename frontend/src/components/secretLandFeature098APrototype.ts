import feature098AArt from '../assets/secret-land/phaser-world-v1/long-walk-prototype-v4/feature-098-a-spring-bridge-long-distance-v1.png';

export const FEATURE_098_A_MIN_X = 3600;
export const FEATURE_098_A_MAX_X = 6400;
export const FEATURE_098_A_HEIGHT = 1200;
export const FEATURE_098_A_WIDTH = FEATURE_098_A_MAX_X - FEATURE_098_A_MIN_X;

export const FEATURE_098_A_ART = {
  key: 'feature-098-a-spring-bridge-long-distance-v1',
  src: feature098AArt,
  x: FEATURE_098_A_MIN_X,
  y: 0,
  width: FEATURE_098_A_WIDTH,
  height: FEATURE_098_A_HEIGHT,
  depth: 1,
} as const;

// Coordinates are mapped from the reviewed candidate image onto the fixed
// 3600..6400 world range. The route remains a single monotonic centerline.
export const FEATURE_098_A_ROUTE = [
  { x: 3600, y: 905, width: 250 },
  { x: 3995, y: 854, width: 270 },
  { x: 4361, y: 730, width: 280 },
  { x: 4712, y: 606, width: 270 },
  { x: 4900, y: 540, width: 250 },
  { x: 5180, y: 511, width: 240 },
  { x: 5443, y: 511, width: 235 },
  { x: 5531, y: 533, width: 225 },
  { x: 5633, y: 504, width: 220 },
  { x: 5779, y: 474, width: 220 },
  { x: 5925, y: 504, width: 220 },
  { x: 6087, y: 555, width: 240 },
  { x: 6400, y: 409, width: 250 },
] as const;

export const FEATURE_098_A_ZONES = [
  { id: 'spring', label: '마법 샘 이후 접근로', startX: 3600, endX: 4900, visualStartX: 3600, visualEndX: 4900, entryX: 3600, anchorX: 4250, startNode: 0, endNode: 4 },
  { id: 'bridge', label: '무지개 다리 접근·등반·하산·출구', startX: 4900, endX: 6400, visualStartX: 4900, visualEndX: 6400, entryX: 4900, anchorX: 5750, startNode: 4, endNode: FEATURE_098_A_ROUTE.length - 1 },
] as const;

export const FEATURE_098_A_ROUTE_LENGTH = FEATURE_098_A_ROUTE.slice(1).reduce(
  (length, point, index) => {
    const previous = FEATURE_098_A_ROUTE[index];
    return length + Math.hypot(point.x - previous.x, point.y - previous.y);
  },
  0,
);

