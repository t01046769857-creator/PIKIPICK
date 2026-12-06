import { describe, expect, it } from 'vitest';
import {
  PANORAMA_PREVIEW_ART,
  PANORAMA_PREVIEW_HEIGHT,
  PANORAMA_PREVIEW_ROUTE,
  PANORAMA_PREVIEW_SOURCE,
  PANORAMA_PREVIEW_WIDTH,
  PANORAMA_PREVIEW_ZONES,
} from './secretLandPanoramaPreview';

describe('FEATURE-093 continuous panorama preview', () => {
  it('maps the single source canvas to a proportional 3600 x 1200 world', () => {
    expect(PANORAMA_PREVIEW_ART.width).toBe(PANORAMA_PREVIEW_WIDTH);
    expect(PANORAMA_PREVIEW_ART.height).toBe(PANORAMA_PREVIEW_HEIGHT);
    expect(PANORAMA_PREVIEW_WIDTH / PANORAMA_PREVIEW_HEIGHT).toBeCloseTo(
      PANORAMA_PREVIEW_SOURCE.width / PANORAMA_PREVIEW_SOURCE.height,
      8,
    );
  });

  it('keeps the five themed bands ordered inside the single canvas', () => {
    expect(PANORAMA_PREVIEW_ZONES.map(zone => zone.id)).toEqual(['sprout', 'spring', 'bridge', 'castle', 'gate']);
    expect(PANORAMA_PREVIEW_ZONES[0].startX).toBe(0);
    expect(PANORAMA_PREVIEW_ZONES.at(-1)?.endX).toBe(PANORAMA_PREVIEW_WIDTH);
    for (let index = 1; index < PANORAMA_PREVIEW_ZONES.length; index += 1) {
      expect(PANORAMA_PREVIEW_ZONES[index - 1].endX).toBe(PANORAMA_PREVIEW_ZONES[index].startX);
    }
  });

  it('provides one continuous painted-road route, including the hill return and bridge crown', () => {
    expect(PANORAMA_PREVIEW_ROUTE.length).toBeGreaterThan(45);
    PANORAMA_PREVIEW_ROUTE.forEach(point => {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(PANORAMA_PREVIEW_WIDTH);
      expect(point.y).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(PANORAMA_PREVIEW_HEIGHT);
    });
    const hillTop = Math.min(...PANORAMA_PREVIEW_ROUTE.slice(0, 21).map(point => point.y));
    const bridgeTop = Math.min(...PANORAMA_PREVIEW_ROUTE.slice(31, 40).map(point => point.y));
    expect(hillTop).toBeLessThan(PANORAMA_PREVIEW_ROUTE[0].y);
    expect(bridgeTop).toBeLessThan(PANORAMA_PREVIEW_ROUTE[31].y);
  });
});
