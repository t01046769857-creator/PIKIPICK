export type RigPoint = { x: number; y: number };

/** Review-only perspective hint; width comes from route metadata, not a collision boundary. */
export function rigPerspective(nativeY: number, routeWidth: number) {
  const clamp = (value: number) => Math.max(0, Math.min(1, value));
  const depth = clamp((nativeY - 350) / 220);
  const width = clamp((routeWidth - 18) / 202);
  const raw = depth * 0.65 + width * 0.35;
  const smooth = raw * raw * (3 - 2 * raw);
  return { size: 0.55 + 0.70 * smooth, narrowness: 1 - smooth };
}

/** The visible sole endpoints after the same mirror, scale and rotation as the sprite. */
export function rigSoleScreenSegment(
  ankle: RigPoint, pivot: readonly number[], soleX: readonly number[], soleY: number,
  scale: number, facing: 1 | -1, rotation: number,
): [RigPoint, RigPoint] {
  const angle = facing * rotation;
  const transform = (x: number): RigPoint => {
    const dx = facing * (x - pivot[0]) * scale;
    const dy = (soleY - pivot[1]) * scale;
    return { x: ankle.x + dx * Math.cos(angle) - dy * Math.sin(angle), y: ankle.y + dx * Math.sin(angle) + dy * Math.cos(angle) };
  };
  return [transform(soleX[0]), transform(soleX[1])];
}

/** Convert a world point to the rig artboard relative to the anchored foot. */
export function worldToRig(point: RigPoint, root: RigPoint, viewportScale: number, rigScale: number, facing: 1 | -1, anchor: RigPoint): RigPoint {
  const ratio = viewportScale / rigScale;
  return { x: anchor.x + facing * (point.x - root.x) * ratio, y: anchor.y + (point.y - root.y) * ratio };
}

/** Smallest vertical body displacement satisfying all reachable stance targets. */
export function minimalHipOffset(constraints: readonly { hip: RigPoint; target: RigPoint; reach: number }[], limit: number) {
  let low = -limit, high = limit;
  for (const { hip, target, reach } of constraints) {
    const dx = target.x - hip.x;
    if (Math.abs(dx) >= reach) return { offset: 0, feasible: false };
    const vertical = Math.sqrt(reach * reach - dx * dx);
    low = Math.max(low, target.y - hip.y - vertical);
    high = Math.min(high, target.y - hip.y + vertical);
  }
  if (low > high) return { offset: Math.max(-limit, Math.min(limit, low)), feasible: false };
  return { offset: Math.max(low, Math.min(high, 0)), feasible: true };
}

/** Solve two fixed-length segments; report unreachable targets explicitly. */
export function solveTwoBone(hip: RigPoint, target: RigPoint, upper: number, lower: number, bend = 1) {
  const dx = target.x - hip.x, dy = target.y - hip.y;
  const distance = Math.hypot(dx, dy);
  const reachable = distance <= upper + lower && distance >= Math.abs(upper - lower);
  const d = Math.max(Math.abs(upper - lower) + 0.001, Math.min(upper + lower - 0.001, distance));
  const angle = Math.atan2(dy, dx);
  const offset = Math.acos(Math.max(-1, Math.min(1, (upper * upper + d * d - lower * lower) / (2 * upper * d))));
  const knee = { x: hip.x + Math.cos(angle + bend * offset) * upper, y: hip.y + Math.sin(angle + bend * offset) * upper };
  const ankle = { x: hip.x + Math.cos(angle) * d, y: hip.y + Math.sin(angle) * d };
  return { knee, ankle, reachable, error: Math.hypot(ankle.x - target.x, ankle.y - target.y) };
}

export function interpolateGround(points: readonly (readonly [number, number])[], x: number) {
  const p = Math.max(points[0][0], Math.min(points[points.length - 1][0], x));
  let i = 1;
  while (i < points.length - 1 && points[i][0] < p) i++;
  const a = points[i - 1], b = points[i];
  const slope = (b[1] - a[1]) / (b[0] - a[0]);
  return { y: a[1] + (p - a[0]) * slope, angle: Math.atan(slope) };
}
