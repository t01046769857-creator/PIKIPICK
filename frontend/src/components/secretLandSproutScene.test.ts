import { describe, expect, it } from 'vitest';
import { SPROUT_IMAGE_HEIGHT, SPROUT_IMAGE_WIDTH, SPROUT_SCENE_PATH, sproutViewportSize } from './secretLandSproutScene';

describe('independent sprout scene', () => {
  it('takes the horizontal road, returns down the hill and exits to the right without a jump', () => {
    const route = SPROUT_SCENE_PATH;
    const summit = route.reduce((best, point, index) => point[1] < route[best][1] ? index : best, 0);
    expect(route[0][0]).toBeLessThan(route[2][0]);
    expect(route.at(-1)![0]).toBeGreaterThan(route[2][0]);
    expect(route[0][1]).toBe(route.at(-1)![1]);
    expect(route[summit][1]).toBeLessThan(300);
    expect(route.slice(summit + 1, -2)).toEqual(route.slice(2, summit).reverse());
    for (let index = 0; index < route.length; index += 1) {
      const [x, y] = route[index];
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(SPROUT_IMAGE_WIDTH);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(SPROUT_IMAGE_HEIGHT);
      if (index) expect(Math.hypot(x - route[index - 1][0], y - route[index - 1][1])).toBeLessThanOrEqual(340);
    }
  });

  it.each([[1440, 900], [1024, 768], [390, 844]])('fits the %i × %i viewport inside the image', (width, height) => {
    const size = sproutViewportSize(width, height);
    expect(size.width).toBeLessThanOrEqual(SPROUT_IMAGE_WIDTH);
    expect(size.height).toBeLessThanOrEqual(SPROUT_IMAGE_HEIGHT);
    expect(size.width / size.height).toBeCloseTo(width / height, 2);
    expect(size.width === SPROUT_IMAGE_WIDTH || size.height === SPROUT_IMAGE_HEIGHT).toBe(true);
  });
});
