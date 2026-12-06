/** Coordinates of the unwarped 3:2 backdrop in the independent non-sprout scenes. */
export const THEME_BACKDROP_WIDTH = 1600;
export const THEME_BACKDROP_HEIGHT = 1066;
export const THEME_BACKDROP_TOP = -83;

/** Cover the available display while keeping the camera inside the backdrop. */
export function themeViewportSize(width: number, height: number) {
  const aspect = Math.max(1, width) / Math.max(1, height);
  if (aspect >= THEME_BACKDROP_WIDTH / THEME_BACKDROP_HEIGHT) {
    return { width: THEME_BACKDROP_WIDTH, height: Math.max(1, Math.round(THEME_BACKDROP_WIDTH / aspect)) };
  }
  return { width: Math.max(1, Math.round(THEME_BACKDROP_HEIGHT * aspect)), height: THEME_BACKDROP_HEIGHT };
}
