import { describe, expect, it } from 'vitest';
import {
  CHEST_ARTBOARD,
  CHEST_LAYOUT,
  getChestDrawOrder,
  getChestClosedAlphaTransform,
  getChestContainTransform,
  getOpenLidHingeWorldPoint,
} from './chestAttractionGeometry';

describe('ChestAttractionLab geometry', () => {
  it('keeps the open lid hinge aligned with the rear body rim in shared artwork coordinates', () => {
    const bodyRearRimY = CHEST_LAYOUT.bodyOffset.y + CHEST_LAYOUT.closedLidPivot.y;
    const openHingeY = CHEST_LAYOUT.openLidPosition.y;
    expect(bodyRearRimY).toBe(openHingeY);
    expect(getOpenLidHingeWorldPoint()).toEqual({ x: 627, y: bodyRearRimY });
    expect(CHEST_LAYOUT.openLidPosition.y - CHEST_LAYOUT.openLidSourceHinge.y).toBe(-196);
  });

  it('fits desktop and tablet stages without distorting the common artboard', () => {
    for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024]]) {
      const fit = getChestContainTransform(width, height);
      expect(fit.scale).toBeGreaterThan(0);
      expect(CHEST_LAYOUT.frame.width * fit.scale).toBeLessThanOrEqual(width);
      expect(CHEST_LAYOUT.frame.height * fit.scale).toBeLessThanOrEqual(height);
    }
    expect(CHEST_ARTBOARD).toEqual({ width: 1254, height: 1254 });
  });

  it('centers the closed alpha bounds and grounds them in the dashboard art slot', () => {
    const fit = getChestClosedAlphaTransform(175, 132, 158);
    const bounds = CHEST_LAYOUT.closedAlphaBounds;
    const left = fit.x + bounds.x * fit.scale;
    const right = fit.x + (bounds.x + bounds.width) * fit.scale;
    const bottom = fit.y + (bounds.y + bounds.height) * fit.scale;
    expect(right - left).toBeCloseTo(158, 5);
    expect((left + right) / 2).toBeCloseTo(87.5, 5);
    expect(bottom).toBeCloseTo(132, 5);

    const tablet = getChestClosedAlphaTransform(136, 104, 158);
    expect(tablet.scale * bounds.width).toBeCloseTo(120, 5);
    expect(tablet.y + (bounds.y + bounds.height) * tablet.scale).toBeCloseTo(104, 5);
  });

  it('keeps the inline chest alpha bounds inside the render canvas with a bottom safety inset', () => {
    const fit = getChestClosedAlphaTransform(160, 125, 127, 10.3);
    const bounds = CHEST_LAYOUT.closedAlphaBounds;
    const left = fit.x + bounds.x * fit.scale;
    const right = fit.x + (bounds.x + bounds.width) * fit.scale;
    const top = fit.y + bounds.y * fit.scale;
    const bottom = fit.y + (bounds.y + bounds.height) * fit.scale;
    expect(top).toBeGreaterThanOrEqual(0);
    expect(right - left).toBeCloseTo(127, 5);
    expect((left + right) / 2).toBeCloseTo(80, 5);
    expect(bottom).toBeCloseTo(114.7, 5);
  });

  it('includes the actual body and lid offsets when fitting the closed chest', () => {
    const fit = getChestClosedAlphaTransform(160, 125, 127, 10.3);
    // Alpha-128 source bounds: body bottom 1036, lid top 185, both at y+260.
    const bodyBottom = fit.y + (1036 + CHEST_LAYOUT.bodyOffset.y) * fit.scale;
    const lidTop = fit.y + (185 + CHEST_LAYOUT.hingeWorld.y - CHEST_LAYOUT.closedLidPivot.y) * fit.scale;
    expect(bodyBottom).toBeCloseTo(114.7, 5);
    expect(lidTop).toBeGreaterThanOrEqual(0);
    expect(bodyBottom).toBeLessThan(125);
  });

  it('uses pose-specific draw order so the closed lid seals the open body artwork', () => {
    const closed = getChestDrawOrder('closed');
    const opening = getChestDrawOrder('opening');
    const open = getChestDrawOrder('open');
    expect(closed.indexOf('closed-lid')).toBeGreaterThan(closed.indexOf('body'));
    expect(opening.indexOf('body')).toBeGreaterThan(opening.indexOf('open-lid'));
    expect(open.indexOf('body')).toBeGreaterThan(open.indexOf('open-lid'));
    expect(closed.at(-1)).toBe('debug');
    expect(open.at(-3)).toBe('vfx');
  });

  it('keeps the interior layer beneath the shell layers', () => {
    const closed = getChestDrawOrder('closed');
    const open = getChestDrawOrder('open');
    expect(closed.indexOf('interior')).toBeLessThan(closed.indexOf('body'));
    expect(open.indexOf('interior')).toBeLessThan(open.indexOf('body'));
  });

  it('clips the interior to the supplied alpha-128 artwork bounds', () => {
    expect(CHEST_LAYOUT.interiorClip).toEqual({ x: 186, y: 450, width: 855, height: 609 });
    expect(CHEST_LAYOUT.interiorClip.x + CHEST_LAYOUT.interiorClip.width).toBe(1041);
    expect(CHEST_LAYOUT.interiorClip.y + CHEST_LAYOUT.interiorClip.height).toBe(1059);
  });
});
