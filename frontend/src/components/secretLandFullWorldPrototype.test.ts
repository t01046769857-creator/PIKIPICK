import { describe, expect, it } from 'vitest';
import { FEATURE_098_A_ROUTE } from './secretLandFeature098APrototype';
import { LONG_WALK_EXTENDED_ROUTE } from './secretLandLongWalkExtendedPrototype';
import {
  FULL_WORLD_ART,
  FULL_WORLD_BRIDGE_ENTRY_X,
  FULL_WORLD_ROUTE,
  FULL_WORLD_SPRING_EXIT_X,
} from './secretLandFullWorldPrototype';

describe('full-world spring transition anchors', () => {
  it('keeps the covered spring exit and next painted entry as distinct route anchors', () => {
    const routeEntryIndex = LONG_WALK_EXTENDED_ROUTE.length;
    expect(FULL_WORLD_SPRING_EXIT_X).toBeCloseTo(LONG_WALK_EXTENDED_ROUTE.at(-1)!.x, 8);
    expect(FULL_WORLD_BRIDGE_ENTRY_X).toBe(FEATURE_098_A_ROUTE[0].x);
    expect(FULL_WORLD_ROUTE[routeEntryIndex]).toEqual(FEATURE_098_A_ROUTE[0]);
    expect(FULL_WORLD_ROUTE[routeEntryIndex].y).toBe(905);
    expect(FULL_WORLD_ART.find(art => art.key === 'full-world-spring-bridge-approach')?.x)
      .toBe(FULL_WORLD_BRIDGE_ENTRY_X);
  });
});
