/**
 * The materials of a world's ground: for each soil its pages can name (kinds/planet/land/ground/relief.ts) one row, from what that place does to rock and sand. The soils
 * themselves, where each lies and how much, come from the ground's history; here is only how each of them is built.
 */
import type { Bands } from '../../../core/light/bands';
import { matterAt, matterCode } from '../compose';
import { FAMILIES } from '../families/index';
import { KINDS, made } from '../kinds';
import { mr, mh } from '../laws';
import { matterSkin } from '../light/index';
import { SUBSTANCES } from './substances';
import { MatterTable } from '../table';
import { NONE, NO_ANSWERS, materialRow, type MaterialRow } from '../../../core/matter/types';

/** What the ground there has to bear. */
export interface GroundPlace { seed: number; gravity: number; ageGyr: number; /** Air to carry sand and dust? */ air: boolean; /** Rain, mm a day. */ rainMm: number }
/** Vec4s of the shader's own copy of matter's table: a uniform buffer, since the trace has no storage buffer to spare. */
export const GROUND_WORDS = 1024;
const USED = new Set(['grains', 'crystal', 'layered', 'courses']), CELL = 512;
/** Numbers before the table: 12 of the eye, then 8 a row, for eight soils, pebbles and slabs. */
const HEAD_NUMBERS = 12 + 10 * 8;
export const NEAR_BYTES = 4 * (HEAD_NUMBERS + 4 * GROUND_WORDS);
/** Edge of the cubes in which patterns are counted, m: a place in one is exact to 0.03 mm. */
export const GROUND_CELL_M = CELL;
/** Pixels wider than this show no pattern, m. */
export const WIDEST_M = 24;

/** Matter's shader text for the ground: the families it uses, reading its own table. The living world has a `planck` of its own in the same text. */
export const groundMatterCode = (own: string): string => `const GROUND_WORDS = ${GROUND_WORDS}u;\n${matterCode(FAMILIES, USED).replaceAll('matter_table[', 'near_ground.words[').replace(/\bplanck\b/g, 'matter_planck')}\n${own}`;

/** The same row with its sizes and slopes a little otherwise, by the world's seed: no two worlds have one basalt. */
function varied(r: MaterialRow, id: number): MaterialRow {
  const by = (k: number, most = 1.35) => most ** (2 * mr(id, k) - 1);
  return { ...r, seed: mh(id, 7, 0, 910), reliefM: r.reliefM * by(0, 1.2), piece: { ...r.piece, length: r.piece.length * by(1), height: r.piece.height * by(1), depth: r.piece.depth * by(1) }, rough: Math.min(r.rough * by(2, 1.1), 1) };
}

const crumbs = (id: string, with_: string, much: number) => made('grains', { of: [[id, 1 - much], [with_, much], ['', 0], [id, 0]], rough: .9, relief: .035, piece: [.022, .009, .012, 0], own: [.4, .25, .4, .15, 0, 0, .3] });
const bed = (id: string, with_: string, much: number) => made('crystal', { of: [[id, 1 - much], [with_, much]], rough: .7, relief: .022, piece: [.0014, 0, 0, 0], own: [.04, .006, .12, .12, .5] });
const frozen = (id: string, with_: string, much: number) => made('crystal', { of: [[id, 1 - much], [with_, much]], rough: .5, relief: .02, piece: [.002, 0, 0, 0], own: [0, .003, .4, .05, .7] });

/** A row for each name, in their order, then the pebbles and the slabs of level bedrock. Null: a soil nobody has said the build of yet; it is drawn as its mean. */
export function groundRows(soils: readonly string[], w: GroundPlace): (MaterialRow | null)[] {
  const dry = w.rainMm < 0.1, pull = Math.min(Math.max(w.gravity / 9.81, 0.05), 3);
  // Without rain nothing grows. Without air small meteorites wear the ground, and nothing else does.
  const lives = (r: MaterialRow): MaterialRow => dry ? { ...r, film: NONE, filmUm: 0, flags: 0, answers: { ...NO_ANSWERS, radiation: w.air ? 0.1 : 0.5 } } : r;
  const build: Record<string, () => MaterialRow> = {
    basalt: () => KINDS.basalt(), sandstone: () => KINDS.sandstone(), shale: () => KINDS.shale(), snow: () => KINDS.snow(),
    // Fine dust that has caked: crumbs of a few millimetres and shallow swells.
    dust: () => made('grains', { of: [['dust', .97], ['basalt', .03], ['', 0], ['dust', 0]], rough: .9, relief: .02, piece: [.006, .0015, .002, 0], own: [.4, .5, .12, .12, 0, 0, .35] }),
    'stained soil': () => made('grains', { of: [['stained soil', .86], ['basalt', .14], ['', 0], ['stained soil', 0]], rough: .9, relief: .045, piece: [.018, .006, .01, 0], own: [.38, dry ? .25 : .5, .5, .2, 0, 0, .3] }),
    // Ripples where wind can carry sand, longer where things weigh less (PRIOR: by the root of the pull). Without air only grains.
    'dark sand': () => made('grains', { of: [['dark sand', .93], ['basalt', .07], ['', 0], ['dark sand', 0]], rough: .85, relief: .01, piece: [.0012, .0005, 0, 0], own: [.5, .8, .5, .15, w.air ? .12 / Math.sqrt(pull) : 0, w.air ? .0065 / Math.sqrt(pull) : 0, .4] }),
    // Finer than a hand; what lies loose is broken, and rain rounds it. What lies between them must have a name, though the soil stands there: a share without one is booked on the first, and
    // then pebbles cover all of a ground that has a few.
    pebbles: () => made('grains', { of: [['basalt', .6], ['shale', .25], ['sandstone', .15], ['dust', 0]], rough: .6, relief: .006, piece: [.075, .035, .04, 0], own: [.42, dry ? .12 : .6, .5, .3, 0, 0, .04] }),
    // What lies under and between plants: leaves, living and dead, low cover, and humus where nothing hides it.
    leaves: () => made('grains', { of: [['leaf tissue', .4], ['dead leaf', .3], ['moss', .3], ['humus', 0]], rough: .6, relief: .05, piece: [.055, .007, .01, 0], own: [.42, .55, .92, .35, 0, 0, .35] }),
    // Of worlds without air or in the cold: broken rock among its own dust, bare flows, and ices with what blew over them.
    highland: () => crumbs('highland', 'fresh rock', .2), 'lunar plain': () => crumbs('lunar plain', 'highland', .2), 'first dust': () => crumbs('first dust', 'basalt', .04), 'sulphur ash': () => crumbs('sulphur ash', 'lava rock', .06),
    'fresh rock': () => bed('fresh rock', 'highland', .2), 'grey-red rock': () => bed('grey-red rock', 'stained soil', .15), 'first grey-red rock': () => bed('first grey-red rock', 'stained soil', .15), 'lava rock': () => bed('lava rock', 'basalt', .2),
    gravel: () => made('grains', { of: [['gravel', .7], ['basalt', .3], ['', 0], ['stained soil', 0]], rough: .65, relief: .01, piece: [.05, .022, .02, 0], own: [.45, .5, .95, .25, 0, 0, .05] }),
    'old ice': () => frozen('old ice', 'ice stain', .06), 'blue ice': () => frozen('blue ice', 'old ice', .15), 'ice stain': () => frozen('ice stain', 'old ice', .25), 'first ice stain': () => frozen('first ice stain', 'old ice', .25), 'dry ice': () => frozen('dry ice', 'dust', .05),
    slabs: () => made('courses', { form: 3, of: [['sandstone', .8], ['shale', .2], ['', 0], ['dust', 0]], rough: .8, relief: .012, piece: [.95, .7, .05, .05], own: [.12, .05, .06, .03, .25, .04, .015] }),
  };
  return [...soils, 'pebbles', 'slabs'].map((name, i) => build[name] ? varied(lives(build[name]!()), mh(w.seed | 0, i, 0, 911)) : null);
}

/** The whole of the shader's buffer but for its first 12 numbers, which change with the eye. */
export function groundWords(soils: readonly string[], w: GroundPlace, bands: Bands): Uint32Array<ArrayBuffer> {
  if (soils.length > 8) throw new RangeError('The pages of the ground name eight soils at most');
  const rows = groundRows(soils, w), all = [...rows.slice(0, soils.length), ...Array<null>(8 - soils.length).fill(null), rows[soils.length]!, rows[soils.length + 1]!], out = new Uint32Array(HEAD_NUMBERS + 4 * GROUND_WORDS), f = new Float32Array(out.buffer);
  // The list of substances as far as the ground's own go: those of plants and buildings behind them would not fit.
  const last = Math.max(...all.flatMap(r => r ? [...r.sub, r.film].filter(s => s !== NONE) : [])), table = new MatterTable(SUBSTANCES.slice(0, last + 1));
  // A row stands at the number of its soil, so each has a row of its own, alike or not.
  all.forEach((r, i) => { const at = table.add(r ?? materialRow({ seed: 0x7fffff00 + i })); if (at !== i) throw new Error(`Two soils have one material: ${i} and ${at}`); });
  all.forEach((r, i) => {
    if (!r) return;
    // Pebbles: of the pieces alone.
    const mean = matterAt(r, [0, 0, 0], [0, 0, 1], 30, { edge: 0, own: 0.5, up: 1, age: ageOf(w) });
    if (i === 8) { const all = 1 - mean.share[3]; mean.share = [mean.share[0] / all, mean.share[1] / all, mean.share[2] / all, 0]; }
    const whole = matterSkin(mean, bands).sent; f.set([...whole, mean.open], 12 + 4 * i); f.set([mean.rough ** 2, ...nearMean(r, i === 8, w, bands, whole, mean.open)], 12 + 40 + 4 * i);
  });
  const words = table.words(bands);
  if (words.length > 4 * GROUND_WORDS) throw new RangeError(`Matter's table has ${words.length / 4} rows of four, and the ground has room for ${GROUND_WORDS}`);
  out.set(words, HEAD_NUMBERS);
  return out;
}
/** Colour of a soil near by over that of the whole, in the bands, as the shader has it (`tint` in ground_soil): a mean over places on 20 m, each piece seen. `pieces`: of these alone, not of what is between them. */
function nearMean(r: MaterialRow, pieces: boolean, w: GroundPlace, bands: Bands, whole: readonly number[], open: number): [number, number, number] {
  const sum = [0, 0, 0]; let all = 0;
  for (let k = 0; k < 800; k++) {
    const m = matterAt(r, [(k * 0.7548777 % 1) * 20, (k * 0.5698403 % 1) * 20, 0], [0, 0, 1], 0.001, { edge: 0, own: 0.5, up: 1, age: ageOf(w) }), part = pieces ? 1 - m.share[3] : 1; if (part < 1e-3) continue;
    if (pieces) m.share = [m.share[0] / part, m.share[1] / part, m.share[2] / part, 0];
    matterSkin(m, bands).sent.forEach((s, c) => { sum[c]! += part * s / Math.max(whole[c]!, 1e-3) * (1 + 0.7 * (m.open / open - 1)); }); all += part;
  }
  return all ? sum.map(s => s / all) as [number, number, number] : [1, 1, 1];
}
/** Share of its life that has gone: old ground is worn out after some 4 Gyr. */
export const ageOf = (w: GroundPlace): number => Math.min(Math.max(w.ageGyr / 4, 0), 1);

/** The first 12 numbers. `n`: from the middle of the world to the eye, a unit vector on the ground's axes, in doubles; `ball`: its row, or -1. */
export function groundEye(n: readonly number[], radiusM: number, ball: number, w: GroundPlace): Uint32Array<ArrayBuffer> {
  const out = new Uint32Array(12), f = new Float32Array(out.buffer), at = n.map(x => x * radiusM), cell = at.map(x => Math.floor(x / CELL));
  new Int32Array(out.buffer).set(cell); out[3] = ball < 0 ? NONE : ball;
  f.set(at.map((x, i) => x - cell[i]! * CELL), 4); f[7] = WIDEST_M; f[8] = ageOf(w); out[9] = w.seed & 0xffffff;
  return out;
}
