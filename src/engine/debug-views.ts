import type { OctreeChannel, ShaderDebugMode } from '../makers/galaxy/types';
import { KERNEL, STOP } from './volume/ray-record';
import { freshViews, onBareOf, type OnBare } from './view-forms';

/** Whose levels a view can show: each host of the picture and each kind of thing. */
const hosts = ['universe', 'galaxies', 'ground', 'sea', 'clouds', 'air', 'volume', 'march',
  'stars', 'planets', 'moons', 'rings', 'water', 'particles'] as const;

export const things = ['alien-animal', 'alien-things', 'alien-wild', 'animal', 'beech-wood', 'far-wood',
  'fern', 'floating-isle', 'fungi', 'ground-pieces', 'hanging-rock', 'herb', 'laid-building', 'laid-things',
  'loose-stones', 'made-thing', 'old-town', 'old-works', 'place-things', 'rock-place', 'rock-roof',
  'rock-wall', 'sea-isle', 'sea-life', 'small-life', 'space-ship', 'space-station', 'standing-mist',
  'template', 'thrown-melt', 'tree'] as const;

export const levelViews = [...hosts, ...things];
export type LevelView = typeof levelViews[number];

export const REASONS = ['Skipped', 'Thin or bounded', 'Dense dust', 'Several systems', 'Screen', 'Resolved object', 'Carried gas'];
export const FAULTS = ['Clear', 'Not a number', 'Negative', 'Infinite', 'Above packed range', 'No ray', 'Stale'];
export const SOURCES = ['Traced', 'Page', 'Near trace and page', 'Outside page, filled', 'Sky tile', 'Coarser tile', 'Missing tile', 'Held march'];
export const colours = ['#080b14', '#e550ff', '#258fff', '#ff3930', '#ffd740', '#808898', '#46f7c5', '#ffffff'];
export const ramp = ['#000000', '#d03579', '#ffec53'];
export interface View {
  id: string;
  label: string;
  sentence: string;
  scale: string;
  categories?: string[];
  /** Drawn by the photograph's own shader. */ mode?: ShaderDebugMode;
  /** Cells drawn as lines, over the photograph and in the bare picture. */ channel?: OctreeChannel;
  /** Painted anew after each frame; the others are read once, when asked for. */ live?: boolean;
  /** A live one that is made of lines, marks and letters, by the flat renderer. */ flat?: boolean;
  levels?: LevelView;
  /** The bare engine in place of the photograph. */ bare?: boolean;
  onBare?: OnBare;
  aliases?: string[];
}

function view(id: string, label: string, sentence: string, scale: string | string[] = '0 black, half the maximum pink, maximum yellow', more: Partial<View> = {}): View {
  const onBare = onBareOf(id);
  return { id, label, sentence, ...onBare && { onBare }, ...more, ...(typeof scale === 'string' ? { scale } :
    { categories: scale, scale: scale.map((name, i) => i + ' ' + name + ' ' + colours[i]).join(', ') }) };
}

const CELLS = 'Red for the largest through green to violet for the finest, with a key';
export const views: readonly View[] = [
  view('photometric', 'Photometric', 'Show the photograph.', 'Display black 0 to white 1', { mode: 0, aliases: ['normal', 'default'] }),
  view('dust', 'Dust depth', 'Show optical depth through the foreground.', 'Inferno from 0, half colour at ln(2)/0.55', { mode: 1 }),
  view('transmission', 'Transmission', 'Show the fraction of light reaching the eye in each band.', 'Black 0 to white 1', { mode: 2 }),
  view('lod', 'Level of detail', 'Show the first dust level against the light.', 'Blue 0, green 1, amber 2, pink 3 or more', { mode: 3 }),
  view('overdraw', 'Overdraw', 'Count foreground contributions at each pixel.', 'Turbo from 0 to 240', { mode: 5 }),
  view('scattering', 'Scattering', 'Show scattered light alone.', 'Display black 0 to white 1', { mode: 6 }),
  view('population', 'Stellar population', 'Show which kind of star each point stands for.', 'One hue per stellar archetype', { mode: 4 }),
  view('bare', 'Bare', 'Draw places, sizes and levels as marks and lines, with no light.', 'White stars, one hue per level', { bare: true }),
  view('volume', 'Volume cells', 'Draw the cells the march reads. Late ones are counted apart.', CELLS, { channel: 'dust', aliases: ['missing'] }),
  view('gas', 'Gas cells', 'Draw the cells that hold gas.', CELLS, { channel: 'gas' }),
  view('ionised', 'Ionised gas cells', 'Draw the cells that hold ionised regions.', CELLS, { channel: 'ionised' }),
  view('stars', 'Star cells', 'Draw the cells the near stars come from.', CELLS, { channel: 'stars' }),
  view('tree', 'Whole tree', 'Draw every cell of the tree, parents too, and the outer box of each galaxy.', CELLS, { channel: 'whole' }),
  view('patches', 'Ground pages', 'Show the finest page there is at each hit.', 'Hue advances 60 degrees per level. White is missing', { live: true }),
  view('depth', 'Surface depth', 'Show the distance to the surface in metres.', 'Near white to far black, logarithmic', { live: true }),
  view('normals', 'Surface normals', 'Show which way the surface faces the eye.', 'View space XYZ mapped from -1…1 to RGB', { live: true }),
  view('stops', 'Light in stops', 'Show light by stop relative to 1 nMgy per pixel.', 'Grey from the least to the most', { live: true }),
  view('invalid', 'Invalid light', 'Mark light that cannot be.', 'Magenta for non-finite, yellow for negative, black otherwise', { live: true }),
  view('material', 'Material', 'Show the dominant substance of the ground pages.', 'One hue per substance, white where unknown', { live: true }),
  view('direct-light', 'Direct light', 'Show direct light on each sphere by band.', 'Linear to the peak', { live: true }),
  view('shadow', 'Shadow', 'Show the share of the first source hidden by spheres or the horizon.', 'White when hidden', { live: true }),
  view('collisions', 'Collisions', 'Draw the solid shapes and the sweep of a body among them.', 'Shapes cyan, sweep green or red on contact', { live: true, flat: true }),
  view('poses', 'Poses and footholds', 'Draw bones, joints, footholds, targets and paths from the clock.', 'White bones, green planted feet, amber swing, cyan targets, grey path', { live: true, flat: true }),
  view('exposure', 'Exposure', 'Show calibrated light in stops, with the exposure plan.', 'Black to white over the measured range', { live: true }),
  view('steps', 'March steps', 'Count integration steps along each ray.'),
  view('empty', 'Empty steps', 'Count steps with neither dust depth nor emitted light.'),
  view('samples', 'Field reads', 'Count field samples, including repeated samples.'),
  view('cells', 'Cells', 'Count cell visits, including empty cells and overlapping systems.'),
  view('levels', 'Levels crossed', 'Count the first cell level and each change of level in visit order.'),
  view('level', 'Deepest level', 'Show the greatest number of levels below a root.'),
  view('clouds', 'Clouds', 'Count cloud records read from march lists.'),
  view('regions', 'Gas regions', 'Count ionised region records read from march lists.'),
  view('shells', 'Shells', 'Count shell records read from march lists.'),
  view('nebulae', 'Planetary nebulae', 'Count planetary nebula records read from march lists.'),
  view('clusters', 'Clusters', 'Count cluster records read from march lists.'),
  view('sums', 'Grouped regions', 'Count records of unresolved regions read from march lists.'),
  view('screens', 'Screens', 'Count screens applied along the ray.'),
  view('kernel', 'March kernel', 'Show which kernel ran each tile.', KERNEL, { aliases: ['kernels'] }),
  view('reason', 'Tile choice', 'Show why the tile needed that kernel.', REASONS),
  view('end', 'Ray stop', 'Show why each ray ended.', STOP),
  view('distance', 'Ray end', 'Show the final axial coordinate in scene units.'),
  view('tau', 'Optical depth', 'Show the depth integrated before opaque tails are added.'),
  view('through', 'Light through', 'Show mean transmission across the three displayed bands.', 'Black 0, pink 0.5, yellow 1'),
  view('light', 'Gathered light', 'Show mean incident flux across the three displayed bands.'),
  view('time', 'Chip time', 'Show milliseconds for the kernel over the two march rows containing this tile.'),
  view('faults', 'Faults', 'Check depth, transmission and light before packing, and check stored rays.', FAULTS),
  view('reuse', 'Ray source', 'Show which part of the ray comes from a store.', SOURCES),
  view('age', 'Stored age', 'Show motion age as a fraction of the reuse limit.'),
  view('motion', 'Motion', 'Show the largest endpoint displacement on the page in march pixels.'),
  view('balls', 'Balls tested', 'Count balls reached by the body trace.'),
  view('air', 'Air steps', 'Count integration steps through the atmosphere.'),
  view('mist', 'Cloud steps', 'Count steps through local clouds and mist in the body trace.'),
  view('bounces', 'Bounces', 'Count reflected paths through air from glossy ground.'),
  view('part', 'Body path', 'Show the highest numbered part reached by the ray.', ['None', 'Ball test', 'Point', 'Face', 'Land', 'Air', 'Cloud', 'Reflection']),
  view('corners', 'Surface corners', 'Count corners per thing, largest first from the left.'),
  view('triangles', 'Surface triangles', 'Count surface triangles covering each pixel centre before the depth test.'),
  view('length', 'Path length', 'Show the length along recorded lens segments in kilometres.'),
  view('turns', 'Turns', 'Show accumulated deflection in complete turns.'),
  view('lens-steps', 'Lens steps', 'Count integration steps for paths that escape.'),
  view('error', 'Lens error', 'Compare escaping directions with the finer CPU trace in radians.'),
  view('grid', 'Bent grid', 'Bend a distant angular grid through the scene’s lenses.', ['Space', 'Line', 'Captured']),
  view('passes', 'Frame passes', 'Show known resource bytes per pass from the top down.'),
  view('writes', 'Repeated uploads', 'Show bytes uploaded again to the same buffer range.'),
  view('points', 'Points per tile', 'Count point requests per tile.'),
  view('dropped', 'Dropped points', 'Count requests left unwritten in each tile.'),
  ...levelViews.map(name => view('levels/' + name, 'Levels: ' + name.replaceAll('-', ' '), 'Show the level chosen for each thing, and why.', 'One hue per level', { live: true, flat: true, levels: name, aliases: [name] })),
  ...freshViews.map(([id, label, sentence, scale, onBare]) => view(id, label, sentence, scale, { bare: true, onBare })),
];
/** Read once, when asked for; nothing of it stays on. */
export const isSnapshot = (v: View) => v.mode === undefined && !v.channel && !v.live && !v.bare;
export function viewByName(name: string) {
  name = name.toLowerCase();
  return views.find(v => v.id === name) ?? views.find(v => v.label.toLowerCase() === name || v.aliases?.includes(name) || v.mode !== undefined && String(v.mode) === name);
}
