/**
 * Gameplay artwork registry. Paths are reserved now so supplied illustrations
 * can be connected by assetId without changing saved documents or editor logic.
 */
export interface CreativeAssetDefinition {
  assetId: string;
  path: string;
  activity: Exclude<import('./types').CreativeActivityKind, 'number-paint'>;
  role: 'background' | 'object' | 'growth-stage' | 'tool' | 'effect';
}

export const CREATIVE_ASSET_MANIFEST: readonly CreativeAssetDefinition[] = [
  { assetId: 'garden.background.spring', path: 'gameplay/garden/background-spring.png', activity: 'magic-garden', role: 'background' },
  ...(['daisy', 'tulip', 'sunflower', 'rose'] as const).flatMap(kind => [
    { assetId: `garden.plant.${kind}.seed`, path: `gameplay/garden/plants/${kind}-seed.png`, activity: 'magic-garden' as const, role: 'growth-stage' as const },
    ...([1, 2, 3, 4] as const).map(stage => ({ assetId: `garden.plant.${kind}.stage-${stage}`, path: `gameplay/garden/plants/${kind}-stage-${stage}.png`, activity: 'magic-garden' as const, role: 'growth-stage' as const })),
  ]),
  { assetId: 'garden.plant.tree.seed', path: 'gameplay/garden/plants/tree-seed.png', activity: 'magic-garden', role: 'growth-stage' },
  ...([1, 2, 3, 4] as const).map(stage => ({ assetId: `garden.plant.tree.stage-${stage}`, path: `gameplay/garden/plants/tree-stage-${stage}.png`, activity: 'magic-garden' as const, role: 'growth-stage' as const })),
  { assetId: 'garden.tool.watering-can.idle', path: 'gameplay/garden/tools/watering-can-idle.png', activity: 'magic-garden', role: 'tool' },
  { assetId: 'garden.tool.watering-can.pour', path: 'gameplay/garden/tools/watering-can-pour.png', activity: 'magic-garden', role: 'tool' },
  { assetId: 'garden.object.pond', path: 'gameplay/garden/objects/pond.png', activity: 'magic-garden', role: 'object' },
  ...([1, 2, 3] as const).map(variant => ({ assetId: `garden.object.stone.${variant}`, path: `gameplay/garden/objects/stone-${variant}.png`, activity: 'magic-garden' as const, role: 'object' as const })),
  { assetId: 'garden.object.butterfly', path: 'gameplay/garden/objects/butterfly.png', activity: 'magic-garden', role: 'object' },
  { assetId: 'garden.effect.water-drop', path: 'gameplay/garden/effects/water-drop.png', activity: 'magic-garden', role: 'effect' },
  { assetId: 'garden.effect.sparkle', path: 'gameplay/garden/effects/sparkle.png', activity: 'magic-garden', role: 'effect' },
  { assetId: 'garden.effect.sun-ray', path: 'gameplay/garden/effects/sun-ray.png', activity: 'magic-garden', role: 'effect' },
  { assetId: 'shapes.wheel', path: 'gameplay/shapes/wheel.png', activity: 'shape-invention', role: 'object' },
  { assetId: 'pattern.bead.star', path: 'gameplay/pattern/bead-star.png', activity: 'pattern-workshop', role: 'object' },
  { assetId: 'blocks.triangle', path: 'gameplay/blocks/block-triangle.png', activity: 'block-workshop', role: 'object' },
];

const discoveredAssets = import.meta.glob('../assets/imagination/gameplay/**/*.{png,webp,svg}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const pathToUrl = new Map(Object.entries(discoveredAssets).map(([path, url]) => [path.replace('../assets/imagination/', ''), url]));
const definitionById = new Map(CREATIVE_ASSET_MANIFEST.map(definition => [definition.assetId, definition]));

export function creativeAssetDefinition(assetId: string): CreativeAssetDefinition | undefined {
  return definitionById.get(assetId);
}

export function creativeAssetUrl(assetId: string): string | undefined {
  const definition = definitionById.get(assetId);
  return definition ? pathToUrl.get(definition.path) : undefined;
}

export function availableCreativeAssetIds(): string[] {
  return CREATIVE_ASSET_MANIFEST.filter(asset => pathToUrl.has(asset.path)).map(asset => asset.assetId);
}
