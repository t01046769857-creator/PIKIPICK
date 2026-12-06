import { describe, expect, it } from 'vitest';
import { SPROUT_SCENE_PATH } from './secretLandSproutScene';
import { RAINBOW_BRIDGE_PATH } from './secretLandIntegratedThemes';
import { UNIFIED_PREVIEW_A_SEAMS, UNIFIED_PREVIEW_HEIGHT, UNIFIED_PREVIEW_PANELS, UNIFIED_PREVIEW_ROUTE, UNIFIED_PREVIEW_UNSAFE_SEAMS, UNIFIED_PREVIEW_WIDTH, UNIFIED_PREVIEW_ZONES, previewCrossesUnverifiedSeam } from './secretLandUnifiedWorldPreview';

describe('isolated unified world preview', () => {
  it('tiles complete undistorted images in theme order without gaps', () => {
    expect(UNIFIED_PREVIEW_PANELS).toHaveLength(10);
    expect(UNIFIED_PREVIEW_ZONES.map(zone => zone.id)).toEqual(['sprout','spring','bridge','castle','gate']);
    expect(UNIFIED_PREVIEW_WIDTH).toBeCloseTo(18129.67, 1);
    expect(UNIFIED_PREVIEW_PANELS[0].x).toBe(-1800);
    expect(UNIFIED_PREVIEW_PANELS[1].x).toBe(0);
    for (let i = 0; i < UNIFIED_PREVIEW_PANELS.length; i += 1) {
      const panel = UNIFIED_PREVIEW_PANELS[i];
      expect(panel.height).toBe(UNIFIED_PREVIEW_HEIGHT);
      expect(panel.width / panel.height).toBeCloseTo(panel.imageWidth / panel.imageHeight, 6);
      if (i) expect(panel.x).toBeCloseTo(UNIFIED_PREVIEW_PANELS[i-1].x + UNIFIED_PREVIEW_PANELS[i-1].width, 6);
    }
  });

  it('joins matching road-height endpoints without duplicate nodes at the boundaries', () => {
    for (let i = 1; i < UNIFIED_PREVIEW_PANELS.length; i += 1) {
      const previous = UNIFIED_PREVIEW_PANELS[i-1];
      const next = UNIFIED_PREVIEW_PANELS[i];
      const from = previous.points.at(-1)!;
      const to = next.points[0];
      expect(previous.x + from[0] * previous.scale).toBeCloseTo(next.x + to[0] * next.scale, 4);
      expect(from[1] * previous.scale).toBeCloseTo(to[1] * next.scale, 4);
    }
    for (let i = 1; i < UNIFIED_PREVIEW_ROUTE.length; i += 1) {
      expect(Math.hypot(UNIFIED_PREVIEW_ROUTE[i].x-UNIFIED_PREVIEW_ROUTE[i-1].x, UNIFIED_PREVIEW_ROUTE[i].y-UNIFIED_PREVIEW_ROUTE[i-1].y)).toBeGreaterThan(0.001);
    }
  });

  it('converts the approved hill and bridge route points without changing their image coordinates', () => {
    for (const [panelIndex, points] of [[1,SPROUT_SCENE_PATH], [5,RAINBOW_BRIDGE_PATH]] as const) {
      const panel = UNIFIED_PREVIEW_PANELS[panelIndex];
      for (const [x,y] of points) {
        expect(UNIFIED_PREVIEW_ROUTE.some(point => Math.abs(point.x - (panel.x+x*panel.scale)) < 0.001 && Math.abs(point.y-y*panel.scale) < 0.001)).toBe(true);
      }
    }
  });

  it('prevents a large step from passing an unverified junction in either direction', () => {
    for (const seam of UNIFIED_PREVIEW_UNSAFE_SEAMS) {
      expect(previewCrossesUnverifiedSeam(seam-100,seam+100)).toBe(true);
      expect(previewCrossesUnverifiedSeam(seam+100,seam-100)).toBe(true);
      expect(previewCrossesUnverifiedSeam(seam-100,seam)).toBe(true);
      expect(previewCrossesUnverifiedSeam(seam-150,seam-20)).toBe(false);
    }
  });

  it('keeps A blocked by default but supports an explicit isolated A verification override', () => {
    expect(UNIFIED_PREVIEW_A_SEAMS).toHaveLength(2);
    for (const seam of UNIFIED_PREVIEW_A_SEAMS) {
      expect(previewCrossesUnverifiedSeam(seam - 100, seam + 100)).toBe(true);
      expect(previewCrossesUnverifiedSeam(seam - 100, seam + 100, UNIFIED_PREVIEW_A_SEAMS)).toBe(false);
    }
  });

  it('adds only the negative-X sprout entrance and leaves the approved hill anchored at x=0', () => {
    expect(UNIFIED_PREVIEW_ROUTE[0].x).toBe(-1800);
    expect(UNIFIED_PREVIEW_ROUTE.some(point => Math.abs(point.x) < 0.001 && Math.abs(point.y - 930 * 1200 / 1086) < 0.001)).toBe(true);
    expect(previewCrossesUnverifiedSeam(-120, 120)).toBe(false);
    expect(UNIFIED_PREVIEW_UNSAFE_SEAMS).not.toContain(0);
    expect(UNIFIED_PREVIEW_PANELS[0].src).toContain('sprout-left-approach-seamfix-v2.png');
    expect(UNIFIED_PREVIEW_PANELS[2].src).toContain('sprout-spring-forest-trail-seamfix-v1.png');
    expect(UNIFIED_PREVIEW_PANELS[0].x).toBe(-1800);
    expect(UNIFIED_PREVIEW_PANELS[1].x).toBe(0);
  });
});
