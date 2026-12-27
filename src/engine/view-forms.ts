import type { ItemValue } from './views/items';
import { cellColour } from './debug-picture/cells';

export type Channel = readonly [number, number, number, number];
export interface LookForm {
  readonly what: 'distance' | 'tilt' | 'count' | 'tiles' | 'item' | 'seam';
  readonly unit: string;
  readonly channel?: Channel;
  readonly item?: ItemValue;
  readonly only?: string;
  readonly logarithmic?: boolean;
  readonly range?: readonly [number, number];
  readonly colours: readonly string[];
  readonly stepped?: boolean;
}
export type PanelName = 'passes' | 'writes' | 'time' | 'dropped' | 'memory' | 'waits' | 'failing' | 'lag' | 'clock';
export interface OnBare {
  readonly label?: string;
  readonly sentence?: string;
  readonly scale?: string;
  readonly look?: LookForm;
  readonly panel?: PanelName;
  readonly field?: string;
  readonly waits?: string;
}

const hex = (abgr: number) => '#' + [0, 8, 16].map(bit => (abgr >>> bit & 255).toString(16).padStart(2, '0')).join('');
const far = ['#fff6d8', '#ffc24a', '#ff6b35', '#d8347e', '#8a45e6', '#3f7dfa', '#27d3d6'];
const heat = ['#000000', '#d03579', '#ffec53'];
const steps = Array.from({ length: 13 }, (_, i) => hex(cellColour(i - 2)));
const hues = ['#e550ff', '#258fff', '#ff3930', '#ffd740', '#808898', '#46f7c5', '#ffffff', '#ff9b45'];
const HEAT = '0 black, half the most pink, the most yellow';
const TILES = HEAT + '. A tile is 16 pixels wide and tells up to 2,048';
const LEVELS = 'Red for the largest cell through green to violet, thirteen steps, then again';

const count = (channel: Channel, unit: string): LookForm => ({ what: 'count', channel, unit, colours: heat });
const tiles = (channel: Channel, unit: string): LookForm => ({ what: 'tiles', channel, unit, colours: heat });
const levels = (only: string): OnBare => ({ scale: LEVELS, look: { what: 'item', item: 'level', only, unit: 'level', colours: steps, stepped: true } });
const waits = (waits: string): OnBare => ({ waits });

const gas = waits('gas and dust in the new picture'), light = waits('light on surfaces in the new picture'), bent = waits('bent light in the new picture');
const air = waits('air, sea and clouds in the new picture'), shapes = waits('things with a shape in the new picture: they stand as marks and axes');
const oneLevel = waits('a second level of it: it is drawn in one');

const forms: Readonly<Record<string, OnBare>> = {
  photometric: light, stops: light, 'direct-light': light, shadow: light, exposure: light, invalid: light,
  population: waits('the kind of each star among what its mark carries'),
  collisions: waits('the solid shapes drawn into the new picture; physics shapes lists them'),
  poses: waits('bodies that move in the new picture'),
  overdraw: { sentence: 'Count how often each pixel is painted, before anything hides anything.', scale: HEAT, look: count([1, 1, 1, 1], 'paintings') },
  triangles: { sentence: 'Count the triangles over each pixel, before anything hides anything.', scale: HEAT, look: count([1, 0, 0, 0], 'triangles') },
  points: { sentence: 'Count the marks whose middle lies in each tile.', scale: TILES, look: tiles([0, 0, 1, 0], 'marks') },
  distance: { label: 'Distance', sentence: 'Colour everything by its distance from the eye.', scale: 'Near pale through orange, red and violet to far blue', look: { what: 'distance', unit: 'm', logarithmic: true, colours: far } },
  depth: { sentence: 'Show the distance from the eye to what is seen.', scale: 'Near white to far grey by powers of ten, nothing black', look: { what: 'distance', unit: 'm', logarithmic: true, colours: ['#ffffff', '#303038'] } },
  normals: { sentence: 'Show which way each surface faces.', scale: 'Right red, up green, toward the eye blue. The number is the tilt from the eye', look: { what: 'tilt', unit: '°', range: [0, 90], colours: ['#8080ff', '#808080'] } },
  corners: { sentence: 'Count the corners of each surface that is drawn.', scale: 'Few black to many yellow by powers of ten', look: { what: 'item', item: 'corners', unit: 'corners', logarithmic: true, colours: heat } },
  material: { sentence: 'Show the main material of the ground.', scale: 'One hue for each material, named in the key', field: 'ground.matter' },
  passes: { sentence: 'Show the time and the bytes of each step of a picture.', scale: 'A bar for each step', panel: 'passes' },
  writes: { sentence: 'Show the bytes sent to the chip, and those sent again to the same place.', scale: 'A bar for each buffer', panel: 'writes' },
  time: { sentence: 'Show the time on the chip of each pass.', scale: 'A bar for each pass', panel: 'time' },
  dropped: { sentence: 'Show what was left out because a picture has no more room.', scale: 'A bar for each limit', panel: 'dropped' },
  balls: waits('nothing: the new picture draws balls as surfaces and tests none'),
  air, mist: air, bounces: air, part: air, 'levels/sea': air, 'levels/clouds': air, 'levels/air': air, 'levels/water': air,
  length: bent, turns: bent, 'lens-steps': bent, error: bent, grid: bent,
  'levels/ground': levels('ground'), 'levels/stars': levels('stars'),
  'levels/universe': waits('the level of each mark of the web among what it carries; frame counts them'),
  'levels/galaxies': oneLevel, 'levels/planets': oneLevel, 'levels/moons': oneLevel, 'levels/rings': oneLevel,
  'levels/volume': gas, 'levels/march': gas, 'levels/particles': waits('particles in the new picture'),
};
for (const id of ['dust', 'transmission', 'lod', 'scattering', 'steps', 'empty', 'samples', 'cells', 'levels', 'level', 'clouds', 'regions', 'shells', 'nebulae',
  'clusters', 'sums', 'screens', 'kernel', 'reason', 'end', 'tau', 'through', 'light', 'faults', 'reuse', 'age', 'motion']) Object.assign(forms, { [id]: gas });

export const onBareOf = (id: string): OnBare | undefined => forms[id] ?? (id.startsWith('levels/') ? shapes : undefined);

type Fresh = readonly [id: string, label: string, sentence: string, scale: string, form: OnBare];
export const freshViews: readonly Fresh[] = [
  ['lack', 'Error on the picture', 'Show how far what is drawn may be off, against the one pixel that is wanted.', 'Blue finer than wanted, white 1 pixel, red coarser',
    { look: { what: 'item', item: 'error', unit: 'px', logarithmic: true, range: [1 / 16, 16], colours: ['#2060ff', '#ffffff', '#ff2020'] } }],
  ['size', 'Size on the picture', 'Show the radius that each thing has on the picture.', 'Small black to large yellow by powers of ten',
    { look: { what: 'item', item: 'size', unit: 'px', logarithmic: true, colours: heat } }],
  ['seams', 'Seams between levels', 'Show where a level meets another, and by how many levels they differ.', 'Dark 0, yellow 1, red 2, white 3 or more',
    { look: { what: 'seam', item: 'level', unit: 'levels apart', range: [0, 3], colours: ['#202834', '#ffd740', '#ff3930', '#ffffff'] } }],
  ['shown', 'Time shown', 'Show for how long each thing has been in the picture as it is.', 'New white, 10 seconds blue, 20 seconds and more dark',
    { look: { what: 'item', item: 'shown', unit: 's', range: [0, 20], colours: ['#ffffff', '#3f7fd0', '#202834'] } }],
  ['world', 'Level of the world', 'Show which level of the one tree made each thing.', 'One hue for each level, named in the key',
    { look: { what: 'item', item: 'world', unit: 'level of the tree', colours: hues, stepped: true } }],
  ['triangle-tiles', 'Triangles per tile', 'Count the triangles whose middle lies in each tile.', TILES, { look: tiles([1, 0, 0, 0], 'triangles') }],
  ['waits', 'What waits', 'List what is not made yet, who asked for it and why, and what is being made.', 'A bar for each maker', { panel: 'waits' }],
  ['failing', 'What fails', 'List what goes on failing, with its reason.', 'One line for each', { panel: 'failing' }],
  ['memory', 'Memory by owner', 'Show the bytes that each owner holds.', 'A bar for each owner', { panel: 'memory' }],
  ['lag', 'Lag spikes', 'Show the time between pictures, and what each long one was busy with.', 'A line over time, milliseconds', { panel: 'lag' }],
  ['clock', 'Clock and picture', 'Compare the clock of the universe with the date that the picture shows.', 'Seconds', { panel: 'clock' }],
];
