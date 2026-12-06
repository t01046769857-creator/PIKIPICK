import type { CreativeSceneElement } from './types';

export interface BlockBounds { left: number; right: number; top: number; bottom: number }

export function blockBounds(block: CreativeSceneElement): BlockBounds {
  const width = block.size * (block.type === 'block-wide' ? 1.8 : 1);
  const height = block.size * (block.type === 'block-tall' ? 1.8 : 1);
  const radians = block.rotation * Math.PI / 180;
  const actualWidth = Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians));
  const actualHeight = Math.abs(width * Math.sin(radians)) + Math.abs(height * Math.cos(radians));
  return { left: block.x - actualWidth / 2, right: block.x + actualWidth / 2, top: block.y - actualHeight / 2, bottom: block.y + actualHeight / 2 };
}

/** Ground or a block top must support at least half the proposed block's base. */
export function hasBlockSupport(candidate: CreativeSceneElement, existing: readonly CreativeSceneElement[], groundY = 84): boolean {
  const bounds = blockBounds(candidate);
  if (bounds.left < 0 || bounds.right > 100 || bounds.top < 0 || bounds.bottom > groundY + 0.75 || bounds.bottom < 0) return false;
  if (Math.abs(bounds.bottom - groundY) <= 0.75) return true;
  const baseWidth = bounds.right - bounds.left;
  const intervals = existing.filter(block => block.type.startsWith('block')).flatMap(block => {
    const support = blockBounds(block);
    const edgeAligned = Math.abs(bounds.bottom - support.top) <= 0.75;
    if (!edgeAligned) return [];
    const left = Math.max(bounds.left, support.left);
    const right = Math.min(bounds.right, support.right);
    return right > left ? [{ left, right }] : [];
  }).sort((a, b) => a.left - b.left);
  let supportedWidth = 0;
  let intervalStart = Number.NaN;
  let intervalEnd = Number.NaN;
  for (const interval of intervals) {
    if (!Number.isFinite(intervalStart)) { intervalStart = interval.left; intervalEnd = interval.right; continue; }
    if (interval.left <= intervalEnd) intervalEnd = Math.max(intervalEnd, interval.right);
    else { supportedWidth += intervalEnd - intervalStart; intervalStart = interval.left; intervalEnd = interval.right; }
  }
  if (Number.isFinite(intervalStart)) supportedWidth += intervalEnd - intervalStart;
  return supportedWidth / baseWidth >= 0.5;
}

export function blockPlacementOverlaps(candidate: CreativeSceneElement, existing: readonly CreativeSceneElement[]): boolean {
  const bounds = blockBounds(candidate);
  return existing.filter(block => block.type.startsWith('block')).some(block => {
    const other = blockBounds(block);
    const overlapX = Math.min(bounds.right, other.right) - Math.max(bounds.left, other.left);
    const overlapY = Math.min(bounds.bottom, other.bottom) - Math.max(bounds.top, other.top);
    return overlapX > 0.5 && overlapY > 0.5;
  });
}

export function blockStackHeight(elements: readonly CreativeSceneElement[], groundY = 84): number {
  const tops = elements.filter(item => item.type.startsWith('block')).map(item => blockBounds(item).top);
  return tops.length ? Math.max(0, Math.round(groundY - Math.min(...tops))) : 0;
}
