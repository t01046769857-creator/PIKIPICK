import bridgeImage from '../assets/secret-land/world-terrain-compact-rainbow-bridge-v3-2400x800.png';
import gardenImage from '../assets/secret-land/phaser-world-v1/independent-scenes-v1/garden-integrated-v1.png';
import palaceImage from '../assets/secret-land/phaser-world-v1/independent-scenes-v1/palace-integrated-v1.png';
import { LONG_WALK_EXTENDED_ART, LONG_WALK_EXTENDED_HEIGHT, LONG_WALK_EXTENDED_ROUTE, LONG_WALK_EXTENDED_WIDTH, LONG_WALK_EXTENDED_ZONES } from './secretLandLongWalkExtendedPrototype';
import { BRIDGE_IMAGE_HEIGHT, BRIDGE_IMAGE_WIDTH, CLOUD_GARDEN_PATH, INTEGRATED_THEME_HEIGHT, INTEGRATED_THEME_WIDTH, RAINBOW_BRIDGE_PATH, STARLIGHT_PALACE_PATH } from './secretLandIntegratedThemes';

export type SceneRoutePoint = { x: number; y: number; width: number };
export type SceneZone = {
  id: string;
  label: string;
  startX: number;
  endX: number;
  visualStartX: number;
  visualEndX: number;
  entryX: number;
  anchorX: number;
  startNode: number;
  endNode: number;
};
export type SceneArt = {
  key: string;
  src: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  highResolution?: { key: string; src: string; width: number; height: number };
};
export type ScenePortalEntry = {
  start: SceneRoutePoint;
  end: SceneRoutePoint;
  startScale: number;
  endScale: number;
  startAlpha: number;
  endAlpha: number;
  previewDurationMs: number;
  standardDurationMs: number;
};
export type ScenePassagePortal = {
  nodeIndex: number;
  style: 'spring' | 'rainbow' | 'cloud-garden';
};
export type SecretLandSceneData = {
  id: string;
  art: SceneArt;
  worldWidth: number;
  worldHeight: number;
  route: readonly SceneRoutePoint[];
  zones: readonly SceneZone[];
  exitCover?: 'spring-rock-flower';
  /** A short, artwork-backed automatic exit segment beyond the normal walk mask. */
  transitionPath?: { startNode: number; endNode: number };
  /** Existing palace-only walk from the last stair into the portal opening. */
  portalEntry?: ScenePortalEntry;
  /** Decorative floor portals placed only on existing route endpoints. */
  passagePortals?: readonly ScenePassagePortal[];
};

export function scenePassagePortalActivationDuration(isDevelopmentWalkTest: boolean) {
  return isDevelopmentWalkTest ? 420 : 640;
}

export function themePassageTransitionConfig(isDevelopmentWalkTest: boolean) {
  return {
    entryWalkDistance: 160,
    cueAlpha: 0.16,
    cueDurationMs: isDevelopmentWalkTest ? 70 : 130,
    fadeDurationMs: isDevelopmentWalkTest ? 120 : 260,
  } as const;
}

const springSceneZones: SceneZone[] = [
  {
    id: 'sprout', label: '\uC0C8\uC2F9 \uC5B8\uB355', startX: 0, endX: 3000,
    visualStartX: 0, visualEndX: 3000, entryX: 0, anchorX: 900, startNode: 0,
    endNode: LONG_WALK_EXTENDED_ZONES[0].endNode,
  },
  {
    id: 'spring', label: '\uB9C8\uBC95 \uC0D8', startX: 3000, endX: LONG_WALK_EXTENDED_WIDTH,
    visualStartX: 3000, visualEndX: LONG_WALK_EXTENDED_WIDTH, entryX: 3000, anchorX: 3260,
    startNode: LONG_WALK_EXTENDED_ZONES[1].startNode, endNode: LONG_WALK_EXTENDED_ROUTE.length - 1,
  },
];

function routeFromPixels(points: readonly (readonly [number, number])[], width: number): SceneRoutePoint[] {
  return points.map(([x, y]) => ({ x, y, width }));
}

const bridgeRoute = routeFromPixels(RAINBOW_BRIDGE_PATH, 180);
const gardenRoute = routeFromPixels(CLOUD_GARDEN_PATH, 170);
const palaceRoute = routeFromPixels(STARLIGHT_PALACE_PATH, 150);

// Reuse the independent-scene portal animation's established coordinates and
// motion values. The final stair point remains part of the normal route.
export const STARLIGHT_PALACE_PORTAL_ENTRY: ScenePortalEntry = {
  start: palaceRoute[palaceRoute.length - 1],
  end: { x: 830, y: 585, width: palaceRoute[palaceRoute.length - 1].width },
  startScale: 1,
  endScale: 0.72,
  startAlpha: 1,
  endAlpha: 0,
  previewDurationMs: 180,
  standardDurationMs: 480,
};

export function starlightPortalEntryPose(progress: number) {
  const t = Math.max(0, Math.min(1, progress));
  const { start, end } = STARLIGHT_PALACE_PORTAL_ENTRY;
  return {
    point: {
      x: start.x + (end.x - start.x) * t,
      y: start.y + (end.y - start.y) * t,
      width: start.width + (end.width - start.width) * t,
    },
    scale: STARLIGHT_PALACE_PORTAL_ENTRY.startScale + (STARLIGHT_PALACE_PORTAL_ENTRY.endScale - STARLIGHT_PALACE_PORTAL_ENTRY.startScale) * t,
    alpha: STARLIGHT_PALACE_PORTAL_ENTRY.startAlpha + (STARLIGHT_PALACE_PORTAL_ENTRY.endAlpha - STARLIGHT_PALACE_PORTAL_ENTRY.startAlpha) * t,
  };
}

export function starlightPortalEntryDuration(isDevelopmentWalkTest: boolean) {
  return isDevelopmentWalkTest
    ? STARLIGHT_PALACE_PORTAL_ENTRY.previewDurationMs
    : STARLIGHT_PALACE_PORTAL_ENTRY.standardDurationMs;
}

function routeTailTransitionPath(route: readonly SceneRoutePoint[], minimumDistance = 180) {
  let startNode = route.length - 1;
  let remaining = 0;
  while (startNode > 0 && remaining < minimumDistance) {
    const current = route[startNode];
    const previous = route[startNode - 1];
    remaining += Math.hypot(current.x - previous.x, current.y - previous.y);
    startNode -= 1;
  }
  return { startNode, endNode: route.length - 1 };
}

export const SECRET_LAND_SCENE_SEQUENCE: readonly SecretLandSceneData[] = [
  {
    id: 'sprout-spring', art: LONG_WALK_EXTENDED_ART,
    worldWidth: LONG_WALK_EXTENDED_WIDTH, worldHeight: LONG_WALK_EXTENDED_HEIGHT,
    route: LONG_WALK_EXTENDED_ROUTE, zones: springSceneZones, exitCover: 'spring-rock-flower',
    transitionPath: { startNode: 52, endNode: LONG_WALK_EXTENDED_ROUTE.length - 1 },
    passagePortals: [{ nodeIndex: LONG_WALK_EXTENDED_ROUTE.length - 1, style: 'spring' }],
  },
  {
    id: 'rainbow-bridge',
    art: { key: 'sequence-rainbow-bridge', src: bridgeImage, x: 0, y: 0, width: BRIDGE_IMAGE_WIDTH, height: BRIDGE_IMAGE_HEIGHT, depth: 1 },
    worldWidth: BRIDGE_IMAGE_WIDTH, worldHeight: BRIDGE_IMAGE_HEIGHT, route: bridgeRoute,
    transitionPath: routeTailTransitionPath(bridgeRoute),
    passagePortals: [
      { nodeIndex: 0, style: 'rainbow' },
      { nodeIndex: bridgeRoute.length - 1, style: 'rainbow' },
    ],
    zones: [{ id: 'bridge', label: '\uBB34\uC9C0\uAC1C \uB2E4\uB9AC', startX: 0, endX: BRIDGE_IMAGE_WIDTH, visualStartX: 0, visualEndX: BRIDGE_IMAGE_WIDTH, entryX: 0, anchorX: 1300, startNode: 0, endNode: bridgeRoute.length - 1 }],
  },
  {
    id: 'cloud-garden',
    art: { key: 'sequence-cloud-garden', src: gardenImage, x: 0, y: 0, width: INTEGRATED_THEME_WIDTH, height: INTEGRATED_THEME_HEIGHT, depth: 1 },
    worldWidth: INTEGRATED_THEME_WIDTH, worldHeight: INTEGRATED_THEME_HEIGHT, route: gardenRoute,
    transitionPath: routeTailTransitionPath(gardenRoute),
    passagePortals: [
      { nodeIndex: 0, style: 'cloud-garden' },
      { nodeIndex: gardenRoute.length - 1, style: 'cloud-garden' },
    ],
    zones: [{ id: 'castle', label: '\uAD6C\uB984 \uC815\uC6D0', startX: 0, endX: INTEGRATED_THEME_WIDTH, visualStartX: 0, visualEndX: INTEGRATED_THEME_WIDTH, entryX: 0, anchorX: 820, startNode: 0, endNode: gardenRoute.length - 1 }],
  },
  {
    id: 'starlight-palace',
    art: { key: 'sequence-starlight-palace', src: palaceImage, x: 0, y: 0, width: INTEGRATED_THEME_WIDTH, height: INTEGRATED_THEME_HEIGHT, depth: 1 },
    worldWidth: INTEGRATED_THEME_WIDTH, worldHeight: INTEGRATED_THEME_HEIGHT, route: palaceRoute,
    portalEntry: STARLIGHT_PALACE_PORTAL_ENTRY,
    zones: [{ id: 'gate', label: '\uBCC4\uBE5B \uAD81\uC804', startX: 0, endX: INTEGRATED_THEME_WIDTH, visualStartX: 0, visualEndX: INTEGRATED_THEME_WIDTH, entryX: 0, anchorX: 600, startNode: 0, endNode: palaceRoute.length - 1 }],
  },
];

export function findSceneForTheme(themeId: string) {
  const sceneIndex = SECRET_LAND_SCENE_SEQUENCE.findIndex(scene => scene.zones.some(zone => zone.id === themeId));
  if (sceneIndex < 0) return undefined;
  const scene = SECRET_LAND_SCENE_SEQUENCE[sceneIndex];
  const zone = scene.zones.find(item => item.id === themeId);
  return zone ? { scene, sceneIndex, zone } : undefined;
}

/** Explicit browser-only full-world unlock used for development review. */
export function isExplicitDevWalkReviewEnabled(search: string, isDevelopment: boolean) {
  if (!isDevelopment) return false;
  const query = new URLSearchParams(search);
  return query.get('debug') !== 'route' && query.get('testUnlock') === 'walk';
}

export function isSceneSequenceDestinationUnlocked(
  scene: SecretLandSceneData,
  direction: -1 | 1,
  unlockedThemes: ReadonlySet<string>,
) {
  const destinationZone = direction > 0 ? scene.zones[0] : scene.zones[scene.zones.length - 1];
  return !destinationZone || unlockedThemes.has(destinationZone.id);
}

export function sceneTransitionDestination(sceneIndex: number, direction: -1 | 1) {
  const nextIndex = sceneIndex + direction;
  return SECRET_LAND_SCENE_SEQUENCE[nextIndex] ? nextIndex : null;
}

export function scenePassagePortalAtBoundary(sceneIndex: number, direction: -1 | 1) {
  const scene = SECRET_LAND_SCENE_SEQUENCE[sceneIndex];
  if (!scene) return undefined;
  const nodeIndex = direction > 0 ? scene.route.length - 1 : 0;
  const portal = scene.passagePortals?.find(item => item.nodeIndex === nodeIndex);
  return portal ? { ...portal, sceneIndex } : undefined;
}

export function isTransitionPathMoveAllowed(active: boolean, currentDistance: number, nextDistance: number, startDistance: number, endDistance: number) {
  return active && nextDistance > currentDistance && currentDistance >= startDistance && nextDistance <= endDistance;
}

/** Stop normal walking exactly at the transition threshold so a frame step cannot hit the mask before exit auto-walk is armed. */
export function clampAtTransitionStart(enabled: boolean, direction: number, currentDistance: number, nextDistance: number, startDistance: number) {
  return enabled && direction > 0 && currentDistance < startDistance && nextDistance > startDistance
    ? startDistance
    : nextDistance;
}

export function shouldStartSequenceExit(active: boolean, direction: number, previousDistance: number, distance: number, startDistance: number) {
  return !active && direction > 0 && distance > previousDistance && previousDistance <= startDistance && distance >= startDistance;
}
