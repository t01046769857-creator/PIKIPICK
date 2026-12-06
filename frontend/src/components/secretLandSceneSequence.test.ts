import { describe, expect, it } from 'vitest';
import { clampAtTransitionStart, findSceneForTheme, isExplicitDevWalkReviewEnabled, isSceneSequenceDestinationUnlocked, isTransitionPathMoveAllowed, scenePassagePortalActivationDuration, scenePassagePortalAtBoundary, sceneTransitionDestination, shouldStartSequenceExit, SECRET_LAND_SCENE_SEQUENCE, STARLIGHT_PALACE_PORTAL_ENTRY, starlightPortalEntryDuration, starlightPortalEntryPose } from './secretLandSceneSequence';
import { LONG_WALK_WALKABLE_POLYGONS } from './secretLandLongWalkExtendedPrototype';
import { walkableStatus, type ArtProjection } from './secretLandWalkableArea';

describe('shared V3 scene sequence data', () => {
  it('enables full-world unlock only for an explicit development review query', () => {
    expect(isExplicitDevWalkReviewEnabled('?testUnlock=walk', true)).toBe(true);
    expect(isExplicitDevWalkReviewEnabled('?testUnlock=walk', false)).toBe(false);
    expect(isExplicitDevWalkReviewEnabled('', true)).toBe(false);
    expect(isExplicitDevWalkReviewEnabled('?debug=route&testUnlock=walk', true)).toBe(false);
  });

  it('keeps production scene boundaries gated by the server-derived unlocked themes', () => {
    const spring = SECRET_LAND_SCENE_SEQUENCE[0];
    const bridge = SECRET_LAND_SCENE_SEQUENCE[1];
    expect(isSceneSequenceDestinationUnlocked(spring, -1, new Set(['sprout', 'spring']))).toBe(true);
    expect(isSceneSequenceDestinationUnlocked(bridge, 1, new Set(['sprout', 'spring']))).toBe(false);
    expect(isSceneSequenceDestinationUnlocked(bridge, 1, new Set(['sprout', 'spring', 'bridge']))).toBe(true);
  });

  it('uses the approved scene order without connector PNG scene assets', () => {
    expect(SECRET_LAND_SCENE_SEQUENCE.map(scene => scene.id)).toEqual([
      'sprout-spring', 'rainbow-bridge', 'cloud-garden', 'starlight-palace',
    ]);
    expect(SECRET_LAND_SCENE_SEQUENCE.every(scene => !scene.art.key.includes('connector'))).toBe(true);
  });

  it('keeps every route and theme anchor inside its scene coordinate space', () => {
    SECRET_LAND_SCENE_SEQUENCE.forEach(scene => {
      expect(scene.route.length).toBeGreaterThan(1);
      scene.route.forEach(point => {
        expect(point.x).toBeGreaterThanOrEqual(0);
        expect(point.x).toBeLessThanOrEqual(scene.worldWidth);
        expect(point.y).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeLessThanOrEqual(scene.worldHeight);
      });
      scene.zones.forEach(zone => {
        expect(zone.anchorX).toBeGreaterThanOrEqual(zone.startX);
        expect(zone.anchorX).toBeLessThanOrEqual(zone.endX);
        expect(zone.startNode).toBeGreaterThanOrEqual(0);
        expect(zone.endNode).toBeLessThan(scene.route.length);
      });
    });
  });

  it('maps the existing theme jump IDs and supports both transition directions', () => {
    expect(['sprout', 'spring', 'bridge', 'castle', 'gate'].map(findSceneForTheme).every(Boolean)).toBe(true);
    expect(sceneTransitionDestination(0, 1)).toBe(1);
    expect(sceneTransitionDestination(1, -1)).toBe(0);
    expect(sceneTransitionDestination(0, -1)).toBeNull();
    expect(sceneTransitionDestination(3, 1)).toBeNull();
  });

  it('gates the spring exit override to the existing narrow path tail', () => {
    const scene = SECRET_LAND_SCENE_SEQUENCE[0];
    const tail = scene.transitionPath;
    expect(tail).toBeDefined();
    const art: ArtProjection = { ...scene.art, nativeWidth: 2172, nativeHeight: 724 };
    expect(walkableStatus(scene.route[tail!.startNode], art, LONG_WALK_WALKABLE_POLYGONS)).toBe('inside');
    expect(scene.route[tail!.endNode]).toEqual(scene.route.at(-1));
    expect(walkableStatus(scene.route[tail!.endNode], art, LONG_WALK_WALKABLE_POLYGONS)).toBe('outside');
  });

  it('permits only forward movement inside the active transition tail', () => {
    expect(isTransitionPathMoveAllowed(true, 52, 80, 50, 100)).toBe(true);
    expect(isTransitionPathMoveAllowed(false, 52, 80, 50, 100)).toBe(false);
    expect(isTransitionPathMoveAllowed(true, 52, 101, 50, 100)).toBe(false);
    expect(isTransitionPathMoveAllowed(true, 80, 79, 50, 100)).toBe(false);
  });

  it('uses painted route tails as automatic exits for every non-final scene', () => {
    SECRET_LAND_SCENE_SEQUENCE.slice(0, -1).forEach(scene => {
      const tail = scene.transitionPath;
      expect(tail, `${scene.id} should define an exit walk`).toBeDefined();
      expect(tail!.startNode).toBeGreaterThanOrEqual(0);
      expect(tail!.endNode).toBe(scene.route.length - 1);
      expect(tail!.startNode).toBeLessThan(tail!.endNode);
      const tailRoute = scene.route.slice(tail!.startNode, tail!.endNode + 1);
      const distance = tailRoute.slice(1).reduce((sum, point, index) => {
        const previous = tailRoute[index];
        return sum + Math.hypot(point.x - previous.x, point.y - previous.y);
      }, 0);
      expect(distance).toBeGreaterThan(0);
      if (scene.id !== 'sprout-spring') expect(distance).toBeGreaterThanOrEqual(160);
    });
    expect(SECRET_LAND_SCENE_SEQUENCE.at(-1)?.transitionPath).toBeUndefined();
  });

  it('stops normal movement at an exit threshold and arms automatic exit at that point', () => {
    expect(clampAtTransitionStart(true, 1, 99, 104, 100)).toBe(100);
    expect(clampAtTransitionStart(true, -1, 101, 96, 100)).toBe(96);
    expect(clampAtTransitionStart(false, 1, 99, 104, 100)).toBe(104);
    expect(shouldStartSequenceExit(false, 1, 99, 100, 100)).toBe(true);
    expect(shouldStartSequenceExit(false, -1, 99, 100, 100)).toBe(false);
    expect(shouldStartSequenceExit(true, 1, 99, 100, 100)).toBe(false);
  });

  it('keeps the existing palace portal entry anchored to the last stair and fades only inside the portal', () => {
    const palace = SECRET_LAND_SCENE_SEQUENCE.at(-1)!;
    expect(palace.portalEntry?.start).toEqual(palace.route.at(-1));
    expect(palace.portalEntry?.start).toMatchObject({ x: 840, y: 640 });
    expect(palace.portalEntry?.end).toMatchObject({ x: 830, y: 585 });
    expect(starlightPortalEntryDuration(true)).toBe(180);
    expect(starlightPortalEntryDuration(false)).toBe(480);
    expect(starlightPortalEntryPose(0)).toMatchObject({ point: { x: 840, y: 640 }, scale: 1, alpha: 1 });
    expect(starlightPortalEntryPose(1)).toMatchObject({ point: { x: 830, y: 585 }, scale: 0.72, alpha: 0 });
    expect(starlightPortalEntryPose(0.5)).toMatchObject({ point: { x: 835, y: 612.5 }, scale: 0.86, alpha: 0.5 });
  });

  it('places floor portal cues only at the real route endpoints of middle scenes', () => {
    const [spring, bridge, garden, palace] = SECRET_LAND_SCENE_SEQUENCE;
    expect(spring.passagePortals).toEqual([{ nodeIndex: spring.route.length - 1, style: 'spring' }]);
    expect(bridge.passagePortals).toEqual([
      { nodeIndex: 0, style: 'rainbow' },
      { nodeIndex: bridge.route.length - 1, style: 'rainbow' },
    ]);
    expect(garden.passagePortals).toEqual([
      { nodeIndex: 0, style: 'cloud-garden' },
      { nodeIndex: garden.route.length - 1, style: 'cloud-garden' },
    ]);
    expect(palace.passagePortals).toBeUndefined();
    for (const scene of [spring, bridge, garden]) {
      scene.passagePortals?.forEach(({ nodeIndex }) => expect(scene.route[nodeIndex]).toBeDefined());
    }
    expect(scenePassagePortalActivationDuration(true)).toBe(420);
    expect(scenePassagePortalActivationDuration(false)).toBe(640);
    expect(scenePassagePortalAtBoundary(0, 1)).toMatchObject({ style: 'spring', nodeIndex: spring.route.length - 1 });
    expect(scenePassagePortalAtBoundary(1, -1)).toMatchObject({ style: 'rainbow', nodeIndex: 0 });
    expect(scenePassagePortalAtBoundary(1, 1)).toMatchObject({ style: 'rainbow', nodeIndex: bridge.route.length - 1 });
    expect(scenePassagePortalAtBoundary(2, -1)).toMatchObject({ style: 'cloud-garden', nodeIndex: 0 });
    expect(scenePassagePortalAtBoundary(2, 1)).toMatchObject({ style: 'cloud-garden', nodeIndex: garden.route.length - 1 });
    expect(scenePassagePortalAtBoundary(3, -1)).toBeUndefined();
  });
});
