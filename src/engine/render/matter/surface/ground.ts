import { broken } from '../../../../core/result';
import type { Bands } from '../../../../core/physics/light/bands';
import { matterAt, matterCode } from '../compose';
import { FAMILIES } from '../../../simulate/matter/families/index';
import { KINDS } from '../../../simulate/matter/kinds';
import { made } from '../../../simulate/matter/mixture';
import { materialRandom, materialHash } from '../../../simulate/matter/laws';
import { matterSkin } from '../light/index';
import { SUBSTANCES } from '../../../../makers/shared/stuffs/substances';
import { MatterTable } from '../table';
import { NONE, NO_ANSWERS, materialRow, type MaterialRow } from '../../../../core/physics/matter/types';

export interface GroundPlace { seed: number; gravity: number; ageGyr: number; air: boolean; rainMm: number }
export const GROUND_WORDS = 1024;
const USED = new Set(['grains', 'crystal', 'layered', 'courses']), CELL = 512;
const HEAD_NUMBERS = 12 + 10 * 8;
export const NEAR_BYTES = 4 * (HEAD_NUMBERS + 4 * GROUND_WORDS);
export const GROUND_CELL_M = CELL;
export const WIDEST_M = 24;

export const groundMatterCode = (own: string): string => `const GROUND_WORDS = ${GROUND_WORDS}u;\n${matterCode(FAMILIES, USED).replaceAll('matter_table[', 'near_ground.words[').replace(
  /\bplanck\b/g,
  'matter_planck'
)}\n${own}`;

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
  const build: Record<string, () => MaterialRow> = {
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
      { of: [['leaf tissue', .4], ['dead leaf', .3], ['moss', .3], ['humus', 0]], rough: .6, relief: .05, piece: [.055, .007, .01, 0], own: [.42, .55, .92, .35, 0, 0, .35] }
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
  return [...soils, 'pebbles', 'slabs'].map((name, i) => build[name] ? varied(lives(build[name]!()), materialHash(w.seed | 0, i, 0, 911)) : null);
}

export function groundWords(soils: readonly string[], w: GroundPlace, bands: Bands): Uint32Array<ArrayBuffer> {
  if (soils.length > 8) broken('The pages of the ground name eight soils at most', RangeError);
  const rows = groundRows(soils, w),
    all = [...rows.slice(0, soils.length), ...Array<null>(8 - soils.length).fill(null), rows[soils.length]!, rows[soils.length + 1]!],
    out = new Uint32Array(HEAD_NUMBERS + 4 * GROUND_WORDS),
    f = new Float32Array(out.buffer);
  const last = Math.max(...all.flatMap(r => r ? [...r.sub, r.film].filter(s => s !== NONE) : [])), table = new MatterTable(SUBSTANCES.slice(0, last + 1));
  all.forEach((r, i) => { const at = table.add(r ?? materialRow({ seed: 0x7fffff00 + i })); if (at !== i) broken(`Two soils have one material: ${i} and ${at}`); });
  all.forEach((r, i) => {
    if (!r) return;
    const mean = matterAt(r, [0, 0, 0], [0, 0, 1], 30, { edge: 0, own: 0.5, up: 1, age: ageOf(w) });
    if (i === 8) { const all = 1 - mean.share[3]; mean.share = [mean.share[0] / all, mean.share[1] / all, mean.share[2] / all, 0]; }
    const whole = matterSkin(mean, bands).sent;
    f.set([...whole, mean.open], 12 + 4 * i);
    f.set([mean.rough ** 2, ...nearMean(r, i === 8, w, bands, whole, mean.open)], 12 + 40 + 4 * i);
  });
  const words = table.words(bands);
  if (words.length > 4 * GROUND_WORDS) broken(`Matter's table has ${words.length / 4} rows of four, and the ground has room for ${GROUND_WORDS}`, RangeError);
  out.set(words, HEAD_NUMBERS);
  return out;
}
function nearMean(r: MaterialRow, pieces: boolean, w: GroundPlace, bands: Bands, whole: readonly number[], open: number): [number, number, number] {
  const sum = [0, 0, 0]; let all = 0;
  for (let k = 0; k < 800; k++) {
    const m = matterAt(r, [(k * 0.7548777 % 1) * 20, (k * 0.5698403 % 1) * 20, 0], [0, 0, 1], 0.001, { edge: 0, own: 0.5, up: 1, age: ageOf(w) }),
      part = pieces ? 1 - m.share[3] : 1;
    if (part < 1e-3) continue;
    if (pieces) m.share = [m.share[0] / part, m.share[1] / part, m.share[2] / part, 0];
    matterSkin(m, bands).sent.forEach((s, c) => { sum[c]! += part * s / Math.max(whole[c]!, 1e-3) * (1 + 0.7 * (m.open / open - 1)); }); all += part;
  }
  return all ? sum.map(s => s / all) as [number, number, number] : [1, 1, 1];
}
export const ageOf = (w: GroundPlace): number => Math.min(Math.max(w.ageGyr / 4, 0), 1);

export function groundEye(n: readonly number[], radiusM: number, ball: number, w: GroundPlace): Uint32Array<ArrayBuffer> {
  const out = new Uint32Array(12), f = new Float32Array(out.buffer), at = n.map(x => x * radiusM), cell = at.map(x => Math.floor(x / CELL));
  new Int32Array(out.buffer).set(cell); out[3] = ball < 0 ? NONE : ball;
  f.set(at.map((x, i) => x - cell[i]! * CELL), 4); f[7] = WIDEST_M; f[8] = ageOf(w); out[9] = w.seed & 0xffffff;
  return out;
}
