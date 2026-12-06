import { describe, expect, it } from 'vitest';
import {
  REMAINING_THEMES_ART,
  REMAINING_THEMES_HEIGHT,
  REMAINING_THEMES_ROUTE,
  REMAINING_THEMES_SOURCE,
  REMAINING_THEMES_WIDTH,
  REMAINING_THEMES_ZONES,
} from './secretLandRemainingThemesPrototype';

describe('FEATURE-096 remaining-theme continuous prototype', () => {
  it('keeps a single source canvas proportional at 3600 x 1200', () => {
    expect(REMAINING_THEMES_ART.width).toBe(REMAINING_THEMES_WIDTH);
    expect(REMAINING_THEMES_ART.height).toBe(REMAINING_THEMES_HEIGHT);
    expect(REMAINING_THEMES_WIDTH / REMAINING_THEMES_HEIGHT).toBeCloseTo(
      REMAINING_THEMES_SOURCE.width / REMAINING_THEMES_SOURCE.height,
      8,
    );
  });

  it('keeps the four themes in order and exposes a real continuous route', () => {
    expect(REMAINING_THEMES_ZONES.map(zone => zone.id)).toEqual(['spring', 'bridge', 'castle', 'gate']);
    expect(REMAINING_THEMES_SOURCE.routeLength).toBeGreaterThan(2500);
    expect(REMAINING_THEMES_ZONES[0].startX).toBe(0);
    expect(REMAINING_THEMES_ZONES.at(-1)?.endX).toBe(REMAINING_THEMES_WIDTH);
  });

  it('keeps route nodes in bounds and crosses the bridge in five ordered portions', () => {
    REMAINING_THEMES_ROUTE.forEach(point => {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(REMAINING_THEMES_WIDTH);
      expect(point.y).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(REMAINING_THEMES_HEIGHT);
    });
    const bridge = REMAINING_THEMES_ROUTE.slice(5, 15);
    expect(bridge[0].y).toBeGreaterThan(bridge[3].y);
    expect(bridge.at(-1)!.y).toBeGreaterThan(bridge[3].y);
  });
});
