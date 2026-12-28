import type { OctreeChannel, ShaderDebugMode, ViewCard } from '../../../../core/plugs/views';
import { plugCards } from '../../../../core/plugs/cards';
import { freshViews, onBareOf, type OnBare } from '../view-forms.dev';

const hosts = ['universe', 'galaxies', 'ground', 'sea', 'clouds', 'air', 'volume', 'march',
  'stars', 'planets', 'moons', 'rings', 'water', 'particles'] as const;

export const things = ['alien-animal', 'alien-things', 'alien-wild', 'animal', 'beech-wood', 'far-wood',
  'fern', 'floating-isle', 'fungi', 'ground-pieces', 'hanging-rock', 'herb', 'laid-building', 'laid-things',
  'loose-stones', 'made-thing', 'ossar', 'works', 'place-things', 'rock-place', 'rock-roof',
  'rock-wall', 'sea-isle', 'sea-life', 'small-life', 'space-ship', 'space-station', 'standing-mist',
  'template', 'thrown-melt', 'tree'] as const;

export const levelViews = [...hosts, ...things];
export type LevelView = typeof levelViews[number];

export const colours = ['#080b14', '#e550ff', '#258fff', '#ff3930', '#ffd740', '#808898', '#46f7c5', '#ffffff'];
export const ramp = ['#000000', '#d03579', '#ffec53'];
export interface View {
  id: string;
  label: string;
  sentence: string;
  scale: string;
  categories?: string[];
  mode?: ShaderDebugMode;
  channel?: OctreeChannel;
  live?: boolean;
  flat?: boolean;
  levels?: LevelView;
  bare?: boolean;
  onBare?: OnBare;
  aliases?: string[];
}

function view(id: string, label: string, sentence: string, scale: string | readonly string[] = '0 black, half the maximum pink, maximum yellow', more: Partial<View> = {}): View {
  const onBare = onBareOf(id);
  return { id, label, sentence, ...onBare && { onBare }, ...more, ...(typeof scale === 'string' ? { scale } :
    { categories: [...scale], scale: scale.map((name, i) => i + ' ' + name + ' ' + colours[i]).join(', ') }) };
}

const pluggedViews: readonly View[] = plugCards
  .flatMap(card => card.views ?? [])
  .filter((entry): entry is ViewCard & { readonly order: number } => entry.order !== undefined)
  .sort((a, b) => a.order - b.order)
  .map(({ order: _order, id, label, sentence, scale, aliases, ...more }) =>
    view(id, label, sentence, scale, { ...more, ...aliases && { aliases: [...aliases] } }));

export const views: readonly View[] = [
  ...pluggedViews,
  ...levelViews.map(name => view('levels/' + name, 'Levels: ' + name.replaceAll('-', ' '), 'Show the level chosen for each thing, and why.', 'One hue per level', { live: true, flat: true, levels: name, aliases: [name] })),
  ...freshViews.map(([id, label, sentence, scale, onBare]) => view(id, label, sentence, scale, { bare: true, onBare })),
];
export const REASONS = views.find(v => v.id === 'reason')!.categories!;
export const isSnapshot = (v: View) => v.mode === undefined && !v.channel && !v.live && !v.bare;
export function viewByName(name: string) {
  name = name.toLowerCase();
  return views.find(v => v.id === name) ?? views.find(v => v.label.toLowerCase() === name || v.aliases?.includes(name) || v.mode !== undefined && String(v.mode) === name);
}
