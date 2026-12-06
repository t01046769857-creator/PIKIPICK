export type CreativeActivityKind =
  | 'number-paint'
  | 'shape-invention'
  | 'mirror-drawing'
  | 'pattern-workshop'
  | 'magic-garden'
  | 'block-workshop';

export interface NumberPaintCell {
  id: string;
  column: number;
  row: number;
  targetNumber: number;
  color: string | null;
}

export interface NumberPaintDocument {
  schemaVersion: 1;
  id: string;
  kind: 'number-paint';
  title: string;
  /** Stable template key; old `kite` and `balloon` values remain valid. */
  templateId: string;
  /** Optional for v1 compatibility; records the visual notation used in the editor. */
  mode?: 'number' | 'addition' | 'free';
  columns: number;
  rows: number;
  cells: NumberPaintCell[];
  createdAt: number;
  updatedAt: number;
}

export interface CreativeSceneElement {
  id: string;
  type: string;
  x: number;
  y: number;
  color: string;
  size: number;
  rotation: number;
  value?: string;
  /** Optional asset lookup key; vector fallbacks keep old works editable. */
  assetId?: string;
  /** Per-plant care. Absent on old saved scenes and treated as zero care. */
  plantCare?: { water: number; sunlight: number; stage: number };
  points?: Array<{ x: number; y: number }>;
}

export interface CreativeSceneDocument {
  schemaVersion: 2;
  id: string;
  kind: Exclude<CreativeActivityKind, 'number-paint'>;
  title: string;
  elements: CreativeSceneElement[];
  settings: Record<string, string | number | boolean>;
  createdAt: number;
  updatedAt: number;
}

export type CreativeDocument = NumberPaintDocument | CreativeSceneDocument;

export interface CreativeArtwork<TDocument extends CreativeDocument = CreativeDocument> {
  id: string;
  status: 'draft' | 'completed';
  document: TDocument;
  createdAt: number;
  updatedAt: number;
}

export interface CreativePaletteColor {
  id: string;
  label: string;
  color: string;
}
