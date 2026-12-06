import { describe, expect, it } from 'vitest';
import { THEME_BACKDROP_HEIGHT, THEME_BACKDROP_WIDTH, themeViewportSize } from './secretLandThemeViewport';

describe('independent non-sprout scene viewport', () => {
  it.each([[1440, 900], [1024, 768], [390, 844]])('covers %i × %i without leaving the source backdrop', (width, height) => {
    const size = themeViewportSize(width, height);
    expect(size.width).toBeLessThanOrEqual(THEME_BACKDROP_WIDTH);
    expect(size.height).toBeLessThanOrEqual(THEME_BACKDROP_HEIGHT);
    expect(size.width / size.height).toBeCloseTo(width / height, 2);
    expect(size.width === THEME_BACKDROP_WIDTH || size.height === THEME_BACKDROP_HEIGHT).toBe(true);
  });
});
