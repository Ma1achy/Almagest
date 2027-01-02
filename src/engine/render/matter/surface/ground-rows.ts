import { GROWS } from '../../../simulate/matter/age';
import { byName } from '../../../../core/random/chain';
import { broken } from '../../../../core/result';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { family } from '../../../simulate/matter/families/index';
import { GRAINS_ON_SURFACE, LOOSE_GRAINS } from '../../../simulate/matter/families/grains';
import { KINDS, isRecipe, RECIPES } from '../../../simulate/matter/kinds';
import { isMixture } from '../../../../core/physics/matter/substances/tables/mixtures';
import { mixtureRecipe } from '../../../simulate/matter/ground-mixtures';
import { isDesign, patterned } from '../../../simulate/matter/patterns';
import { made } from '../../../simulate/matter/mixture';
import { materialRandom, materialHash } from '../../../simulate/matter/laws';
import { MatterTable } from '../table';
import { NONE, NO_ANSWERS, materialRow, type MaterialRow } from '../../../../core/physics/matter/types';
import { GROUND_CELL_M, groundLocation } from './soil';

export { GROUND_CELL_M, groundLocation };
export interface GroundPlace { seed: number; gravity: number; ageGyr: number; air: boolean; rainMm: number }
// source: Johnson et al. 2006 (Spirit, doi 10.1029/2005JE002494), dust, soil and sand of Mars send light back as loose grains do, two lobes of .24 to .35 and .29 to .73 and a surge of 1 and .07 wide, all but the numbers of the Moon's soil (hapke.wgsl).
// Under air that brings no rain and where nothing grows, no water and no leaf binds or covers the grains.
const isDry = ({ air, rainMm }: GroundPlace, soils: readonly string[]) => !air || rainMm === 0 && !soils.includes('leaves');
// source: OURS, what of each ground is loose when nothing but grains makes it. Grains lie loose in a bed of their own; frost and ice that
// lay bare to small impacts for ages are fine grains too (Buratti and Veverka 1984, the soils of Saturn's moons); blue ice is a clean new break.
const FROST = new Set(['old ice', 'ice stain', 'first ice stain', 'dry ice', 'snow', 'old snow', 'sulphur']);
const looseOf = (name: string, r: MaterialRow, dry: boolean) => Number(dry && (FROST.has(name) || r.family === family('grains') && r.form !== GRAINS_ON_SURFACE));
export const GROUND_WORDS = 1024;
const HEAD_NUMBERS = 12 + 10 * 8;
export const NEAR_BYTES = 4 * (HEAD_NUMBERS + 4 * GROUND_WORDS);
export const WIDEST_M = 24;

function varied(r: MaterialRow, id: number): MaterialRow {
  const by = (k: number, most = 1.35) => most ** (2 * materialRandom(id, k) - 1);
  return {
    ...r,
    seed: materialHash(id, 7, 0, 910),
    reliefM: r.reliefM * by(0, 1.2),
    piece: { ...r.piece, length: r.piece.length * by(1), height: r.piece.height * by(1), depth: r.piece.depth * by(1) },
    rough: Math.min(r.rough * by(2, 1.1), 1) };
}

// source: OURS, a map already says how its soils lie together; what lies between the grains of one may not change what it sends by more than a twentieth
const CRUMBS = .02;
const crumbs = (id: string, with_: string, much: number) => made(
  'grains',
  { of: [[id, 1 - much], [with_, much], ['', 0], [id, 0]], rough: .9, relief: .035, piece: [.022, .009, .012, 0], own: [.4, .25, .4, .15, 0, 0, .3] }
);
const bed = (id: string, with_: string, much: number) => made('crystal', { of: [[id, 1 - much], [with_, much]], rough: .7, relief: .022, piece: [.0014, 0, 0, 0], own: [.04, .006, .12, .12, .5] });
const frozen = (id: string, with_: string, much: number) => made('crystal', { of: [[id, 1 - much], [with_, much]], rough: .5, relief: .02, piece: [.002, 0, 0, 0], own: [0, .003, .4, .05, .7] });

function waterIce(id: string, inclusion: string, fraction: number): MaterialRow {
  const ice = KINDS.ice();
  const mix = frozen(id, inclusion, fraction);
  return { ...ice, sub: [mix.sub[0], mix.sub[1], ice.sub[2], NONE], share: mix.share, own: [fraction, ...ice.own.slice(1)] };
}

export function groundRows(soils: readonly string[], w: GroundPlace): (MaterialRow | null)[] {
  const dry = w.rainMm < 0.1, pull = Math.min(Math.max(w.gravity / 9.81, 0.05), 3);
  const lives = (r: MaterialRow): MaterialRow => dry ? { ...r, film: NONE, filmUm: 0, flags: r.flags & ~GROWS, answers: { ...NO_ANSWERS, radiation: w.air ? 0.1 : 0.5 } } : r;
  const leaf = KINDS.leaf();
  const dusty = (id: string, crumb: string) => made('grains', { of: [[id, .97], [crumb, .03], ['', 0], [id, 0]], rough: .9, relief: .02, piece: [.006, .0015, .002, 0], own: [.4, .5, .12, .12, 0, 0, .35] });
  const stained = (id: string, crumb: string) => made('grains', { of: [[id, .86], [crumb, .14], ['', 0], [id, 0]], rough: .9, relief: .045, piece: [.018, .006, .01, 0], own: [.38, dry ? .25 : .5, .5, .2, 0, 0, .3] });
  // source: ESTIMATE, sand ripple length scales with sqrt(g)
  const rippled = (id: string, crumb: string) => made('grains', {
    of: [[id, .93], [crumb, .07], ['', 0], [id, 0]], rough: .85, relief: .01, piece: [.0012, .0005, 0, 0],
    own: [.5, .8, .5, .15, w.air ? .12 / Math.sqrt(pull) : 0, w.air ? .0065 / Math.sqrt(pull) : 0, .4] });
  const build: Record<string, () => MaterialRow> = {
    graphite: () => bed('graphite', 'graphite', 0), kamacite: () => bed('kamacite', 'kamacite', 0),
    sulphur: () => frozen('sulphur', 'sulphur', 0), galena: () => frozen('galena', 'galena', 0),
    salt: () => bed('salt', 'salt', 0), gypsum: () => bed('gypsum', 'gypsum', 0),
    obsidian: () => bed('obsidian', 'obsidian', 0),
    granite: () => KINDS.granite(), limestone: () => KINDS.limestone(), soil: () => KINDS.soil(),
    basalt: () => KINDS.basalt(), sandstone: () => KINDS.sandstone(), shale: () => KINDS.shale(), snow: () => KINDS.snow(),
    dust: () => dusty('dust', 'basalt'), 'rust dust': () => dusty('rust dust', 'rusty rock'),
    'stained soil': () => stained('stained soil', 'basalt'), 'rusty soil': () => stained('rusty soil', 'rusty rock'),
    'dark sand': () => rippled('dark sand', 'basalt'), 'rusty sand': () => rippled('rusty sand', 'rusty rock'),
    'rusty rock': () => bed('rusty rock', 'rusty soil', CRUMBS), 'dusty rock': () => bed('dusty rock', 'rust dust', CRUMBS), 'rusty beds': () => bed('rusty beds', 'rusty soil', CRUMBS),
    pebbles: () => made(
      'grains',
      { form: GRAINS_ON_SURFACE, of: [['basalt', .6], ['shale', .25], ['sandstone', .15], ['dust', 0]], rough: .6, relief: .006, piece: [.075, .035, .04, 0], own: [.42, dry ? .12 : .6, .5, .3, 0, 0, .04] }
    ),
    // source: land-light.ts, a closed cover of living leaves seen from above, for ground told in texels wider than a crown
    crowns: () => made('grains', { of: [['leaves', 1], ['leaves', 0], ['', 0], ['leaves', 0]], rough: .95, relief: .05, piece: [.062, .009, .012, 0], own: [.45, .5, .9, .42, 0, 0, .35] }),
    // source: ESTIMATE, floor of a temperate wood in autumn: dry leaves, fallen twigs, sparse moss over humus
    leaves: () => made(
      'grains',
      { of: [['dead leaf', .78], ['early wood', .14], ['moss', .08], ['humus', 0]], rough: .68, relief: .05, piece: [.062, .009, .012, 0], own: [
        .45, leaf.piece.depth / leaf.own[1]!, .90, .42, 0, 0, .35,
        leaf.piece.height / leaf.piece.length, leaf.own[0]! / leaf.piece.length, leaf.own[1]! / leaf.piece.length,
      ] }
    ),
    highland: () => crumbs('highland', 'fresh rock', CRUMBS), 'lunar plain': () => crumbs('lunar plain', 'highland', CRUMBS),
      'titanium plain': () => crumbs('titanium plain', 'lunar plain', CRUMBS), 'young highland': () => crumbs('young highland', 'fresh rock', CRUMBS), 'young plain': () => crumbs('young plain', 'basalt', CRUMBS),
      'first dust': () => crumbs('first dust', 'basalt', CRUMBS), 'sulphur ash': () => crumbs('sulphur ash', 'lava rock', CRUMBS),
    'fresh rock': () => bed('fresh rock', 'highland', CRUMBS), 'grey-red rock': () => bed('grey-red rock', 'stained soil', CRUMBS),
      'first grey-red rock': () => bed('first grey-red rock', 'stained soil', CRUMBS), 'lava rock': () => bed('lava rock', 'basalt', CRUMBS),
    gravel: () => made('grains', { of: [['gravel', .7], ['basalt', .3], ['', 0], ['stained soil', 0]], rough: .65, relief: .01, piece: [.05, .022, .02, 0], own: [.45, .5, .95, .25, 0, 0, .05] }),
    'old ice': () => waterIce('old ice', 'ice stain', .06), 'blue ice': () => waterIce('blue ice', 'old ice', .15),
      'ice stain': () => frozen('ice stain', 'old ice', CRUMBS), 'first ice stain': () => frozen('first ice stain', 'old ice', CRUMBS), 'dry ice': () => frozen('dry ice', 'dust', .05),
    slabs: () => made(
      'courses',
      { form: 3, of: [['sandstone', .8], ['shale', .2], ['', 0], ['dust', 0]], rough: .8, relief: .012, piece: [.95, .7, .05, .05], own: [.12, .05, .06, .03, .25, .04, .015] }
    ),
  };
  return [...soils, 'pebbles', 'slabs'].map(name => {
    const make = Object.hasOwn(build, name) ? build[name] : isRecipe(name) ? RECIPES[name] : isMixture(name) ? () => mixtureRecipe(name) : undefined;
    if (!make) return null;
    const own = lives(make());
    const row = varied({ ...own, loose: looseOf(name, own, isDry(w, soils)) }, byName(w.seed, 'land', name));
    const ready = patterned(row, row.family === family('ice') ? 'ice' : isDesign(name) ? name : row.family === family('grains') ? 'regolith' : 'bedrock');
    if (ready.family === family('grains') && (!ready.layers?.pieces.spacingM || ready.form === LOOSE_GRAINS)) return broken(`The bed '${name}' needs layers and a ground between its pieces`);
    return ready;
  });
}

export function groundWords(soils: readonly string[], w: GroundPlace, bands: Bands): Uint32Array<ArrayBuffer> {
  if (soils.length > 8) broken('The pages of the ground name eight soils at most', RangeError);
  const rows = groundRows(soils, w),
    all = [...rows.slice(0, soils.length), ...Array<null>(8 - soils.length).fill(null), rows[soils.length]!, rows[soils.length + 1]!],
    out = new Uint32Array(HEAD_NUMBERS + 4 * GROUND_WORDS),
    f = new Float32Array(out.buffer);
  const table = new MatterTable();
  all.forEach((r, i) => { const at = table.add(r ?? materialRow({ seed: 0x7fffff00 + i })); if (at !== i) broken(`Two soils have one material: ${i} and ${at}`); });
  f[8] = ageOf(w);
  all.forEach((r, i) => { if (r) f[12 + 4 * i + 3] = 1; });
  const words = table.words(bands, 'surface', true);
  if (words.length > 4 * GROUND_WORDS) broken(`Matter's table has ${words.length / 4} rows of four, and the ground has room for ${GROUND_WORDS}`, RangeError);
  out.set(words, HEAD_NUMBERS);
  return out;
}
export const ageOf = (w: GroundPlace): number => Math.min(Math.max(w.ageGyr / 4, 0), 1);

export function groundEye(n: readonly number[], radiusM: number, ball: number, w: GroundPlace): Uint32Array<ArrayBuffer> {
  const out = new Uint32Array(12), f = new Float32Array(out.buffer), { cell, restM } = groundLocation(n.map(x => x * radiusM));
  new Int32Array(out.buffer).set(cell); out[3] = ball < 0 ? NONE : ball;
  f.set(restM, 4); f[7] = WIDEST_M; f[8] = ageOf(w); out[9] = w.seed & 0xffffff;
  return out;
}
