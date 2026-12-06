import { LONG_WALK_EXTENDED_ART, LONG_WALK_EXTENDED_ROUTE, LONG_WALK_EXTENDED_WIDTH } from './secretLandLongWalkExtendedPrototype';
import { FEATURE_098_A_MIN_X, FEATURE_098_A_ROUTE } from './secretLandFeature098APrototype';
import connectorSpringBridge from '../assets/secret-land/phaser-world-v1/continuity-v1/connector-spring-bridge-edgeblend-v1.png';
import bridgeArt from '../assets/secret-land/world-terrain-compact-rainbow-bridge-v3-2400x800.png';
import connectorBridgeCloud from '../assets/secret-land/phaser-world-v1/continuity-v1/connector-bridge-cloud-edgeblend-v1.png';
import connectorCloudStarlight from '../assets/secret-land/phaser-world-v1/continuity-v1/connector-cloud-starlight-edgeblend-v1.png';
import { CLOUD_GARDEN_PATH, STARLIGHT_PALACE_PATH } from './secretLandIntegratedThemes';
import gardenArt from '../assets/secret-land/phaser-world-v1/independent-scenes-v1/garden-integrated-v1.png';
import palaceArt from '../assets/secret-land/phaser-world-v1/independent-scenes-v1/palace-integrated-v1.png';

/** Development-only 13,000px composition. Existing approved assets are not overwritten. */
export const FULL_WORLD_WIDTH = 13000;
export const FULL_WORLD_HEIGHT = 1200;
export const FULL_WORLD_SPRING_EXIT_X = LONG_WALK_EXTENDED_ROUTE[LONG_WALK_EXTENDED_ROUTE.length - 1].x;
export const FULL_WORLD_BRIDGE_ENTRY_X = FEATURE_098_A_MIN_X;

export const FULL_WORLD_ART = [
  { ...LONG_WALK_EXTENDED_ART },
  // The approved long-walk art already contains the spring arrival. From
  // here on, use one connector/landmark per theme so spring and the bridge
  // cannot be painted a second time by a composite candidate.
  { key: 'full-world-spring-bridge-approach', src: connectorSpringBridge, x: 3600, y: 0, width: 1300, height: 1200, depth: 1 },
  { key: 'full-world-rainbow-bridge', src: bridgeArt, x: 4900, y: 0, width: 1500, height: 1200, depth: 1 },
  { key: 'full-world-bridge-cloud-approach', src: connectorBridgeCloud, x: 6400, y: 0, width: 1200, height: 1200, depth: 1 },
  { key: 'full-world-cloud-garden', src: gardenArt, x: 7600, y: 0, width: 1900, height: 1200, depth: 1 },
  { key: 'full-world-cloud-starlight-approach', src: connectorCloudStarlight, x: 9500, y: 0, width: 1300, height: 1200, depth: 1 },
  { key: 'full-world-starlight-palace', src: palaceArt, x: 10800, y: 0, width: 2200, height: 1200, depth: 1 },
] as const;

const mapRoute = (route: readonly { x: number; y: number; width: number }[], offset: number) =>
  route.map(point => ({ ...point, x: point.x + offset }));

const extended = mapRoute(LONG_WALK_EXTENDED_ROUTE, 0);
const featureA = mapRoute(FEATURE_098_A_ROUTE, 0);
const gardenRoute = CLOUD_GARDEN_PATH.map(([x, y]) => ({ x: 7600 + x * (1900 / 1536), y: y * (1200 / 1024), width: 220 }));
const palaceRoute = STARLIGHT_PALACE_PATH.map(([x, y]) => ({ x: 10800 + x * (2200 / 1536), y: y * (1200 / 1024), width: 220 }));

// Keep the route monotonic at each existing-art boundary. These are preview
// coordinates only; no operating-world route is replaced.
export const FULL_WORLD_ROUTE = [
  ...extended,
  // Keep the actual candidate A route entry at X=3600. In the full-world
  // review, Piki transitions from the covered spring exit directly to this
  // painted entry instead of following a fabricated straight connector.
  ...featureA,
  { x: 6400, y: 520, width: 240 },
  { x: 7600, y: 650, width: 220 },
  ...gardenRoute,
  { x: 9500, y: 760, width: 220 },
  { x: 10000, y: 740, width: 220 },
  { x: 10350, y: 720, width: 220 },
  { x: 10700, y: 690, width: 220 },
  { x: 10800, y: 660, width: 220 },
  ...palaceRoute,
  { x: 13000, y: 530, width: 220 },
];

export const FULL_WORLD_ZONES = [
  { id: 'sprout', label: '새싹 언덕', startX: 0, endX: 3600, visualStartX: 0, visualEndX: 3600, entryX: 0, anchorX: 900, startNode: 0, endNode: extended.length - 1 },
  { id: 'spring', label: '마법 샘', startX: 3600, endX: 4900, visualStartX: 3600, visualEndX: 4900, entryX: 3600, anchorX: 4250, startNode: extended.length, endNode: extended.length + 4 },
  { id: 'bridge', label: '무지개 다리', startX: 4900, endX: 6400, visualStartX: 4900, visualEndX: 6400, entryX: 4900, anchorX: 5650, startNode: extended.length + 4, endNode: extended.length + featureA.length - 1 },
  { id: 'castle', label: '구름 정원', startX: 6400, endX: 10800, visualStartX: 6400, visualEndX: 10800, entryX: 6400, anchorX: 8500, startNode: 0, endNode: FULL_WORLD_ROUTE.length - 1 },
  { id: 'gate', label: '별빛 궁전', startX: 10800, endX: FULL_WORLD_WIDTH, visualStartX: 10800, visualEndX: FULL_WORLD_WIDTH, entryX: 10800, anchorX: 11900, startNode: 0, endNode: FULL_WORLD_ROUTE.length - 1 },
] as const;
