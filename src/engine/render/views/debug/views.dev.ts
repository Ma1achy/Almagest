import type { OctreeChannel, ShaderDebugMode, ViewCard } from '../../../../core/plugs/views';
import { isLayer, type LayerChoice } from '../../debug-picture/draws';
import { plugCards } from '../../../../core/plugs/cards';
import { formOf, levelForm, type OnBare } from '../view-forms.dev';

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
export { heat as ramp } from '../view-forms.dev';
export interface View extends LayerChoice {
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
  return { id, label, sentence, ...more, ...(typeof scale === 'string' ? { scale } :
    { categories: [...scale], scale: scale.map((name, i) => i + ' ' + name + ' ' + colours[i]).join(', ') }) };
}

const pluggedViews: readonly View[] = plugCards.flatMap(owner => (owner.views ?? [])
  .filter((entry): entry is ViewCard & { readonly order: number } => entry.order !== undefined)
  .map(card => {
    const { order, id, label, sentence, scale, aliases, onBare: _form, ...more } = card;
    const onBare = formOf(owner.id, card);
    return { order, entry: view(id, label, sentence, scale, { ...more, ...onBare && { onBare }, ...aliases && { aliases: [...aliases] } }) };
  })).sort((a, b) => a.order - b.order).map(row => row.entry);

export const views: readonly View[] = [
  ...pluggedViews,
  ...levelViews.map(name => view('levels/' + name, 'Levels: ' + name.replaceAll('-', ' '), 'Show the level chosen for each thing, and why.', 'One hue per level', { live: true, flat: true, levels: name, aliases: [name], onBare: levelForm(name) })),
];
export const REASONS = views.find(v => v.id === 'reason')!.categories!;
export const isSnapshot = (v: View) => v.mode === undefined && !v.channel && !v.live && !v.bare;
export function viewByName(name: string) {
  name = name.toLowerCase();
  const [base, ...layers] = name.split('+');
  if (base && layers.length) {
    const view = views.find(v => v.id === base && (v.id === 'bare' || v.channel));
    if (!view) return;
    if (layers.length === 1 && layers[0] === 'none') return { ...view, id: name, layers: [] };
    if (!layers.every(isLayer) || new Set(layers).size !== layers.length) return;
    return { ...view, id: name, layers };
  }
  return views.find(v => v.id === name) ?? views.find(v => v.label.toLowerCase() === name || v.aliases?.includes(name) || v.mode !== undefined && String(v.mode) === name);
}
