import { KERNEL, STOP } from './volume/ray-record';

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
  mode?: number;
}

function view(id: string, label: string, sentence: string, scale: string | string[] = '0 black, half the maximum pink, maximum yellow', mode?: number): View {
  return { id, label, sentence, mode, ...(typeof scale === 'string' ? { scale } :
    { categories: scale, scale: scale.map((name, i) => i + ' ' + name + ' ' + colours[i]).join(', ') }) };
}

export const views = [
  view('photometric', 'Photometric', 'Show the photograph.', 'Display black 0 to white 1', 0),
  view('dust', 'Dust depth', 'Show optical depth through the foreground.', 'Inferno from 0, half colour at ln(2)/0.55', 1),
  view('transmission', 'Transmission', 'Show the fraction of light reaching the eye in each band.', 'Black 0 to white 1', 2),
  view('lod', 'Level of detail', 'Show the first dust level against the light.', 'Blue 0, green 1, amber 2, pink 3 or more', 3),
  view('overdraw', 'Overdraw', 'Count foreground contributions at each pixel.', 'Turbo from 0 to 240', 5),
  view('scattering', 'Scattering', 'Show scattered light alone.', 'Display black 0 to white 1', 6),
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
  view('kernel', 'March kernel', 'Show which kernel ran each tile.', KERNEL),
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
  view('exposure', 'Exposure', 'Read the exposure plan and show the shutter time in seconds.'),
  view('points', 'Points per tile', 'Count point requests per tile.'),
  view('dropped', 'Dropped points', 'Count requests left unwritten in each tile.'),
];
export const shaderOptions = Object.fromEntries(views.filter(v => v.mode !== undefined).map(v => [v.label, v.mode!]));
export const viewByName = (id: string) => views.find(v => v.id === id || v.label.toLowerCase() === id || String(v.mode ?? '') === id && !!id);
