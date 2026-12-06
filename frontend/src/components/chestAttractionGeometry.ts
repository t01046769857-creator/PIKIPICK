/** Coordinate reference for the separately supplied chest layers. */
export const CHEST_ARTBOARD = Object.freeze({ width: 1254, height: 1254 });

/**
 * The supplied layers share a 1254×1254 artboard, but the open-lid pose is a
 * different perspective drawing. These offsets align its two visible hinge
 * barrels with the rear rim of the body without stretching either source PNG.
 */
export const CHEST_LAYOUT = Object.freeze({
  frame: Object.freeze({ width: 1254, height: 1500 }),
  // Alpha-128 union of the closed lid and body after their +260px frame offset.
  closedAlphaBounds: Object.freeze({ x: 113, y: 445, width: 1028, height: 851 }),
  bodyOffset: Object.freeze({ x: 0, y: 260 }),
  closedLidPivot: Object.freeze({ x: 627, y: 444 }),
  openLidSourceHinge: Object.freeze({ x: 627, y: 900 }),
  hingeWorld: Object.freeze({ x: 627, y: 704 }),
  openLidPosition: Object.freeze({ x: 627, y: 704 }),
  interiorOffset: Object.freeze({ x: 0, y: 135 }),
  // Alpha-128 bounds from the supplied manifest, shifted into the stage frame.
  // This clips the interior's stray low-alpha preview mark outside the chest.
  interiorClip: Object.freeze({ x: 186, y: 450, width: 855, height: 609 }),
  shadowOffset: Object.freeze({ x: 0, y: 260 }),
});

export type ChestRenderState = 'closed' | 'opening' | 'open' | 'master';
export type ChestDrawLayer =
  | 'shadow'
  | 'interior'
  | 'closed-lid'
  | 'open-lid'
  | 'body'
  | 'master'
  | 'vfx'
  | 'particles'
  | 'debug';

/** Closed poses put the opaque lid in front to seal the open body artwork. */
export const CHEST_DRAW_ORDER_BY_STATE: Readonly<Record<ChestRenderState, readonly ChestDrawLayer[]>> = Object.freeze({
  closed: Object.freeze(['shadow', 'interior', 'open-lid', 'master', 'body', 'closed-lid', 'vfx', 'particles', 'debug'] as ChestDrawLayer[]),
  opening: Object.freeze(['shadow', 'interior', 'closed-lid', 'open-lid', 'master', 'body', 'vfx', 'particles', 'debug'] as ChestDrawLayer[]),
  open: Object.freeze(['shadow', 'interior', 'closed-lid', 'open-lid', 'master', 'body', 'vfx', 'particles', 'debug'] as ChestDrawLayer[]),
  master: Object.freeze(['shadow', 'interior', 'open-lid', 'closed-lid', 'body', 'master', 'vfx', 'particles', 'debug'] as ChestDrawLayer[]),
});

export function getChestDrawOrder(state: ChestRenderState): readonly ChestDrawLayer[] {
  return CHEST_DRAW_ORDER_BY_STATE[state];
}

export interface ContainTransform {
  scale: number;
  x: number;
  y: number;
}

/** Fits the logical scene in any viewport without changing its aspect ratio. */
export function getChestContainTransform(width: number, height: number): ContainTransform {
  const scale = Math.min(width / CHEST_LAYOUT.frame.width, height / CHEST_LAYOUT.frame.height);
  return {
    scale,
    x: (width - CHEST_LAYOUT.frame.width * scale) / 2,
    y: (height - CHEST_LAYOUT.frame.height * scale) / 2,
  };
}

/** Fits the visible closed alpha bounds into a UI art slot. */
export function getChestClosedAlphaTransform(
  width: number,
  height: number,
  targetAlphaWidth = 158,
  bottomInset = 0,
): ContainTransform {
  const bounds = CHEST_LAYOUT.closedAlphaBounds;
  const alphaWidth = Math.min(targetAlphaWidth, Math.max(1, width - 16));
  const scale = alphaWidth / bounds.width;
  return {
    scale,
    x: (width - alphaWidth) / 2 - bounds.x * scale,
    y: height - Math.max(0, bottomInset) - (bounds.y + bounds.height) * scale,
  };
}

export function getOpenLidHingeWorldPoint(): { x: number; y: number } {
  return {
    x: CHEST_LAYOUT.openLidPosition.x,
    y: CHEST_LAYOUT.openLidPosition.y,
  };
}
