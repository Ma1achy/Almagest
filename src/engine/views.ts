import type { DebugOverlayConfig, ObsState, ShaderDebugMode } from '../makers/galaxy/types';

const hosts = ['universe', 'galaxies', 'ground', 'sea', 'clouds', 'air', 'volume', 'march',
  'stars', 'planets', 'moons', 'rings', 'water'] as const;

export const things = ['alien-animal', 'alien-things', 'alien-wild', 'animal', 'beech-wood', 'far-wood',
  'fern', 'floating-isle', 'fungi', 'ground-pieces', 'hanging-rock', 'herb', 'laid-building', 'laid-things',
  'loose-stones', 'made-thing', 'old-town', 'old-works', 'place-things', 'rock-place', 'rock-roof',
  'rock-wall', 'sea-isle', 'sea-life', 'small-life', 'space-ship', 'space-station', 'standing-mist',
  'template', 'thrown-melt', 'tree'] as const;

export const levelViews = [...hosts, ...things];
export type LevelView = typeof levelViews[number];

interface View {
  name: string; label: string; colours: string; numbers: string[];
  mode?: ShaderDebugMode; channel?: 'dust' | 'stars'; overlay?: boolean; aliases?: string[];
  /** Whose levels it shows. */ levels?: LevelView;
}
export const views: readonly View[] = [
  { name: 'photometric', label: 'Photometric', colours: 'Camera bands', numbers: ['bandWavelengthsUm'], mode: 0, aliases: ['normal', 'default'] },
  { name: 'dust', label: 'Dust depth', colours: 'Inferno from thin to thick', numbers: ['tauV'], mode: 1 },
  { name: 'transmission', label: 'Transmission', colours: 'Remaining light in each band', numbers: ['fraction'], mode: 2 },
  { name: 'lod', label: 'Level of detail', colours: 'Volume by level, grey stars', numbers: ['contentLevel', 'footprintLevel'], mode: 3 },
  { name: 'population', label: 'Stellar population', colours: 'One hue per stellar archetype', numbers: ['archetype'], mode: 4 },
  { name: 'steps', label: 'March steps', colours: 'Black to white by log of steps per ray', numbers: ['steps', 'maxSteps', 'rays'], mode: 7, overlay: true },
  { name: 'scattering', label: 'Scattering', colours: 'Scattered light by band', numbers: ['light'], mode: 6 },
  { name: 'volume', label: 'Volume cells', colours: 'Blue, green, amber, pink by level. Red is missing', numbers: ['level', 'missing'], channel: 'dust', aliases: ['missing'] },
  { name: 'stars', label: 'Star cells', colours: 'Blue, green, amber, pink by level', numbers: ['level','weight'], channel: 'stars' },
  { name: 'patches', label: 'Ground pages', colours: 'Finest resident level at the hit, hue advances 60 degrees per level. White is missing', numbers: ['byLevel','late','coarser'], overlay: true },
  { name: 'depth', label: 'Surface depth', colours: 'Near white to far black, logarithmic', numbers: ['distanceM'], overlay: true },
  { name: 'normals', label: 'Surface normals', colours: 'View space XYZ mapped from -1…1 to RGB', numbers: ['normal'], overlay: true },
  { name: 'stops', label: 'Light in stops', colours: 'Grey ramps by stop relative to 1 nMgy per pixel', numbers: ['minStops','maxStops'], overlay: true },
  { name: 'invalid', label: 'Invalid light', colours: 'Magenta for non-finite, yellow for negative, black otherwise', numbers: ['nonFinite','negative'], overlay: true },
  { name: 'kernels', label: 'Tile kernels', colours: 'Black skipped, blue light, green dense single, amber dense multiple, pink primitives, white whole', numbers: ['raysByKernel'], mode: 8, overlay: true },
  { name: 'overdraw', label: 'Overdraw', colours: 'Turbo from 0 to 240 splat contributions per pixel', numbers: ['fragments'], mode: 5 },
  { name: 'material', label: 'Material', colours: 'Dominant substance from the ground pages, white where unknown. See materials for the key', numbers: ['materials'], overlay: true },
  { name: 'light', label: 'Light alone', colours: 'Direct light on the sphere by band, linear to peak', numbers: ['peak'], overlay: true },
  { name: 'shadow', label: 'Shadow', colours: 'Share of the first source hidden by spheres or the horizon, white when hidden', numbers: ['fraction'], overlay: true },
  { name: 'collisions', label: 'Collisions', colours: 'Solid objects in cyan, sweep in green or red on contact', numbers: ['shapes','sweep'], overlay: true },
  { name: 'motion', label: 'Motion', colours: 'Red and green for X and Y', numbers: ['pixels'] },
  { name: 'exposure', label: 'Exposure', colours: 'Calibrated light in stops, black to white over the measured range', numbers: ['seconds','fNumber','iso','stops'], overlay: true },
  ...levelViews.map(name => ({ name: 'levels/' + name, label: 'Levels: ' + name.replaceAll('-', ' '), colours: 'One hue per level',
    numbers: ['marks', 'rows', 'forms', 'cells'], overlay: true, levels: name, aliases: [name] })),
];
export const available = (v: View) => v.mode !== undefined || !!v.channel || !!v.overlay;
export const viewOptions = Object.fromEntries(views.filter(available).map(v => [v.label, v.mode ?? v.name]));
export const findView = (s: string) => views.find(v => v.name === s || v.label.toLowerCase() === s || v.aliases?.includes(s) || v.mode !== undefined && String(v.mode) === s);
export interface ViewHost { debug: DebugOverlayConfig; obs: ObsState; markDirty(): void }
const overlays = new WeakMap<ViewHost, string>();
const leaving = new WeakMap<ViewHost, () => void>();
/** What a view switched on for itself goes off with it. */
export const whenLeft = (s: ViewHost, off: () => void) => { leaving.set(s, off); };
export const selectedView = (s: ViewHost) => s.debug.showOctree ? s.debug.octreeChannel === 'stars' ? 'stars' : 'volume'
  : s.obs.shaderDebugMode || overlays.get(s) || 0;
export const overlayOf = (s: ViewHost) => {
  if (!s.obs.shaderDebugMode && !overlays.has(s)) return;
  const view = findView(String(selectedView(s)));
  return view?.overlay ? view.name : undefined;
};
export const viewControl = (s: ViewHost) => ({
  options: viewOptions, read: () => selectedView(s), write: (value: unknown) => selectView(s, String(value)),
});
export function selectView(s: ViewHost, value: string | number) {
  const v = findView(String(value).toLowerCase());
  if (!v || !available(v)) throw Error('Choose an available view from views');
  leaving.get(s)?.();
  leaving.delete(s);
  s.debug.shaderDebugMode = s.obs.shaderDebugMode = v.mode ?? 0;
  if (v.channel) s.debug.octreeChannel = v.channel;
  s.debug.showOctree = !!v.channel;
  if (v.overlay && !v.mode) overlays.set(s, v.name);
  else overlays.delete(s);
  s.markDirty();
}
