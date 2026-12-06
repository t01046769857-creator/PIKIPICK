import { describe, expect, it } from 'vitest';
import {
  LONG_WALK_PROTOTYPE_ART,
  LONG_WALK_PROTOTYPE_HEIGHT,
  LONG_WALK_PROTOTYPE_ROUTE,
  LONG_WALK_PROTOTYPE_SOURCE,
  LONG_WALK_PROTOTYPE_WIDTH,
  LONG_WALK_PROTOTYPE_ZONES,
} from './secretLandLongWalkPrototype';

describe('FEATURE-094 long-walk technical prototype', () => {
  it('keeps the single source painting proportional at 3600 x 1200', () => {
    expect(LONG_WALK_PROTOTYPE_ART.width).toBe(LONG_WALK_PROTOTYPE_WIDTH);
    expect(LONG_WALK_PROTOTYPE_ART.height).toBe(LONG_WALK_PROTOTYPE_HEIGHT);
    expect(LONG_WALK_PROTOTYPE_WIDTH / LONG_WALK_PROTOTYPE_HEIGHT).toBeCloseTo(
      LONG_WALK_PROTOTYPE_SOURCE.width / LONG_WALK_PROTOTYPE_SOURCE.height,
      8,
    );
  });

  it('contains a 1,000px-plus painted connector after the hill return', () => {
    expect(LONG_WALK_PROTOTYPE_SOURCE.connectorLength).toBeGreaterThanOrEqual(1000);
    expect(LONG_WALK_PROTOTYPE_ZONES.map(zone => zone.id)).toEqual(['sprout', 'spring']);
    expect(LONG_WALK_PROTOTYPE_ZONES[0].endX).toBe(LONG_WALK_PROTOTYPE_ZONES[1].startX);
  });

  it('keeps the route within the painted world and visits hill ascent and descent', () => {
    LONG_WALK_PROTOTYPE_ROUTE.forEach(point => {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(LONG_WALK_PROTOTYPE_WIDTH);
      expect(point.y).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(LONG_WALK_PROTOTYPE_HEIGHT);
    });
    const hillTop = Math.min(...LONG_WALK_PROTOTYPE_ROUTE.slice(10, 23).map(point => point.y));
    expect(hillTop).toBeLessThan(LONG_WALK_PROTOTYPE_ROUTE[9].y);
    expect(hillTop).toBeLessThan(LONG_WALK_PROTOTYPE_ROUTE[23].y);
  });
});
