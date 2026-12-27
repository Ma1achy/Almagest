import { meshLevels } from '../../engine/surface/level/mesh';
import { compareShoots } from '../../engine/surface/bunches';
/**
 * Small plants of the ground: grasses, reeds, flowers, mosses, fungi, by their makers in src/makers/flora/herbs. One thing is a patch of one sort. They stand where the place gives
 * what they want: warmth, light under the trees, and wetness from the rain and the nearness of water. The law of sowing is living-ground/place.ts `floor`.
 */
import { unrested, worldKind, type Cell, type Item, type PieceGroup, type PlaceContext, type Quat } from '../../engine/kind';
import { tuftsIn } from '../../makers/ground/core';
import { grows } from '../planet/land/ground/relief';
import { ISLE_CELL, islesOver } from '../../engine/things/isles-over';
import { hanging } from '../floating-isle/strands';
import { isLiving, isStony } from '../../makers/ground/makers';
import { HILL, HILL_HIGH } from '../../makers/flora/herbs/hill';
import { grownAt } from '../../makers/flora/sites/all';
import { hasBank } from '../../makers/flora/sites/bank';
import { BANDS, type Sprout } from '../../makers/flora/sites/wood/floor';
import { herbTally } from './tally';
import { NONE, materialRow, type MaterialRow, type V3 } from '../../core/matter/types';
import { LEAF_M, substance } from '../../engine/matter/surface/substances';
import { grownCell, madeCell, madeShare } from '../../engine/things/made-land';
import { cellMiddle, inCell } from '../../engine/place';
import { inFrame, standing, turnTo } from '../../engine/level/stand';
import { FAR, FORMS } from '../../makers/flora/herbs/slots';
import { APART, RIVER, SALT, WANTS } from '../../makers/flora/herbs/wants';
import { noise, smooth } from '../../makers/flora/kit';
import { wetness } from '../../makers/flora/wet';
import { library } from './library';
import { skeletonOf, type HerbForm } from './skeleton';
import { PLANT, type PlantId } from './plants';

export interface Bed { largest?: number; plant: PlantId; /** Its leaves have turned. */ autumn?: boolean; reachM: number; /** Seen from `fromM` (0: from the eye on) to `seenM`. */ seenM: number; fromM: number }
/** `at`: its foot, m on the patch's axes. */
export interface Herb { at: V3; turn: Quat; size: number; form: number; own: number; /** Share of the sky that trees leave open over it; all of it when left out. */ open?: number }

const NEAR = { cellM: 6, reachM: 16 }, WIDE = { cellM: 24, reachM: 60 }, BLOCKS = 3, MOST = 14;
/** The outer band has fewer plants, each this much larger: as much ground covered. */
const WIDER = 2.1;
/** The sowing of a place made by hand has bands of its own: the layers from this one on. */
const MADE = 2, LITTER = 500, BORNE = 700, RUN = 48, MADE_CELL = [4, 10, 24] as const;
/** The strands of floating land come after those. */
const HUNG = MADE + BANDS.length;
const bell = (x: number) => Math.exp(-0.5 * x * x);
const row = (id: string, rough: number, thin: boolean): MaterialRow => ({ ...materialRow({ sub: [substance(id), NONE, NONE, NONE], rough }), ...thin && { thickM: LEAF_M } });
const slots = new Map<string, Record<string, MaterialRow>>();
function matterOf(id: PlantId, late = false): Record<string, MaterialRow> {
  const key = `${id},${late}`;
  let m = slots.get(key);
  if (!m) slots.set(key, m = Object.fromEntries(['a', 'b', 'c', 'd'].flatMap((k, i) => { const s = PLANT[id].slots[i] ?? PLANT[id].slots[0]!; const of = late && s.autumn || s.of; return [[k, row(of, s.rough, s.thin)], [`${k}2`, row(late && s.autumnGone || s.gone || of, s.rough, s.thin)]]; })));
  return m;
}
/** The material that stands highest and is not the leaves': what one sees of its flowers from afar; 0: none. */
const flowerOf = (id: PlantId) => PLANT[id].slots.reduce((best, s, i, all) => i && /petal|skin/.test(s.name) && (!best || s.area > all[best]!.area) ? i : best, 0);
const KEYS = new Map<PlantId, { plant: PlantId }>();
const keyOf = (b: Bed) => { let k = KEYS.get(b.plant); if (!k) KEYS.set(b.plant, k = { plant: b.plant }); return k; };

/** One bed from its plants, in blocks of neighbours. */
export function bed(n: number, plant: PlantId, place: Item<Bed>['place'], blocks: readonly (readonly Herb[])[], seenM: number = NEAR.reachM, fromM = 0, autumn = false): Item<Bed, Herb> | null {
  const full = blocks.filter(b => b.length), pieces = full.flat(), reach = PLANT[plant].reach;
  if (!pieces.length) return null;
  const groups = full.map((b): PieceGroup => {
    const at = [0, 1, 2].map(i => { const v = b.map(f => f.at[i]!); return (Math.min(...v) + Math.max(...v)) / 2; }) as unknown as V3;
    return { count: b.length, at, reachM: Math.max(...b.map(f => reach * f.size + Math.hypot(f.at[0] - at[0], f.at[1] - at[1], f.at[2] - at[2]))) };
  });
  return { n, place, data: { plant, largest: Math.max(...pieces.map(p => p.size)), ...autumn && { autumn }, seenM, fromM, reachM: Math.max(...pieces.map(f => reach * f.size + Math.hypot(...f.at))) }, pieces, groups };
}

/** How well a place suits a plant, 0 to 1. */
export const fits = (id: string, C: number, wet: number, light: number): number => { const W = WANTS[id]!; return bell((wet - W.wet[0]) / W.wet[1]) * bell((light - W.light[0]) / W.light[1]) * bell((C - W.T[0]) / W.T[1]); };
const NAMES = Object.keys(WANTS).filter(id => id in PLANT && !APART.has(id)).sort() as PlantId[];

function* sow(ctx: PlaceContext<{ amount: number; river: number }>, cell: Cell): Iterable<Item<Bed, Herb> | undefined> {
  const body = ctx.body;
  if (!body || ctx.settings.amount <= 0) return;
  if (cell.layer! === HUNG) {
    const over = islesOver(ctx, cell);
    if (over) { let n = 0; for (const i of over.isles) for (const h of hanging(i)) { const item = bed(n++, h.plant as PlantId, { frame: cell.frame, offset: over.put(h.mid), turn: over.turn }, [h.all], h.seenM); if (item) yield item; } }
    return;
  }
  if (cell.layer! >= MADE) { yield* sown(ctx, cell, cell.layer! - MADE); return; }
  // A world whose causes are asked has its plants in the layers of the made places.
  if (grows(body.land)) return;
  const made = madeShare(body);
  const R = body.radiusM, wide = cell.layer === 1, side = wide ? WIDE.cellM : NEAR.cellM, middle = cellMiddle(cell, R).dir, here = (dir: V3) => ({ body: body.id, dir, radiusM: R }), high = (dir: V3) => ctx.fields.at('land.height', here(dir));
  const year = ctx.fields.at('climate', here(middle)), kelvin = year.reduce((a, m) => a + m.kelvin, 0) / year.length, rain = year.reduce((a, m) => a + m.rainMm, 0) / year.length, C = kelvin - 273.15;
  if (C < -9) return;
  const light = ctx.fields.at('cover', here(middle)).light;
  // The nearest water, also a little outside: the ground beside it is wet.
  let water: number | null = null, lowest = Infinity;
  for (const [u, v] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1], [0.5, -0.8], [0.5, 1.8], [-0.8, 0.5], [1.8, 0.5]] as const) { const d = inCell(cell, u, v), w = ctx.fields.at('water.level', here(d)); lowest = Math.min(lowest, high(d)); if (w !== null) water = water === null ? w : Math.max(water, w); }
  if (water !== null && lowest > water + 6) water = null;
  const base = R + high(middle), turn = standing(middle), axes = [inFrame(turn, [1, 0, 0]), inFrame(turn, [0, 1, 0]), inFrame(turn, [0, 0, 1])] as const, origin: V3 = [middle[0] * base, middle[1] * base, middle[2] * base];
  const by = (dir: V3, m: number, seed: number) => noise(dir[0] * R / m, dir[1] * R / m, dir[2] * R / m, seed), over = high(middle) - (water ?? -1e9), wets = water === null ? [wetness(kelvin, rain, 1e9)] : [1, wetness(kelvin, rain, Math.max(over, 0)), wetness(kelvin, rain, 0.3), wetness(kelvin, rain, 1.2)];
  // The sorts of this neighbourhood: those that would do best, some 300 m to a change of company.
  const much = (id: string) => 1 + ctx.settings.river * ((RIVER[id] ?? 1) - 1), sea = water !== null && Math.abs(water) < 0.5, sorts = NAMES.map((id, q) => ({ id, q, k: SALT.has(id) && !sea ? 0 : Math.max(...wets.map(w => fits(id, C, w, light))) * (0.35 + 0.65 * smooth(-0.8, 0.8, by(middle, 300, 5000 + q))) * (ctx.settings.river > 0 && id in RIVER ? 1 + ctx.settings.river : 1) })).filter(x => x.k > 0.03).sort((a, b) => b.k - a.k || a.q - b.q).slice(0, MOST);
  for (const { id, q } of sorts) {
    yield undefined;
    const W = WANTS[id]!, few = W.n < 1.2, size = (wide && !few ? WIDER : 1) * (W.s ?? 1), n = W.n * much(id) * ctx.settings.amount / (wide && !few ? WIDER ** 2 : 1), most = n * side * side * 1.6, count = Math.floor(most) + Number(ctx.chance(q, 20) < most % 1), blocks: Herb[][] = Array.from({ length: BLOCKS * BLOCKS }, () => []);
    const g = Math.max(1, Math.ceil(Math.sqrt(count)));
    for (let k = 0; k < count; k++) {
      // One to a square of a lattice, in an order that leaves no row half filled.
      const a = q * 4096 + k, s = count < g * g ? Math.floor((k + ctx.chance(a, 0)) * g * g / count) : k, u = (s % g + ctx.chance(a, 1)) / g, v = (Math.floor(s / g) + ctx.chance(a, 2)) / g;
      if (v >= 1) continue;
      const dir = inCell(cell, u, v);
      if (made(dir) >= 0.5) continue;
      let z = high(dir);
      // Over fresh water `land.height` is the water: the ground lies its depth lower.
      const own = water === null ? null : ctx.fields.at('water.level', here(dir)), deep = own === null ? 0 : ctx.fields.at('water.depth', here(dir)), up = water === null ? 1e9 : own === null ? Math.max(z - water, 0) : -deep;
      const lily = id === 'water-lily';
      if (lily ? up > -0.12 || up < -1.3 : up < -0.7 || (up < -0.02 && W.wet[0] < 0.97)) continue;
      const fit = fits(id, C, wetness(kelvin, rain, up), light), lumps = smooth(-0.25, 0.4, by(dir, W.patch, 6000 + q) + 0.5 * by(dir, W.patch / 3.1, 7000 + q));
      if (ctx.chance(a, 3) >= fit * (0.12 + 0.88 * lumps)) continue;
      if (lily) z = own!; else if (own !== null) z = own - deep;
      const r = R + z - 0.004, d: V3 = [dir[0] * r - origin[0], dir[1] * r - origin[1], dir[2] * r - origin[2]], h = Math.PI * ctx.chance(a, 4);
      blocks[Math.min(BLOCKS - 1, Math.floor(v * BLOCKS)) * BLOCKS + Math.min(BLOCKS - 1, Math.floor(u * BLOCKS))]!.push({ at: axes.map(x => d[0] * x[0] + d[1] * x[1] + d[2] * x[2]) as unknown as V3, turn: [0, 0, Math.sin(h), Math.cos(h)], size: size * (0.7 + 0.6 * ctx.chance(a, 5)) * (0.6 + 0.4 * smooth(0.05, 0.5, fit)), form: Math.min(FORMS - 1, Math.floor(FORMS * ctx.chance(a, 6))), own: ctx.chance(a, 7) });
    }
    const item = bed(q, id, { frame: cell.frame, offset: [...origin], turn }, blocks, wide ? WIDE.reachM : NEAR.reachM, wide ? NEAR.reachM * 0.8 : 0);
    if (item) yield item;
  }
}

/** The tufts of a stony place, by its own maker, each in the shade nearest its colour: which of two, by its own number. */
function* tufts(maker: Parameters<typeof tuftsIn>[0], box: readonly [number, number, number, number], thin: number, amount: number): Iterable<Sprout & { shade: number }> {
  for (const t of tuftsIn(maker, box, thin)) {
    const u = t.own * 997 % 1; if (t.own * 89 % 1 >= amount) continue;
    yield { x: t.x, y: t.y, z: t.z, up: [0, 0, 1], turn: t.turn, size: t.high / HILL_HIGH, form: Math.floor(t.own * 31 % 1 * FORMS), own: Math.min(1, Math.max(0, (t.tone - 0.86) / 0.28)), shade: Math.min(HILL.length - 1, Math.floor(t.green * (HILL.length - 1) + u)) };
  }
}
/** Halved along the longest side until each part is a run of neighbours. */
function runs(all: readonly Herb[]): Herb[][] {
  if (all.length <= RUN) return all.length ? [[...all]] : [];
  const wide = [0, 1, 2].map(i => { const v = all.map(h => h.at[i]!); return v.reduce((a, b) => Math.max(a, b)) - v.reduce((a, b) => Math.min(a, b)); }), i = wide.indexOf(Math.max(...wide)), order = [...all].sort((p, q) => p.at[i]! - q.at[i]!), half = all.length >> 1;
  return [...runs(order.slice(0, half)), ...runs(order.slice(half))];
}
/** The own plants of a place made by hand, where its maker puts them (makers/flora/sites/wood/floor.ts). */
function* sown(ctx: PlaceContext<{ amount: number; river: number }>, cell: Cell, band: number): Iterable<Item<Bed, Herb> | undefined> {
  const body = ctx.body!, made = madeCell(body, cell) ?? grownCell(body, cell, ctx.fields);
  if (!made) return;
  const maker = made.maker, share = madeShare(body), { from, to, thin } = BANDS[band]!;
  if (made.grown) yield* made.grown.ready(made.box, { shade: true, padM: 25, borne: band === 2 });
  const place = made.grown ?? grownAt(maker), open = place?.open && ((x: number, y: number) => place.open!(x, y));
  function* put(q: number, id: PlantId, all: Iterable<Sprout>, late = false): Iterable<Item<Bed, Herb> | undefined> {
    let seen = 0;
    const blocks: Herb[][] = Array.from({ length: BLOCKS * BLOCKS }, () => []);
    for (const s of all) {
      if (!(++seen & 15)) yield undefined;
      let p = made!.there(s.x, s.y, s.z); const at = made!.uv(p);
      if (!at) continue;
      if (!made!.grown && Math.hypot(s.x, s.y) > made!.wholeM) { const l = Math.hypot(...p), dir = p.map(x => x / l) as unknown as V3; if (share(dir) < 0.5) continue; const k = body.radiusM + ctx.fields.at('land.height', { body: body.id, dir, radiusM: body.radiusM }); p = [dir[0] * k, dir[1] * k, dir[2] * k]; }
      blocks[Math.floor(at[1] * BLOCKS) * BLOCKS + Math.floor(at[0] * BLOCKS)]!.push({ at: made!.own(p), turn: turnTo(s.up, s.turn), size: s.size, form: s.form % FORMS, own: s.own, ...open && { open: open(s.x, s.y) } });
    }
    const item = bed(q, id, { frame: cell.frame, offset: [...made!.origin], turn: made!.turn }, blocks, to, from, late);
    if (item) yield item;
  }
  if (!place && isStony(maker)) { const all = [...tufts(maker, made.box, thin, ctx.settings.amount)]; for (const [q, id] of HILL.entries()) yield* put(q, id, all.filter(t => t.shade === q)); return; }
  if (!place) return;
  const late = place.autumn > 0.2;
  for (const [q, id] of place.herbs.entries()) { yield undefined; yield* put(q, id as PlantId, place.plants(q, band, ...made.box, ctx.settings.amount), late); }
  // What sits on trees, logs and in the mud lies in bunches of neighbours, however high up.
  if (band > 0) {
    const by = new Map<string, Herb[]>();
    let seen = 0;
    for (const b of place.borne(...made.box, band === 1)) { if (!(++seen & 15)) yield undefined; const p = made.there(...b.at); if (!made.uv(p)) continue; const l = by.get(b.plant), one: Herb = { at: made.own(p), turn: b.turn, size: b.size, form: b.form, own: (Math.abs(Math.round(1e3 * (b.at[0] + 7 * b.at[1] + 3 * b.at[2]))) % 251) / 250, ...open && { open: open(b.at[0], b.at[1]) } }; if (l) l.push(one); else by.set(b.plant, [one]); }
    let n = BORNE;
    for (const [id, all] of [...by].sort((p, q) => p[0] < q[0] ? -1 : 1)) { const item = bed(n++, id as PlantId, { frame: cell.frame, offset: [...made.origin], turn: made.turn }, runs(all), to, 0, late); if (item) yield item; }
  }
  const fallen: (Sprout & { tree: string })[] = [];
  for (const s of place.litter(...made.box)) { fallen.push(s); if (!(fallen.length & 15)) yield undefined; }
  for (const [q, tree] of place.sheds.entries()) yield* put(LITTER + q, `${place.autumn > 0.3 ? 'fallen' : 'litter'}-${tree}` as PlantId, fallen.filter(s => s.tree === tree), late);
}

const hangs = (id: PlantId) => PLANT[id].low < -1;
const OUTLINES = new Map<string, HerbForm>();
/** The same record for the same form. */
const outlineOf = (plant: PlantId, form: number): HerbForm => { const key = plant + form; let one = OUTLINES.get(key); if (!one) OUTLINES.set(key, one = { plant, form }); return one; };
export const herb = worldKind({
  id: 'herb',
  under: ['body'],
  // Where a place made by hand or floating land has them, and on every living world that nobody drew.
  wanted: s => s.spheres.some(x => grows(x.land) || x.land?.floats || x.land?.place && (isLiving(x.land.place.maker) || hasBank(x.land.place.maker) || x.land.place.maker === 'valley')) ? { amount: 1 } : null,
  settings: {
    amount: { default: 0, range: [0, 2], help: 'Small plants where they can grow, times what the place would bear.' },
    river: { default: 0, range: [0, 1], help: 'Share of the river bank\'s own company: reeds, iris, loosestrife.' },
  },
  place: { layers: [
    ...[NEAR, WIDE].map(l => ({ ...l, applies: (land: Parameters<typeof grows>[0]) => !grows(land) })),
    ...BANDS.map((b, i) => ({ cellM: MADE_CELL[i]!, reachM: b.to, fromM: b.from })),
    { ...ISLE_CELL, reachM: 3500, applies: land => (land?.floats ?? 0) > 0 },
  ], items: (ctx, cell) => unrested(sow(ctx, cell)), steps: sow,
    counts: item => item.pieces!.length,
    tally: function* (ctx, cell) {
      const band = (cell.layer ?? 0) - MADE, body = ctx.body;
      if (!body || band < 0 || band >= BANDS.length) return null;
      const made = madeCell(body, cell) ?? grownCell(body, cell, ctx.fields);
      return made?.grown ? yield* herbTally(made.grown, made.box, band, ctx.settings.amount) : null;
    } },
  reachM: item => item.data.reachM,
  heightM: (b, one) => PLANT[b.plant].high * (one?.size ?? b.largest ?? 1),
  grows: { of: (b, one) => one ? { from: outlineOf(b.plant, one.form % FORMS), size: one.size, turn: one.turn } : null, grow: skeletonOf },
  distributed: true,
  ...meshLevels<Bed, { plant: PlantId }>({
    version: 'herb-1', of: keyOf, scale: b => b.largest ?? 1, start: [{ corners: [24] }],
    featureM: (b, l) => PLANT[b.plant].reach / 4 ** l,
    meshes: [{ names: FAR.map((_, i) => 'mesh' + (i + 1)), estimateMs: 200,
      make: (b, l) => library(b.plant, FAR[l - 1]!), compare: (a, b) => compareShoots(a, b, true) }],
  }),
  row: { fixed: { seen: 'f32', begins: 'f32', high: 'f32', across: 'f32', flower: 'u32', a: 'material', b: 'material', c: 'material', d: 'material', a2: 'material', b2: 'material', c2: 'material', d2: 'material' } },
  fixed: (b: Bed) => { const p = PLANT[b.plant], high = hangs(b.plant) ? p.low : Math.max(p.high, 0.02); return { seen: b.seenM, begins: b.fromM, high, across: high < 0 ? Math.min(0.03 * -high, 0.5) : Math.min(0.5 * p.reach, 0.35, 1.9 * Math.sqrt(Math.max(0, p.reach ** 2 - 0.96 * high ** 2))), flower: flowerOf(b.plant), ...matterOf(b.plant, b.autumn) } as never; },
  piece: { row: { fixed: { at: 'vec3f', turn: 'quat', size: 'f32', form: 'u32' } }, values: (f: Herb) => ({ at: f.at, turn: f.turn, size: f.size, form: f.form | Math.round(f.own * 255) << 8 | Math.round(255 * Math.min(1, Math.max(0, f.open ?? 1))) << 16 }) },
  fields: { reads: ['land.height', 'water.level', 'water.depth', 'climate', 'cover'] },
});
