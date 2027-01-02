import phase from '../../../../../../src/engine/render/shaders/phase.wgsl?raw';
import { unit, sub, cross, type Vector3 } from '../../../../../../src/core/math/vec';
import { makeDefaultObs } from '../../../../../../src/engine/render/camera/defaults';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { GalaxyCells } from '../../../../../../src/engine/render/volume/galaxies/cells';
import { GalaxyColour } from '../../../../../../src/engine/render/volume/galaxies/layout';
import { galaxyColour } from '../../../../../../src/engine/render/volume/galaxies/colour';
import { galaxyMatter, type GalaxyMatter } from '../../../../../../src/engine/render/volume/galaxies/matter';
import { LIGHT_FILL, LIGHT_TABLE_ROWS } from '../../../../../../src/engine/render/volume/galaxies/light-table';
import { galaxyPart } from '../../../../../../src/engine/render/volume/galaxies/part';
import { visibleBands } from '../../../../../../src/engine/render/matter/surface/answers';
import { gasDiscsOf } from '../../../../../../src/engine/render/volume/light/galaxy-midplanes';
import { TreeOnChip } from '../../../../../../src/engine/render/volume/tree/chip';
import { FlatTree } from '../../../../../../src/engine/render/volume/tree/content';
import type { GalaxyStructureContext } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { sceneFrame } from '../../../../../../src/universe/time/scene-frames';
import { drawNative, runNative } from '../../../../helpers/native';

export const observed = {
  ...makeDefaultObs(), surveyPreset: 'custom_lambda' as const, distanceMpc: 1, redshiftZ: 0,
  bandWavelengthsUm: visibleBands.channels.map(samples => samples[0]![0]) as Vector3,
};

export interface Shot { readonly eye: Vector3; readonly at: Vector3; readonly fov: number; readonly up?: Vector3; /** The width of a ray over its length, where the picture has fewer rays than pixels. */ readonly cone?: number }
export interface Open { readonly matter: GalaxyMatter; readonly colour: Float32Array; readonly tree: FlatTree; readonly chip: TreeOnChip; readonly cells: GalaxyCells; nebulae?: readonly Float32Array[]; clouded?: boolean }

export function openGalaxy(ctx: GalaxyStructureContext, side: number): Open {
  const matter = galaxyMatter(ctx, side), data = { structureCtx: ctx };
  const tree = new FlatTree(sceneFrame(ctx.units.kpcPerUnit), data, gasDiscsOf(data));
  const cells = new GalaxyCells(matter.peaks);
  return { matter, colour: galaxyColour(matter.mixture, observed), tree, cells, chip: new TreeOnChip(tree.tree, 0, cells, 'test') };
}

export function store({ matter, colour, chip, nebulae = [] }: Open): { rows: Float32Array; at: readonly [number, number, number, number] } {
  chip.sync();
  const parts = [matter.rows, colour, chip.data, ...nebulae], rows = new Float32Array(parts.reduce((n, part) => n + part.length, 0));
  const at: number[] = [];
  let first = 0;
  for (const part of parts) { rows.set(part, first); at.push(first / 4); first += part.length; }
  return { rows, at: [at[0]!, at[1]!, at[2]!, at[3] ?? 0] };
}

const plain = (code: string) => code.replace(/^\/\/\s*#import\s+.+$/gm, '');
const HEAD = `
struct VolumePart { light: vec3f, transmission: vec3f, samples: u32 }
@group(0) @binding(0) var<storage, read> volume_store: array<vec4f>;
@group(0) @binding(1) var<storage, read> ask: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> told: array<vec4f>;
`;
export const marchCode = (edit: (code: string) => string = code => code) =>
  edit([plain(phase), HEAD, ...galaxyPart.modules.slice(0, -1).map(plain)].join('\n'));

export const constant = (code: string, name: string, value: string) => {
  const found = new RegExp(`(const ${name}: \\w+ = )[^;]+;`);
  if (!found.test(code)) throw new Error('No constant ' + name);
  return code.replace(found, `$1${value};`);
};

export const evenSteps = (share: number) => (code: string) => {
  let out = code;
  for (const [name, value] of [['RAY_PLAIN_STEPS', '1e9'], ['RAY_MOST_STEPS', '1000000000u'], ['GAL_THIN', '0.0'], ['GAL_READ_SHARE', `${0.004 * share}`], ['GAL_MOST_READS', '4096.0'],
    ['GAL_LONG_UP', `${0.35 * share}`], ['GAL_STAR_STEPS', `${2 * share}`]] as const) out = constant(out, name, value);
  return out.replace('gal_share: f32 = 1.0', `gal_share: f32 = ${share}`).replaceAll('step / max(ray.pixel * ray.at, 1e-9)', '1e9').replace('max(min(along, across), pixel)', 'min(along, across)');
};

export interface Picture { readonly light: (x: number, y: number) => Vector3; readonly rows: Float32Array; readonly mean: Vector3; readonly long: number; readonly short: number; readonly noise: number; readonly screens: number; readonly cells: number; readonly empty: number }

export function draw(open: Open, shot: Shot, width: number, height: number, edit?: (code: string) => string, seed = 0): Picture {
  const camera = { ...defaultCamera(width, height), mode: 'fly' as const, flyPos: shot.eye, flyQuat: [0, 0, 0, 1] as [number, number, number, number], fovYDeg: shot.fov };
  const focal = height / 2 / Math.tan(shot.fov * Math.PI / 360);
  open.tree.select(camera, 2 / focal);
  const { rows, at } = store(open), ahead = unit(sub(shot.at, shot.eye)), right = unit(cross(ahead, shot.up ?? [0, 0, 1])), down = cross(ahead, right);
  const ask = new Float32Array([...right, focal, ...down, seed, ...ahead, open.matter.halfZ, ...shot.eye, open.matter.radius, 0, 0, 0, 0]);
  new Uint32Array(ask.buffer).set(at, 16);
  const code = `${marchCode(edit)}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let xy = vec2f(id.xy) + 0.5 - 0.5 * vec2f(${width}.0, ${height}.0);
  let d = normalize(ask[0].xyz * xy.x + ask[1].xyz * xy.y + ask[2].xyz * ask[0].w);
  let half = vec3f(ask[3].w, ask[3].w, ask[2].w);
  let a = (-half - ask[3].xyz) / d;
  let b = (half - ask[3].xyz) / d;
  let near = min(a, b);
  let far = max(a, b);
  let start = max(0.0, max(near.x, max(near.y, near.z)));
  let stop = min(far.x, min(far.y, far.z));
  if (stop <= start) { return; }
  let at = bitcast<vec4u>(ask[4]);
  gal_noise_reads = 0u;
  neb_none();
  galOpen(0u, at.x, at.y, at.z, ask[3].xyz, d, start, stop, ${(shot.cone ?? 1 / focal).toExponential()}, fract(ask[1].w + f32(lattice_weather(id.x, id.y, 0u, 7u) & 0xffffu) / 65536.0));
  gal_rays[0].nebulae = ${open.clouded ? 'at.w + DARK_CLOUDS_ROWS' : 'at.w'};
  gal_rays[0].darkClouds = ${open.clouded ? 'at.w' : '0u'};
  let part = galGo(0u, 1e30, true);
  let ray = gal_rays[0];
  let i = 4u * (id.y * ${width}u + id.x);
  told[i] = vec4f(part.light + ray.own, 1.0);
  told[i + 1u] = vec4f(part.transmission, ray.depth);
  told[i + 2u] = vec4f(f32(ray.long), f32(ray.short), f32(gal_noise_reads), f32(ray.screens));
  told[i + 3u] = vec4f(f32(ray.cells), f32(ray.empty), f32(ray.level), 0.0);
}`;
  const out = drawNative(code, [rows, ask, new Float32Array(16 * width * height)], [width, height], 2), pixels = width * height;
  const mean = (at: number) => { let sum = 0; for (let i = 0; i < pixels; i++) sum += out[16 * i + at]!; return sum / pixels; };
  return { rows: out, light: (x, y) => { const i = 16 * (y * width + x); return [out[i]!, out[i + 1]!, out[i + 2]!]; }, mean: [mean(0), mean(1), mean(2)],
    long: mean(8), short: mean(9), noise: mean(10), screens: mean(11), cells: mean(12), empty: mean(13) };
}

export function askPoints(open: Open, body: string, points: Float32Array, rowsEach = 1): Float32Array {
  const { rows, at } = store(open), code = `${marchCode()}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let base = ${at[0]}u;
  let q = ask[id.x];
${body}
}`;
  return runNative(code, [rows, points, new Float32Array(points.length * rowsEach)], points.length / 4);
}

const FILL_CELLS = LIGHT_TABLE_ROWS / 4;

export function litGalaxy(open: Open, threads = 6): Open {
  const roomy = new Float32Array(open.colour.length + 4 * LIGHT_TABLE_ROWS);
  roomy.set(open.colour);
  const { rows, at } = store({ ...open, colour: roomy }), { modules } = galaxyPart.fill!;
  const code = modules.map(plain).join('\n').replace(/@compute[\s\S]*?\n\}\n/g, '').replace('var<uniform> gal_fill: GalFill;', 'var<storage, read> gal_fill: GalFill;');
  let work: Float32Array = new Float32Array(LIGHT_FILL.workBytes / 4);
  const ask = (order: number) => new Uint32Array([at[0], at[1], 0, order]);
  const run = (body: string, count: number, order: number) => { work = drawNative(code + `
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { ${body} }`, [ask(order), rows, work], [256, count / 256], threads); };
  run('galFillGrid(id.xy);', 32768, 0);
  for (const order of [0, 1, 2]) run('galFillGather(256u * id.y + id.x);', FILL_CELLS, order);
  const swapped = code.replace('@binding(1) var<storage, read_write> volume_store', '@binding(2) var<storage, read_write> volume_store').replace('@binding(2) var<storage, read_write> gal_work', '@binding(1) var<storage, read_write> gal_work');
  const lit = drawNative(swapped + `
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { galFillBands(256u * id.y + id.x); }`, [ask(0), work, rows], [256, FILL_CELLS / 256], threads);
  const colour = lit.slice(4 * at[1], 4 * at[1] + roomy.length);
  colour[GalaxyColour.float('lit')] = 1;
  return { ...open, colour };
}

export function escapeOf(open: Open): Vector3 {
  const { rows, at } = store(open), { modules } = galaxyPart.measure!;
  const code = modules.map(plain).join('\n').replace(/@compute[\s\S]*?\n\}\n/g, '').replace(/^var<workgroup>.*$/m, '').replace('var<uniform> gal_escape: vec4u;', 'var<storage, read> gal_escape: vec4u;') + `
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x == GAL_ESCAPE_HANDS) { galEscapeSum(); return; }
  var all = GalEscaped(vec3f(0.0), vec3f(0.0));
  for (var k = 0u; k < 64u; k++) {
    // source: escape.wgsl galaxyEscape, where each ray is an invocation of its own and has all steps of a ray to itself
    ray_worked = 0u;
    ray_cut = false;
    ray_meant = false;
    let one = galEscapeRay(64u * id.x + k);
    all.seen += one.seen;
    all.given += one.given;
  }
  galEscapeKeep(id.x, all);
}`;
  const out = runNative(code, [new Uint32Array(at), rows], 65), first = 4 * at[1] + GalaxyColour.float('measured');
  return [out[first]!, out[first + 1]!, out[first + 2]!];
}
