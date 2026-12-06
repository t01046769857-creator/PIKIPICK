import { describe, it, expect } from 'vitest';
import { nativeToWorld, worldToNative, insidePolygon, walkableStatus, sourcePixelOpaque } from './secretLandWalkableArea';

describe('native-image walkable review geometry', () => {
  it('rejects transparent, semitransparent and out-of-bounds source pixels', () => {
    const small = { key: 'sample', x: 10, y: 20, width: 20, height: 40, nativeWidth: 2, nativeHeight: 2 };
    const alpha = new Uint8Array([0, 191, 192, 255]);
    expect(sourcePixelOpaque({x: 10, y: 20}, small, alpha)).toBe(false);
    expect(sourcePixelOpaque({x: 20, y: 20}, small, alpha)).toBe(false);
    expect(sourcePixelOpaque({x: 10, y: 40}, small, alpha)).toBe(true);
    expect(sourcePixelOpaque({x: 30, y: 40}, small, alpha)).toBe(false);
  });
  const art = { key: 'art', x: 100, y: 20, width: 200, height: 300, nativeWidth: 400, nativeHeight: 600 };
  const polygon = { artKey: 'art', points: [{x: 0,y: 0}, {x: 100,y: 0}, {x: 100,y: 100}, {x: 0,y: 100}] };
  it('round trips between native and world coordinates', () => {
    const native = {x: 20, y: 40};
    expect(worldToNative(nativeToWorld(native, art), art)).toEqual(native);
  });
  it('separates unknown, inside, boundary and outside', () => {
    expect(walkableStatus({x: 110,y: 30}, art, [])).toBe('unknown');
    expect(walkableStatus({x: 110,y: 30}, art, [polygon])).toBe('inside');
    expect(walkableStatus({x: 180,y: 30}, art, [polygon])).toBe('outside');
    expect(insidePolygon({x: 100,y: 50}, polygon.points)).toBe(true);
  });
});
