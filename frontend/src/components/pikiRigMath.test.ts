import { describe, expect, it } from 'vitest';
import { interpolateGround, minimalHipOffset, solveTwoBone, worldToRig, rigSoleScreenSegment, rigPerspective } from './pikiRigMath';

describe('rig ground and IK', () => {
  it('smoothly enlarges the rig on wider, nearer paths', () => {
    const rear = rigPerspective(316, 18);
    const middle = rigPerspective(460, 120);
    const foreground = rigPerspective(570, 220);
    expect(rear.size).toBeCloseTo(0.55);
    expect(middle.size).toBeGreaterThan(rear.size);
    expect(foreground.size).toBeCloseTo(1.25);
    expect(foreground.narrowness).toBeLessThan(rear.narrowness);
  });
  it('projects both ends of a visible sole with the sprite mirror and rotation', () => {
    const ankle = { x: 100, y: 200 };
    expect(rigSoleScreenSegment(ankle, [10, 20], [0, 20], 30, 2, 1, 0)).toEqual([{x: 80, y: 220}, {x: 120, y: 220}]);
    expect(rigSoleScreenSegment(ankle, [10, 20], [0, 20], 30, 2, -1, 0)).toEqual([{x: 120, y: 220}, {x: 80, y: 220}]);
  });
  it('converts world offsets consistently across camera zoom and mirrored facing', () => {
    const root = { x: 100, y: 200 }, anchor = { x: 800, y: 1450 };
    expect(worldToRig(root, root, 2, 0.1, 1, anchor)).toEqual(anchor);
    expect(worldToRig({ x: 105, y: 202 }, root, 2, 0.1, 1, anchor)).toEqual({ x: 900, y: 1490 });
    expect(worldToRig({ x: 105, y: 202 }, root, 2, 0.1, -1, anchor)).toEqual({ x: 700, y: 1490 });
  });
  it('preserves segment lengths and reaches a valid target', () => {
    const hip = {x:0,y:0}, target = {x:6,y:7};
    const result = solveTwoBone(hip,target,6,5);
    expect(result.reachable).toBe(true);
    expect(Math.hypot(result.knee.x,result.knee.y)).toBeCloseTo(6);
    expect(Math.hypot(result.ankle.x-result.knee.x,result.ankle.y-result.knee.y)).toBeCloseTo(5);
    expect(result.error).toBeCloseTo(0);
  });
  it('reports an unreachable target instead of hiding the error', () => {
    const result = solveTwoBone({x:0,y:0},{x:30,y:0},6,5);
    expect(result.reachable).toBe(false);
    expect(result.error).toBeGreaterThan(19);
  });
  it('interpolates the path with screen y increasing downwards', () => {
    const ground = interpolateGround([[0,100],[100,80]],50);
    expect(ground.y).toBe(90);
    expect(ground.angle).toBeLessThan(0);
  });
  it('finds the smallest body shift to reach a planted foot and reports impossible targets', () => {
    const hip = { x: 0, y: 0 }, target = { x: 6, y: 10 };
    const fixed = minimalHipOffset([{ hip, target, reach: 10 }], 20);
    expect(fixed.feasible).toBe(true);
    expect(fixed.offset).toBeCloseTo(2);
    expect(solveTwoBone({ x: hip.x, y: hip.y + fixed.offset }, target, 6, 4).error).toBeLessThan(0.01);
    expect(minimalHipOffset([{ hip, target: { x: 11, y: 0 }, reach: 10 }], 20).feasible).toBe(false);
  });
});
