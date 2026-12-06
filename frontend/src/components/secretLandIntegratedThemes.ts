/** Pixel-space coordinates for the 1536 × 1024 independent-scene backgrounds. */
export const INTEGRATED_THEME_WIDTH = 1536;
export const INTEGRATED_THEME_HEIGHT = 1024;
type Point = readonly [number, number];

// Original approved bridge painting, in its own 2400 × 800 pixel coordinates.
export const BRIDGE_IMAGE_WIDTH = 2400;
export const BRIDGE_IMAGE_HEIGHT = 800;
export const RAINBOW_BRIDGE_PATH: readonly Point[] = [
  [80,505], [200,495], [400,520], [600,520], [800,470], [900,440],
  [950,426], [1000,410], [1050,398], [1100,385], [1150,372],
  [1200,363], [1250,357], [1300,356], [1350,360], [1400,369],
  [1450,380], [1500,395], [1550,412], [1600,424], [1700,437],
  [1800,446], [1900,451], [2000,444], [2100,421], [2200,403], [2320,394],
];

export const MAGIC_SPRING_PATH: readonly Point[] = [
  [80,800], [180,820], [300,850], [480,860], [700,850],
  [900,835], [1080,815], [1270,800], [1480,785],
];

const castleApproach: readonly Point[] = [
  [760,895], [730,870], [740,840], [760,810], [800,785], [820,755],
];
export const CLOUD_GARDEN_PATH: readonly Point[] = [
  [60,790], [100,810], [140,840], [220,875], [360,905], [520,915], [670,910],
  ...castleApproach, ...castleApproach.slice(0,-1).reverse(),
  [980,910], [1160,900], [1330,875], [1400,830], [1440,800], [1490,770],
];

export const STARLIGHT_PALACE_PATH: readonly Point[] = [
  [70,962], [180,920], [320,885], [450,850], [600,810],
  [720,775], [810,735], [850,700], [850,665], [840,640],
];

/** Largest image-space viewport matching the physical host aspect ratio. */
export function integratedThemeViewportSize(width: number, height: number) {
  const aspect = Math.max(1,width) / Math.max(1,height);
  if (aspect >= INTEGRATED_THEME_WIDTH / INTEGRATED_THEME_HEIGHT) {
    return { width: INTEGRATED_THEME_WIDTH, height: Math.max(1,Math.round(INTEGRATED_THEME_WIDTH/aspect)) };
  }
  return { width: Math.max(1,Math.round(INTEGRATED_THEME_HEIGHT*aspect)), height: INTEGRATED_THEME_HEIGHT };
}

/** Keep the full-height bridge in frame and follow horizontally without distortion. */
export function bridgeViewportSize(width: number, height: number) {
  const aspect = Math.max(1,width) / Math.max(1,height);
  if (aspect >= BRIDGE_IMAGE_WIDTH / BRIDGE_IMAGE_HEIGHT) {
    return { width: BRIDGE_IMAGE_WIDTH, height: Math.max(1,Math.round(BRIDGE_IMAGE_WIDTH/aspect)) };
  }
  return { width: Math.max(1,Math.round(BRIDGE_IMAGE_HEIGHT*aspect)), height: BRIDGE_IMAGE_HEIGHT };
}
