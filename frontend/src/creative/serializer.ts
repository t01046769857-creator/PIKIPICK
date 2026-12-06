import type { CreativeArtwork, CreativeDocument, CreativeSceneDocument, NumberPaintCell, NumberPaintDocument } from './types';

export const creativeArtworkStorageKey = 'pikipick.creative-studio.artworks.v1';

function isNumberPaintCell(value: unknown): value is NumberPaintCell {
  if (!value || typeof value !== 'object') return false;
  const cell = value as Partial<NumberPaintCell>;
  return typeof cell.id === 'string'
    && typeof cell.column === 'number'
    && typeof cell.row === 'number'
    && typeof cell.targetNumber === 'number'
    && (typeof cell.color === 'string' || cell.color === null);
}

function isNumberPaintDocument(value: unknown): value is NumberPaintDocument {
  if (!value || typeof value !== 'object') return false;
  const document = value as Partial<NumberPaintDocument>;
  return document.schemaVersion === 1
    && document.kind === 'number-paint'
    && typeof document.id === 'string'
    && typeof document.title === 'string'
    && typeof document.templateId === 'string' && document.templateId.length > 0
    && (document.mode === undefined || document.mode === 'number' || document.mode === 'addition' || document.mode === 'free')
    && typeof document.columns === 'number'
    && typeof document.rows === 'number'
    && Array.isArray(document.cells)
    && document.cells.every(isNumberPaintCell)
    && typeof document.createdAt === 'number'
    && typeof document.updatedAt === 'number';
}

function isCreativeSceneDocument(value: unknown): value is CreativeSceneDocument {
  if (!value || typeof value !== 'object') return false;
  const document = value as Partial<CreativeSceneDocument>;
  const allowedKinds = ['shape-invention', 'mirror-drawing', 'pattern-workshop', 'magic-garden', 'block-workshop'];
  return document.schemaVersion === 2
    && typeof document.id === 'string'
    && typeof document.kind === 'string' && allowedKinds.includes(document.kind)
    && typeof document.title === 'string'
    && Array.isArray(document.elements)
    && document.elements.every(element => element && typeof element.id === 'string' && typeof element.type === 'string'
      && Number.isFinite(element.x) && Number.isFinite(element.y) && typeof element.color === 'string'
      && Number.isFinite(element.size) && Number.isFinite(element.rotation)
      && (element.assetId === undefined || typeof element.assetId === 'string')
      && (element.plantCare === undefined || (!!element.plantCare && Number.isFinite(element.plantCare.water) && Number.isFinite(element.plantCare.sunlight) && Number.isFinite(element.plantCare.stage)))
      && (element.points === undefined || (Array.isArray(element.points) && element.points.every(point => !!point && Number.isFinite(point.x) && Number.isFinite(point.y)))))
    && !!document.settings && typeof document.settings === 'object'
    && typeof document.createdAt === 'number' && typeof document.updatedAt === 'number';
}

function isCreativeDocument(value: unknown): value is CreativeDocument {
  return isNumberPaintDocument(value) || isCreativeSceneDocument(value);
}

function isCreativeArtwork(value: unknown): value is CreativeArtwork {
  if (!value || typeof value !== 'object') return false;
  const artwork = value as Partial<CreativeArtwork>;
  return typeof artwork.id === 'string'
    && (artwork.status === 'draft' || artwork.status === 'completed')
    && isCreativeDocument(artwork.document)
    && typeof artwork.createdAt === 'number'
    && typeof artwork.updatedAt === 'number';
}

export function readCreativeArtworks(): CreativeArtwork[] {
  if (typeof window === 'undefined') return [];
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(creativeArtworkStorageKey) ?? '[]');
    return Array.isArray(value)
      ? value.filter(isCreativeArtwork).sort((left, right) => right.updatedAt - left.updatedAt)
      : [];
  } catch {
    return [];
  }
}

export function writeCreativeArtworks(artworks: readonly CreativeArtwork[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(creativeArtworkStorageKey, JSON.stringify(artworks.slice(0, 24)));
    return true;
  } catch {
    return false;
  }
}
