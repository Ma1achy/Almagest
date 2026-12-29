import type { SurfaceRecipe } from '../../../simulate/matter/patterns';
import { sourcesOf, structures } from '../../../simulate/matter/sections';
import { byName } from '../../../../core/random/chain';
import neighbours from './neighbours.wgsl?raw';
import { broken } from '../../../../core/result';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { matterCode } from '../compose';
import { FAMILIES, family } from '../../../simulate/matter/families/index';
import { KINDS, isRecipe, RECIPES } from '../../../simulate/matter/kinds';
import { isDesign, patterned } from '../../../simulate/matter/patterns';
import { made } from '../../../simulate/matter/mixture';
import { materialRandom, materialHash } from '../../../simulate/matter/laws';
import { SUBSTANCES } from '../../../../core/physics/matter/substances/index';
import { MatterTable } from '../table';
import { NONE, NO_ANSWERS, materialRow, type MaterialRow } from '../../../../core/physics/matter/types';

export interface GroundPlace { seed: number; gravity: number; ageGyr: number; air: boolean; rainMm: number }
export const GROUND_WORDS = 1024;
const USED = new Set(['grains', 'crystal', 'layered', 'courses']), CELL = 512;
const HEAD_NUMBERS = 12 + 10 * 8;
export const NEAR_BYTES = 4 * (HEAD_NUMBERS + 4 * GROUND_WORDS);
export const GROUND_CELL_M = CELL;
export const WIDEST_M = 24;

const groundKernel = (own: string): string => `const GROUND_WORDS = ${GROUND_WORDS}u;\nconst GROUND_CELL = ${GROUND_CELL_M}.0;\n${matterCode(FAMILIES, USED).replaceAll('matter_table[', 'near_ground.words[').replace(
  /\bplanck\b/g,
  'matter_planck'
)}\n${own}`;

export const groundMatterCode = (own: string) => groundKernel(own + '\n' + neighbours);

// source: Roberts R2 sequence, 2^32 times the inverse plastic constant and its square, rounded to integers.
export const groundPhaseWgsl = `
fn groundPhase(k: u32) -> vec2u { return k * vec2u(3242174889u, 2447445414u); }
`;

export const groundStatsCode = (): string => groundKernel(`
${groundPhaseWgsl}
struct NearGround {
  head: array<vec4f, 3>,
  mean: array<vec4f, 10>,
  spread: array<vec4f, 10>,
  words: array<vec4u, GROUND_WORDS>,
}
@group(0) @binding(0) var<storage, read_write> near_ground: NearGround;

@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= 10u || near_ground.mean[i].w <= 0.0) { return; }
  let cause = Cause(0.0, 0.5, 1.0, near_ground.head[2].x);
  var mean = mat_at(i, vec3f(0.0), vec3f(0.0, 0.0, 1.0), 30.0, cause);
  if (i == 8u) {
    let keep = 1.0 - mean.share.w;
    mean.share = vec4f(mean.share.xyz / keep, 0.0);
  }
  let whole = matter_skin(mean).sent;
  var sum = vec3f(0.0);
  var all = 0.0;
  for (var k = 0u; k < 800u; k++) {
    let phase = groundPhase(k);
    let p = vec3f(vec2f(phase) * (GROUND_CELL / 4294967296.0) - 0.5 * GROUND_CELL, 0.0);
    var m = mat_at(i, p, vec3f(0.0, 0.0, 1.0), 0.001, cause);
    let part = select(1.0, 1.0 - m.share.w, i == 8u);
    if (part < 1e-3) { continue; }
    if (i == 8u) { m.share = vec4f(m.share.xyz / part, 0.0); }
    let sent = matter_skin(m).sent;
    sum += part * sent / max(whole, vec3f(1e-3)) * (1.0 + 0.7 * (m.open / mean.open - 1.0));
    all += part;
  }
  near_ground.mean[i] = vec4f(whole, mean.open);
  near_ground.spread[i] = vec4f(mean.rough * mean.rough, select(vec3f(1.0), sum / all, all > 0.0));
}
`);

function varied(r: MaterialRow, id: number): MaterialRow {
  const by = (k: number, most = 1.35) => most ** (2 * materialRandom(id, k) - 1);
  return {
    ...r,
    seed: materialHash(id, 7, 0, 910),
    reliefM: r.reliefM * by(0, 1.2),
    piece: { ...r.piece, length: r.piece.length * by(1), height: r.piece.height * by(1), depth: r.piece.depth * by(1) },
    rough: Math.min(r.rough * by(2, 1.1), 1) };
}

const crumbs = (id: string, with_: string, much: number) => made(
  'grains',
  { of: [[id, 1 - much], [with_, much], ['', 0], [id, 0]], rough: .9, relief: .035, piece: [.022, .009, .012, 0], own: [.4, .25, .4, .15, 0, 0, .3] }
);
const bed = (id: string, with_: string, much: number) => made('crystal', { of: [[id, 1 - much], [with_, much]], rough: .7, relief: .022, piece: [.0014, 0, 0, 0], own: [.04, .006, .12, .12, .5] });
const frozen = (id: string, with_: string, much: number) => made('crystal', { of: [[id, 1 - much], [with_, much]], rough: .5, relief: .02, piece: [.002, 0, 0, 0], own: [0, .003, .4, .05, .7] });

export function groundRows(soils: readonly string[], w: GroundPlace): (MaterialRow | null)[] {
  const dry = w.rainMm < 0.1, pull = Math.min(Math.max(w.gravity / 9.81, 0.05), 3);
  const lives = (r: MaterialRow): MaterialRow => dry ? { ...r, film: NONE, filmUm: 0, flags: 0, answers: { ...NO_ANSWERS, radiation: w.air ? 0.1 : 0.5 } } : r;
  const leaf = KINDS.leaf();
  const build: Record<string, () => MaterialRow> = {
    granite: () => KINDS.granite(), limestone: () => KINDS.limestone(), soil: () => KINDS.soil(),
    basalt: () => KINDS.basalt(), sandstone: () => KINDS.sandstone(), shale: () => KINDS.shale(), snow: () => KINDS.snow(),
    dust: () => made('grains', { of: [['dust', .97], ['basalt', .03], ['', 0], ['dust', 0]], rough: .9, relief: .02, piece: [.006, .0015, .002, 0], own: [.4, .5, .12, .12, 0, 0, .35] }),
    'stained soil': () => made(
      'grains',
      { of: [['stained soil', .86], ['basalt', .14], ['', 0], ['stained soil', 0]], rough: .9, relief: .045, piece: [.018, .006, .01, 0], own: [.38, dry ? .25 : .5, .5, .2, 0, 0, .3] }
    ),
    // source: ESTIMATE, sand ripple length scales with sqrt(g)
    'dark sand': () => made(
      'grains',
      {
        of: [['dark sand', .93], ['basalt', .07], ['', 0], ['dark sand', 0]],
        rough: .85,
        relief: .01,
        piece: [.0012, .0005, 0, 0],
        own: [.5, .8, .5, .15, w.air ? .12 / Math.sqrt(pull) : 0, w.air ? .0065 / Math.sqrt(pull) : 0, .4] }
    ),
    pebbles: () => made(
      'grains',
      { of: [['basalt', .6], ['shale', .25], ['sandstone', .15], ['dust', 0]], rough: .6, relief: .006, piece: [.075, .035, .04, 0], own: [.42, dry ? .12 : .6, .5, .3, 0, 0, .04] }
    ),
    leaves: () => made(
      'grains',
      { of: [['leaf tissue', .4], ['dead leaf', .3], ['moss', .3], ['humus', 0]], rough: .6, relief: .05, piece: [.055, .007, .01, 0], own: [
        .42, leaf.piece.depth / leaf.own[1]!, .92, .35, 0, 0, .35,
        leaf.piece.height / leaf.piece.length, leaf.own[0]! / leaf.piece.length, leaf.own[1]! / leaf.piece.length,
      ] }
    ),
    highland: () => crumbs('highland', 'fresh rock', .2), 'lunar plain': () => crumbs('lunar plain', 'highland', .2),
      'first dust': () => crumbs('first dust', 'basalt', .04), 'sulphur ash': () => crumbs('sulphur ash', 'lava rock', .06),
    'fresh rock': () => bed('fresh rock', 'highland', .2), 'grey-red rock': () => bed('grey-red rock', 'stained soil', .15),
      'first grey-red rock': () => bed('first grey-red rock', 'stained soil', .15), 'lava rock': () => bed('lava rock', 'basalt', .2),
    gravel: () => made('grains', { of: [['gravel', .7], ['basalt', .3], ['', 0], ['stained soil', 0]], rough: .65, relief: .01, piece: [.05, .022, .02, 0], own: [.45, .5, .95, .25, 0, 0, .05] }),
    'old ice': () => frozen('old ice', 'ice stain', .06), 'blue ice': () => frozen('blue ice', 'old ice', .15),
      'ice stain': () => frozen('ice stain', 'old ice', .25), 'first ice stain': () => frozen('first ice stain', 'old ice', .25), 'dry ice': () => frozen('dry ice', 'dust', .05),
    slabs: () => made(
      'courses',
      { form: 3, of: [['sandstone', .8], ['shale', .2], ['', 0], ['dust', 0]], rough: .8, relief: .012, piece: [.95, .7, .05, .05], own: [.12, .05, .06, .03, .25, .04, .015] }
    ),
  };
  return [...soils, 'pebbles', 'slabs'].map(name => {
    const make = Object.hasOwn(build, name) ? build[name] : isRecipe(name) ? RECIPES[name] : undefined;
    if (!make) return null;
    const row = varied(lives(make()), byName(w.seed, 'land', name));
    return patterned(row, isDesign(name) ? name : row.family === family('grains') ? 'regolith' : 'bedrock');
  });
}

export function groundWords(soils: readonly string[], w: GroundPlace, bands: Bands): Uint32Array<ArrayBuffer> {
  if (soils.length > 8) broken('The pages of the ground name eight soils at most', RangeError);
  const rows = groundRows(soils, w),
    all = [...rows.slice(0, soils.length), ...Array<null>(8 - soils.length).fill(null), rows[soils.length]!, rows[soils.length + 1]!],
    out = new Uint32Array(HEAD_NUMBERS + 4 * GROUND_WORDS),
    f = new Float32Array(out.buffer);
  const materials: (SurfaceRecipe | undefined)[] = all.flatMap(row => row ? [row, ...sourcesOf(row)] : []);
  const last = Math.max(...materials.flatMap(row => row
    ? [...row.sub, row.film, structures[row.design ?? '']?.rind ?? NONE].filter(s => s !== NONE) : []));
  const table = new MatterTable(SUBSTANCES.slice(0, last + 1));
  all.forEach((r, i) => { const at = table.add(r ?? materialRow({ seed: 0x7fffff00 + i })); if (at !== i) broken(`Two soils have one material: ${i} and ${at}`); });
  f[8] = ageOf(w);
  all.forEach((r, i) => { if (r) f[12 + 4 * i + 3] = 1; });
  const words = table.words(bands, 'surface');
  if (words.length > 4 * GROUND_WORDS) broken(`Matter's table has ${words.length / 4} rows of four, and the ground has room for ${GROUND_WORDS}`, RangeError);
  out.set(words, HEAD_NUMBERS);
  return out;
}
export const ageOf = (w: GroundPlace): number => Math.min(Math.max(w.ageGyr / 4, 0), 1);

export function groundLocation(at: readonly number[]) {
  const cell = at.map(x => Math.floor(x / CELL));
  return { cell, restM: at.map((x, i) => x - cell[i]! * CELL) };
}

export function groundEye(n: readonly number[], radiusM: number, ball: number, w: GroundPlace): Uint32Array<ArrayBuffer> {
  const out = new Uint32Array(12), f = new Float32Array(out.buffer), { cell, restM } = groundLocation(n.map(x => x * radiusM));
  new Int32Array(out.buffer).set(cell); out[3] = ball < 0 ? NONE : ball;
  f.set(restM, 4); f[7] = WIDEST_M; f[8] = ageOf(w); out[9] = w.seed & 0xffffff;
  return out;
}
