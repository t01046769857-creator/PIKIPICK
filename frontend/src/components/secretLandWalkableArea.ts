/** Development review data, in each source image's native pixels. */
export type WalkablePoint = { x: number; y: number };
export type WalkablePolygon = { artKey: string; points: WalkablePoint[] };
export type ArtProjection = { key: string; x: number; y: number; width: number; height: number; nativeWidth: number; nativeHeight: number };

/** Test the rendered source pixel, before any backdrop could hide transparency. */
export function sourcePixelOpaque(point: WalkablePoint, art: ArtProjection, alpha: Uint8Array, threshold = 192): boolean {
  const native = worldToNative(point, art);
  const x = Math.floor(native.x), y = Math.floor(native.y);
  if (x < 0 || y < 0 || x >= art.nativeWidth || y >= art.nativeHeight || alpha.length !== art.nativeWidth * art.nativeHeight) return false;
  return alpha[y * art.nativeWidth + x] >= threshold;
}

export function worldToNative(point: WalkablePoint, art: ArtProjection): WalkablePoint {
  return { x: (point.x - art.x) * art.nativeWidth / art.width, y: (point.y - art.y) * art.nativeHeight / art.height };
}
export function nativeToWorld(point: WalkablePoint, art: ArtProjection): WalkablePoint {
  return { x: art.x + point.x * art.width / art.nativeWidth, y: art.y + point.y * art.height / art.nativeHeight };
}
export function insidePolygon(point: WalkablePoint, points: readonly WalkablePoint[]): boolean {
  if (points.length < 3) return false;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j], b = points[i];
    const cross = (point.x - a.x) * (b.y - a.y) - (point.y - a.y) * (b.x - a.x);
    if (Math.abs(cross) < 1e-6 && point.x >= Math.min(a.x,b.x) && point.x <= Math.max(a.x,b.x) && point.y >= Math.min(a.y,b.y) && point.y <= Math.max(a.y,b.y)) return true;
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
/** Unknown is deliberately distinct from a verified walkable point. */
export function walkableStatus(point: WalkablePoint, art: ArtProjection, polygons: readonly WalkablePolygon[]): 'unknown' | 'inside' | 'outside' {
  const areas = polygons.filter(polygon => polygon.artKey === art.key && polygon.points.length >= 3);
  if (!areas.length) return 'unknown';
  const native = worldToNative(point, art);
  return areas.some(area => insidePolygon(native, area.points)) ? 'inside' : 'outside';
}
