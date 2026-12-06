import { describe, expect, it } from 'vitest';
import {
  BRIDGE_IMAGE_HEIGHT, BRIDGE_IMAGE_WIDTH, CLOUD_GARDEN_PATH,
  INTEGRATED_THEME_HEIGHT, INTEGRATED_THEME_WIDTH, MAGIC_SPRING_PATH,
  RAINBOW_BRIDGE_PATH, STARLIGHT_PALACE_PATH, bridgeViewportSize,
  integratedThemeViewportSize,
} from './secretLandIntegratedThemes';

describe('independent theme routes', () => {
  it.each([
    ['spring', MAGIC_SPRING_PATH, INTEGRATED_THEME_WIDTH, INTEGRATED_THEME_HEIGHT],
    ['bridge', RAINBOW_BRIDGE_PATH, BRIDGE_IMAGE_WIDTH, BRIDGE_IMAGE_HEIGHT],
    ['garden', CLOUD_GARDEN_PATH, INTEGRATED_THEME_WIDTH, INTEGRATED_THEME_HEIGHT],
    ['palace', STARLIGHT_PALACE_PATH, INTEGRATED_THEME_WIDTH, INTEGRATED_THEME_HEIGHT],
  ] as const)('%s stays within its own background and has no jump', (_name, route, width, height) => {
    expect(route.length).toBeGreaterThan(2);
    for (let i = 0; i < route.length; i += 1) {
      const [x, y] = route[i];
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(width);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(height);
      if (i) {
        const distance = Math.hypot(x - route[i - 1][0], y - route[i - 1][1]);
        expect(distance).toBeGreaterThan(0);
        expect(distance).toBeLessThanOrEqual(320);
      }
    }
  });

  it('crosses the bridge left to right and passes its crest between the entrances', () => {
    const crest = RAINBOW_BRIDGE_PATH.reduce((best, point, i) => point[1] < RAINBOW_BRIDGE_PATH[best][1] ? i : best, 0);
    expect(crest).toBeGreaterThan(0);
    expect(crest).toBeLessThan(RAINBOW_BRIDGE_PATH.length - 1);
    expect(RAINBOW_BRIDGE_PATH[crest][1]).toBeLessThan(RAINBOW_BRIDGE_PATH[0][1]);
    expect(RAINBOW_BRIDGE_PATH[crest][1]).toBeLessThan(RAINBOW_BRIDGE_PATH.at(-1)![1]);
    for (let i = 1; i < RAINBOW_BRIDGE_PATH.length; i += 1) {
      expect(RAINBOW_BRIDGE_PATH[i][0]).toBeGreaterThan(RAINBOW_BRIDGE_PATH[i - 1][0]);
    }
  });

  it('returns from the garden gate before taking the right-hand exit', () => {
    const gate = CLOUD_GARDEN_PATH.findIndex(([x, y]) => x === 820 && y === 755);
    expect(gate).toBeGreaterThan(0);
    expect(CLOUD_GARDEN_PATH.slice(gate + 1, gate + 6)).toEqual(CLOUD_GARDEN_PATH.slice(gate - 5, gate).reverse());
    expect(CLOUD_GARDEN_PATH.at(-1)![0]).toBeGreaterThan(1400);
  });
});

describe('independent theme viewports', () => {
  it.each([[1440,900], [1024,768], [390,844]])('covers %i × %i within each background', (width, height) => {
    for (const [size, imageWidth, imageHeight] of [
      [bridgeViewportSize(width, height), BRIDGE_IMAGE_WIDTH, BRIDGE_IMAGE_HEIGHT],
      [integratedThemeViewportSize(width, height), INTEGRATED_THEME_WIDTH, INTEGRATED_THEME_HEIGHT],
    ] as const) {
      expect(size.width).toBeLessThanOrEqual(imageWidth);
      expect(size.height).toBeLessThanOrEqual(imageHeight);
      expect(size.width / size.height).toBeCloseTo(width / height, 2);
      expect(size.width === imageWidth || size.height === imageHeight).toBe(true);
    }
  });
});
