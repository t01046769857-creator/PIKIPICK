import { describe, expect, it } from 'vitest';
import {
  LONG_WALK_EXTENDED_ART,
  LONG_WALK_EXTENDED_HEIGHT,
  LONG_WALK_EXTENDED_ROUTE,
  LONG_WALK_EXTENDED_SOURCE,
  LONG_WALK_EXTENDED_WIDTH,
  LONG_WALK_EXTENDED_ZONES,
  LONG_WALK_ENTRY_CAMERA_ZOOM,
  LONG_WALK_SPROUT_CAMERA_RELEASE_NODE,
  LONG_WALK_SPROUT_CAMERA_START_ZOOM,
  LONG_WALK_SPROUT_CAMERA_LOOK_AHEAD,
  LONG_WALK_SPROUT_CHARACTER_SCALE_MULTIPLIER,
  LONG_WALK_SPROUT_CAMERA_REFERENCE_VIEWPORT,
  LONG_WALK_SPROUT_INITIAL_VIEW_WIDTH,
  sproutCameraZoomForViewport,
  sproutCameraRevealProgress,
  sproutCameraReviewWidth,
  canUseHighResolutionTexture,
  LONG_WALK_STAIR_BRANCH,
  LONG_WALK_WALKABLE_POLYGONS,
} from './secretLandLongWalkExtendedPrototype';
import { walkableStatus, type ArtProjection } from './secretLandWalkableArea';
import { catmullRomPoint } from './secretLandRouteMath';
import registration from '../assets/characters/piki/rig-walk-v3-lab/registration-v3.json';

describe('FEATURE-095 extended long-walk prototype', () => {
  it('keeps the new single painted source proportional at 3600 x 1200', () => {
    expect(LONG_WALK_EXTENDED_ART.width).toBe(LONG_WALK_EXTENDED_WIDTH);
    expect(LONG_WALK_EXTENDED_ART.height).toBe(LONG_WALK_EXTENDED_HEIGHT);
    expect(LONG_WALK_EXTENDED_WIDTH / LONG_WALK_EXTENDED_HEIGHT).toBeCloseTo(
      LONG_WALK_EXTENDED_SOURCE.width / LONG_WALK_EXTENDED_SOURCE.height,
      8,
    );
  });

  it('keeps the authored route coordinate grid while providing a 2x render texture', () => {
    expect(LONG_WALK_EXTENDED_SOURCE).toMatchObject({ width: 2172, height: 724 });
    expect(LONG_WALK_EXTENDED_ART.highResolution).toMatchObject({ width: 4344, height: 1448 });
    expect(LONG_WALK_EXTENDED_ART.highResolution!.width / LONG_WALK_EXTENDED_SOURCE.width).toBe(2);
    expect(LONG_WALK_EXTENDED_ART.highResolution!.height / LONG_WALK_EXTENDED_SOURCE.height).toBe(2);
    expect(LONG_WALK_EXTENDED_ART.width).toBe(3600);
    expect(LONG_WALK_EXTENDED_ART.height).toBe(1200);
  });

  it('keeps the sprout sequence on its authored perspective scale, independent of camera zoom', () => {
    expect(LONG_WALK_SPROUT_CHARACTER_SCALE_MULTIPLIER).toBe(1);
    expect(LONG_WALK_SPROUT_CAMERA_START_ZOOM).toBe(2.35);
  });

  it('provides a genuine 2,000–2,500px hill-exit to spring-entry walk', () => {
    expect(LONG_WALK_EXTENDED_SOURCE.connectorLength).toBeGreaterThanOrEqual(2000);
    expect(LONG_WALK_EXTENDED_SOURCE.connectorLength).toBeLessThanOrEqual(2500);
    expect(LONG_WALK_EXTENDED_ZONES.map(zone => zone.id)).toEqual(['sprout', 'spring']);
    expect(LONG_WALK_EXTENDED_ZONES[0].endX).toBe(LONG_WALK_EXTENDED_ZONES[1].startX);
  });

  it('keeps the main route and separate hill branch inside the painted world', () => {
    [...LONG_WALK_EXTENDED_ROUTE, ...LONG_WALK_STAIR_BRANCH].forEach(point => {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(LONG_WALK_EXTENDED_WIDTH);
      expect(point.y).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(LONG_WALK_EXTENDED_HEIGHT);
    });
    expect(LONG_WALK_STAIR_BRANCH.at(-1)!.y).toBeLessThan(LONG_WALK_STAIR_BRANCH[0].y);
    const branchEntry = LONG_WALK_STAIR_BRANCH[0];
    expect(LONG_WALK_EXTENDED_ROUTE.some(point => point.x === branchEntry.x && point.y === branchEntry.y)).toBe(true);
    expect(LONG_WALK_EXTENDED_ROUTE).not.toContainEqual(LONG_WALK_STAIR_BRANCH.at(-1));
  });

  it('starts on the rear forest path and ends on the dry spring approach', () => {
    expect(LONG_WALK_EXTENDED_SOURCE.sproutEntryNative).toEqual({ x: 150, y: 316 });
    expect(LONG_WALK_EXTENDED_SOURCE.sproutEntryWorld.x).toBeCloseTo(150 * LONG_WALK_EXTENDED_SOURCE.scale, 8);
    expect(LONG_WALK_EXTENDED_SOURCE.sproutEntryWorld.y).toBeCloseTo(316 * LONG_WALK_EXTENDED_SOURCE.scale, 8);
    expect(LONG_WALK_EXTENDED_SOURCE.springEntryNative).toEqual({ x: 1620, y: 515 });
    expect(LONG_WALK_EXTENDED_SOURCE.springExitNative).toEqual({ x: 1730, y: 372 });
    expect(LONG_WALK_EXTENDED_ROUTE[0].x).toBeCloseTo(150 * LONG_WALK_EXTENDED_SOURCE.scale, 8);
    expect(LONG_WALK_EXTENDED_ROUTE[0].y).toBeCloseTo(316 * LONG_WALK_EXTENDED_SOURCE.scale, 8);
    expect(LONG_WALK_EXTENDED_ROUTE.at(-1)?.x).toBeCloseTo(1730 * LONG_WALK_EXTENDED_SOURCE.scale, 8);
  });

  it('frames the V3 sprout entrance tightly and releases zoom at the foreground-road landmark', () => {
    expect(LONG_WALK_SPROUT_CAMERA_START_ZOOM).toBeGreaterThan(LONG_WALK_ENTRY_CAMERA_ZOOM);
    expect(LONG_WALK_SPROUT_CAMERA_LOOK_AHEAD).toBeGreaterThan(0);
    expect(LONG_WALK_EXTENDED_ROUTE[LONG_WALK_SPROUT_CAMERA_RELEASE_NODE].x)
      .toBeCloseTo(420 * LONG_WALK_EXTENDED_SOURCE.scale, 8);
    expect(LONG_WALK_EXTENDED_ROUTE[LONG_WALK_SPROUT_CAMERA_RELEASE_NODE].y)
      .toBeCloseTo(559 * LONG_WALK_EXTENDED_SOURCE.scale, 8);
  });

  it('adapts the opening forest-path frame to the embedded host aspect ratio', () => {
    const referenceZoom = sproutCameraZoomForViewport(1440, 900);
    expect(1440 / (.75 * referenceZoom)).toBeCloseTo(LONG_WALK_SPROUT_INITIAL_VIEW_WIDTH, 8);
    expect(LONG_WALK_SPROUT_CAMERA_REFERENCE_VIEWPORT).toEqual({ width: 1440, height: 900 });

    const desktopHost = { width: 1360, height: 600 };
    const desktopZoom = sproutCameraZoomForViewport(desktopHost.width, desktopHost.height);
    const desktopFitScale = Math.max(desktopHost.width / LONG_WALK_EXTENDED_WIDTH, desktopHost.height / LONG_WALK_EXTENDED_HEIGHT);
    const desktopVisibleWorldWidth = desktopHost.width / (desktopFitScale * desktopZoom);
    expect(desktopZoom).toBeGreaterThan(LONG_WALK_SPROUT_CAMERA_START_ZOOM);
    expect(desktopVisibleWorldWidth).toBeCloseTo(LONG_WALK_SPROUT_INITIAL_VIEW_WIDTH, 5);

    const tabletZoom = sproutCameraZoomForViewport(650, 600);
    expect(650 / (.5 * tabletZoom)).toBeCloseTo(LONG_WALK_SPROUT_INITIAL_VIEW_WIDTH, 5);
  });

  it('keeps the foreground reveal when the traveler reverses direction', () => {
    const half = sproutCameraRevealProgress(500, 1000, 0);
    expect(half).toBe(.5);
    expect(sproutCameraRevealProgress(200, 1000, half)).toBe(.5);
    expect(sproutCameraRevealProgress(1200, 1000, half)).toBe(1);
    expect(sproutCameraRevealProgress(0, 1000, 1)).toBe(1);
  });

  it('selects A/B/C widths only in development and fits each host without touching route data', () => {
    for (const [choice, width] of [['A', 750], ['B', 900], ['C', 1000]] as const) {
      expect(sproutCameraReviewWidth(`?cameraFrame=${choice}`, true)).toBe(width);
      expect(sproutCameraReviewWidth(`?cameraFrame=${choice}`, false)).toBe(LONG_WALK_SPROUT_INITIAL_VIEW_WIDTH);
      for (const [hostWidth, hostHeight] of [[1360, 600], [650, 600]]) {
        const fit = Math.max(hostWidth / LONG_WALK_EXTENDED_WIDTH, hostHeight / LONG_WALK_EXTENDED_HEIGHT);
        const zoom = sproutCameraZoomForViewport(hostWidth, hostHeight, LONG_WALK_EXTENDED_WIDTH, LONG_WALK_EXTENDED_HEIGHT, width);
        expect(hostWidth / (fit * zoom)).toBeCloseTo(width, 6);
      }
    }
    expect(sproutCameraReviewWidth('?cameraFrame=invalid', true)).toBe(LONG_WALK_SPROUT_INITIAL_VIEW_WIDTH);
  });

  it('keeps the original when 2x is not requested, unsupported, missing, or fails upload', () => {
    expect(canUseHighResolutionTexture(false, true, true, true)).toBe(false);
    expect(canUseHighResolutionTexture(true, false, true, true)).toBe(false);
    expect(canUseHighResolutionTexture(true, true, false, true)).toBe(false);
    expect(canUseHighResolutionTexture(true, true, true, false)).toBe(false);
    expect(canUseHighResolutionTexture(true, true, true, true)).toBe(true);
  });

  it('checks the actual interpolated main route and exposes the retained spring exit conflict', () => {
    const art: ArtProjection = { ...LONG_WALK_EXTENDED_ART, nativeWidth: 2172, nativeHeight: 724 };
    const route = LONG_WALK_EXTENDED_ROUTE;
    // The last two existing spring nodes are intentionally retained even
    // though the manually traced soil boundary excludes them.
    for (let i = 0; i < route.length - 3; i++) {
      const p0 = route[Math.max(0, i - 1)], p1 = route[i], p2 = route[i + 1], p3 = route[Math.min(route.length - 1, i + 2)];
      for (let step = 0; step <= 32; step++) {
        expect(walkableStatus(catmullRomPoint(p0, p1, p2, p3, step / 32), art, LONG_WALK_WALKABLE_POLYGONS), `segment ${i}, sample ${step}`).toBe('inside');
      }
    }
    expect(walkableStatus(route.at(-1)!, art, LONG_WALK_WALKABLE_POLYGONS)).toBe('outside');
  });

  it('checks both unanimated boot sole spans at the entry at the three review viewport sizes', () => {
    const art: ArtProjection = { ...LONG_WALK_EXTENDED_ART, nativeWidth: 2172, nativeHeight: 724 };
    const entry = LONG_WALK_EXTENDED_ROUTE[0];
    const bodyX = registration.layers.body.pivot[0];
    for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024]]) {
      const viewportScale = Math.max(width / 13000, height / 1200) * LONG_WALK_SPROUT_CAMERA_START_ZOOM;
      const rigScale = 116 / 1536 * 0.55 * LONG_WALK_SPROUT_CHARACTER_SCALE_MULTIPLIER;
      for (const boot of [registration.layers['near-boot'], registration.layers['far-boot']]) {
        const [left, right] = boot.solePixelMeasurement.bottomFourRowsXRange;
        for (let step = 0; step <= 8; step++) {
          const artboardX = left + (right - left) * step / 8;
          const point = { x: entry.x + (artboardX - bodyX) * rigScale / viewportScale,
            y: entry.y + (boot.solePixelMeasurement.bottomY - 1450) * rigScale / viewportScale };
          expect(walkableStatus(point, art, LONG_WALK_WALKABLE_POLYGONS), `${width}x${height} sole ${step}`).toBe('inside');
        }
      }
    }
  });
});
