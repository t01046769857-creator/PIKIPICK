/** Coordinates are pixels of the 1448 × 1086 user-supplied background. */
export const SPROUT_IMAGE_WIDTH = 1448;
export const SPROUT_IMAGE_HEIGHT = 1086;

type Point = readonly [number, number];

// Walk from the horizontal road to the sprout, then retrace the same stones.
// Keeping the return leg explicit also makes a continuous exit to the right.
const hillAscent: readonly Point[] = [
  [670, 930], [680, 865], [690, 820], [635, 745], [675, 675],
  [655, 595], [730, 530], [795, 470], [755, 430], [655, 395],
  [620, 355], [675, 325], [730, 300], [790, 280], [805, 265],
];

export const SPROUT_SCENE_PATH: readonly Point[] = [
  [120, 930], [390, 930], ...hillAscent,
  ...hillAscent.slice(0, -1).reverse(), [1000, 930], [1330, 930],
];

/** Largest image-space viewport with the host aspect ratio, without empty bars. */
export function sproutViewportSize(width: number, height: number) {
  const aspect = Math.max(1, width) / Math.max(1, height);
  if (aspect >= SPROUT_IMAGE_WIDTH / SPROUT_IMAGE_HEIGHT) {
    return { width: SPROUT_IMAGE_WIDTH, height: Math.max(1, Math.round(SPROUT_IMAGE_WIDTH / aspect)) };
  }
  return { width: Math.max(1, Math.round(SPROUT_IMAGE_HEIGHT * aspect)), height: SPROUT_IMAGE_HEIGHT };
}
