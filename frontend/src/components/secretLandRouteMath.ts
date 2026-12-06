export type RoutePoint = { x: number; y: number };

/** Same interpolation is used by the player and geometry checks. */
export function catmullRomPoint(p0: RoutePoint, p1: RoutePoint, p2: RoutePoint, p3: RoutePoint, ratio: number): RoutePoint {
  const ratio2 = ratio * ratio;
  const ratio3 = ratio2 * ratio;
  return {
    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * ratio + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * ratio2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * ratio3),
    y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * ratio + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * ratio2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * ratio3),
  };
}
