/**
 * Trees, grown by rule from their species, age and room (src/flora/grow.ts). One tree is one thing of three meshes: its wood, its leaves in bunches, and a far crown
 * that takes the bunches' place beyond some 70 m. All trees of a species share a few grown forms; each has its own size, way round and tone. It owns the field `cover`.
 */
import { kind, type Item, type Made, type PieceGroup } from '../../engine/kind';
import { NONE, materialRow, type MaterialRow, type V3 } from '../../engine/matter/types';
import type { OwnerOf } from '../../engine/fields/index';
import { TURNED, TURNS } from '../../engine/matter/growing';
import { LEAF_M, substance } from '../../engine/matter/substances';
import { madeCell, madeShare } from '../../engine/made-land';
import { inCell } from '../../engine/place';
import { standing } from '../../engine/stand';
import { livingPlace } from '../../flora/sites/all';
import { isLiving } from '../../ground/makers';
import { noise, smooth } from '../../flora/kit';
import floraWgsl from '../../flora/flora.wgsl?raw';
import { SPECIES, suits, type SpeciesId } from '../../flora/species';
import { INVENTED, TREES, tipPaint } from '../../flora/trees/all';
import { wetness } from '../../flora/wet';
import { STANDS, crown, formOf, leaves, nameOf, timber, type FormKey } from './form';
import treeWgsl from './tree.wgsl?raw';

/** `size`: over the grown form's; `own`: 0 to 1. `crown`: of the form, its radius and the heights where it begins and ends; `thickM`: half the trunk; for the farthest level. */
export interface Tree { form: FormKey; /** How far its leaves have turned, in eighths; 0: summer. */ turned?: number; size: number; own: number; reachM: number; seenM: number; crown: V3; thickM: number }
/** The wood, a bunch of leaves, or the far crown: which it is follows from its group's mesh. */
export interface Part { number: number }
const WOOD = 0, LEAVES = 1, CROWN = 2;

/** Farthest a tree is drawn, m, and the room one has in a closed wood, m. */
const REACH = 450, ROOM = 13, CELL = 130;
/** Trees of a made place are numbered from here on, past the lattice's. */
const LATTICE = 1000;
/** Where a cell asks for water: rivers are narrow. */
const ROUND = Array.from({ length: 81 }, (_, i) => [(i % 9 + 0.5) / 9, (Math.floor(i / 9) + 0.5) / 9] as const);
const of = (id: string, rough: number): MaterialRow => materialRow({ sub: [substance(id), NONE, NONE, NONE], rough });
interface Matter { leaf: MaterialRow; twig: MaterialRow; ridge: MaterialRow; furrow: MaterialRow; crust: MaterialRow; moss: MaterialRow; tip: MaterialRow }
const MATTER = new Map<string, Matter>([['oak', { leaf: { ...of('oak leaf', 0.35), thickM: LEAF_M }, twig: of('oak bark', 0.5), ridge: of('oak bark', 0.5), furrow: of('oak furrow', 0.6), crust: of('bark crust', 0.5), moss: of('moss', 0.8), tip: of('oak bark', 0.5) }]]);
function matterOf(id: string, turned = 0): Matter {
  if (turned && TURNS.includes(id)) {
    const key = `${id},${turned}`, had = MATTER.get(key);
    if (had) return had;
    const k = Math.min(Math.max(turned, TURNED[0]), TURNED[TURNED.length - 1]!), late = { ...matterOf(id), leaf: { ...of(`tree ${id} leaf, ${k} of 8`, TREES[id]!.gloss ?? 0.45), thickM: LEAF_M } };
    MATTER.set(key, late);
    return late;
  }
  let m = MATTER.get(id);
  if (!m) { const S = TREES[id]!, own = (part: string, rough: number) => of(`tree ${id} ${part}`, rough), tip = tipPaint(S); MATTER.set(id, m = { leaf: { ...own('leaf', S.gloss ?? 0.45), thickM: LEAF_M }, twig: own('twig', 0.7), ridge: own('top', 0.8), furrow: own('low', 0.8), crust: own('odd', 0.8), moss: of('moss', 0.8), tip: tip ? { ...own('tip', tip.rough), ...tip.tran && { thickM: LEAF_M } } : own('twig', 0.7) }); }
  return m;
}

/** The trees that a wood may be made of: those whose leaves sit on shoots. Palms, forked and ribbed ones need a crown of another make. */
const WHOLE = Object.values(TREES).filter(S => (S.form === 'crown' || S.form === 'whorl') && !S.name.startsWith('dusk') && !S.name.startsWith('heavy') && !INVENTED.has(S.name)).map(S => S.name).sort();
/** Trees and bushes of the living-places river, by their shares. */
const RIVER: Readonly<Record<string, number>> = { willow: 0.45, alder: 0.35, ash: 0.2, elder: 0.15, hawthorn: 0.15 };
const bell = (x: number) => Math.exp(-0.5 * x * x);
/** Which sort stands at a place: by warmth and wetness (living-ground/place.ts `suits`), in stands of some 65 m, one of them by chance `u`. */
function sortAt(sorts: string, at: (m: number, seed: number) => number, kelvin: number, wet: number, u: number): string | null {
  const names = sorts === 'river' ? Object.keys(RIVER) : WHOLE, w = names.map((id, q) => { const N = TREES[id]!.niche; return (sorts === 'river' ? RIVER[id]! : 1) * bell((kelvin - 273.15 - N.T) / N.dT) * bell((wet - N.wet) / N.dw) * (0.12 + smooth(-0.35, 0.5, at(65, 830 + q))); }), all = w.reduce((a, b) => a + b, 0);
  if (all < 0.01) return null;
  let r = u * all;
  for (let i = 0; i < w.length; i++) { r -= w[i]!; if (r <= 0) return names[i]!; }
  return names[names.length - 1]!;
}

/** What all trees of one form have in common, once a thread: a message between threads then carries it once too. */
interface Common { form: FormKey; pieces: Part[]; groups: PieceGroup[]; reachM: number; crown: V3; thickM: number }
const shared = new Map<string, Common>();
function partsOf(key: FormKey): Common {
  const name = nameOf(key), had = shared.get(name);
  if (had) return had;
  // Dead trees and logs bear nothing: as high as what is left of them.
  const f = formOf(key), top = f.K.P.reduce((a, p, i) => f.K.r[i]! > 0 ? Math.max(a, p[2] + f.K.r[i]!) : a, 0.01), all = { at: [0, 0, 0] as const, reachM: f.reachM * 1.02, count: 1 }, made: Common = {
    form: key, reachM: f.reachM, crown: f.bunches.length ? [f.K.R, f.K.base, f.K.H] : [0, 0.95 * top, top], thickM: f.K.D / 2,
    pieces: [{ number: 0 }, ...f.bunches.map((_, number) => ({ number })), { number: 0 }],
    groups: [{ ...all, mesh: WOOD }, ...f.bunches.map(b => ({ count: 1, at: b.at, reachM: b.reachM * 1.02, mesh: LEAVES })), { ...all, mesh: CROWN }],
  };
  shared.set(name, made);
  return made;
}
export function treeAt(n: number, place: Item<Tree>['place'], form: FormKey, size: number, own: number, turned = 0): Item<Tree, Part> {
  const { form: same, pieces, groups, reachM, crown, thickM } = partsOf(form);
  return { n, place, data: { form: same, ...turned && { turned }, size, own, reachM: reachM * size * 1.02, seenM: REACH, crown, thickM }, pieces, groups, size };
}

/** The species that suits a year best, and how well. */
const best = (year: Parameters<typeof suits>[1]) => (Object.keys(SPECIES) as SpeciesId[]).map(id => ({ id, fit: suits(SPECIES[id].niche, year) })).reduce((a, b) => b.fit > a.fit ? b : a);
/** How closely trees stand at a place: as the climate bears, in woods and clearings some 100 to 200 m wide. */
export const cover: OwnerOf = { id: 'tree', field: 'cover', reads: ['climate', 'water.level'], value: (p, fields) => {
  if (fields.at('water.level', p) !== null) return { share: 0, heightM: 0, light: 1 };
  const { id, fit } = best(fields.at('climate', p)), at = (m: number, seed: number) => noise(p.dir[0] * p.radiusM / m, p.dir[1] * p.radiusM / m, p.dir[2] * p.radiusM / m, seed);
  const share = 0.95 * fit * smooth(-0.7, 0.5, at(500, 811) + 0.5 * at(170, 812));
  return { share, heightM: 0.9 * SPECIES[id].H * Math.sqrt(share), light: 1 - 0.93 * share };
} };

/** Off by at most this, m, from far to near: where the far crown's blades are some 14 pixels wide, and by cost for the near levels. Not measured as lengths. */
const OFF = [0.6, 0.16, 0.08, 0.04, 0.01, 0.004, 0.0012, 0.0003] as const;
export const tree = kind({
  id: 'tree',
  under: ['body'],
  settings: { amount: { default: 1, range: [0, 1], help: 'Share of the trees that the climate would bear.' }, sorts: { default: 'oak', choices: ['oak', 'all', 'river'], help: 'Oaks alone; every tree where the place suits it; or the trees of a river bank.' } },
  place: {
    layers: [{ cellM: CELL, reachM: REACH }],
    *items(ctx, cell) {
      const body = ctx.body;
      if (!body) return;
      // A place made by hand has its own trees, each grown as its maker says.
      const made = madeCell(body, cell), madeShareAt = madeShare(body);
      if (made && isLiving(made.place.maker)) {
        let k = LATTICE;
        for (const t of livingPlace(made.place.maker).trees(...made.box)) {
          const p = made.there(t.x, t.y, t.z), l = Math.hypot(...p), dir = p.map(x => x / l) as unknown as V3;
          if (!made.uv(p) || madeShareAt(dir) < 0.5) continue;
          const r = Math.hypot(t.x, t.y) > made.wholeM ? body.radiusM + ctx.fields.at('land.height', { body: body.id, dir, radiusM: body.radiusM }) - 0.05 : l, own = (t.stem.id >>> 7 & 255) / 255;
          yield treeAt(k++, { frame: cell.frame, offset: [dir[0] * r, dir[1] * r, dir[2] * r], turn: standing(dir, made.place.heading + t.turn) }, { species: t.stem.S.name, stand: t.variant, g: 10, as: t.E, ...t.look?.bare && { bare: t.look.bare } }, t.size, own, Math.round(8 * (t.look?.autumn ?? 0)));
        }
        for (const g of livingPlace(made.place.maker).logs(...made.box)) {
          const p = made.there(g.x, g.y, g.z), l = Math.hypot(...p);
          if (made.uv(p) && Math.hypot(g.x, g.y) < made.wholeM) yield treeAt(k++, { frame: cell.frame, offset: [p[0], p[1], p[2]], turn: standing([p[0] / l, p[1] / l, p[2] / l], made.place.heading + g.turn) }, { species: g.species, stand: 0, g: 10, log: g.log }, 1, 0.5);
        }
      }
      // A lattice with room for one tree a cell of a closed wood.
      let water: number | null | undefined;
      const n = Math.max(1, Math.round(CELL / ROOM)), g = Math.max(1, Math.round(body.gravity / 9.81 * 10));
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i, dir = inCell(cell, (i + 0.15 + 0.7 * ctx.chance(k, 1)) / n, (j + 0.15 + 0.7 * ctx.chance(k, 2)) / n), here = { body: body.id, dir, radiusM: body.radiusM }, { share } = ctx.fields.at('cover', here);
        if (made && madeShareAt(dir) >= 0.5) continue;
        if (ctx.chance(k, 0) >= share * ctx.settings.amount || ctx.fields.at('water.level', here) !== null) continue;
        let species: string = best(ctx.fields.at('climate', here)).id;
        if (ctx.settings.sorts !== 'oak') {
          const year = ctx.fields.at('climate', here), mean = (f: (m: (typeof year)[number]) => number) => year.reduce((a, m) => a + f(m), 0) / year.length, z = ctx.fields.at('land.height', here);
          if (water === undefined) { water = null; for (const [u, v] of ROUND) { const l = ctx.fields.at('water.level', { ...here, dir: inCell(cell, u, v) }); if (l !== null) water = Math.max(l, water ?? -Infinity); } }
          const sort = sortAt(ctx.settings.sorts, (m, seed) => noise(dir[0] * body.radiusM / m, dir[1] * body.radiusM / m, dir[2] * body.radiusM / m, seed), mean(m => m.kelvin), wetness(mean(m => m.kelvin), mean(m => m.rainMm), water === null ? 1e9 : Math.max(0, z - water)), ctx.chance(k, 8));
          if (!sort) continue;
          species = sort;
        }
        // Broad with room about it, narrow and of any age among others.
        const r = body.radiusM + ctx.fields.at('land.height', here) - 0.05, stand = ctx.chance(k, 3) > 1.6 * share ? 0 : 1 + Math.floor((STANDS.length - 1) * ctx.chance(k, 7));
        yield treeAt(k, { frame: cell.frame, offset: [dir[0] * r, dir[1] * r, dir[2] * r], turn: standing(dir, 2 * Math.PI * ctx.chance(k, 4)) }, { species, stand, g }, 0.85 + 0.3 * ctx.chance(k, 5), ctx.chance(k, 6));
      }
    },
  },
  reachM: item => item.data.reachM,
  mean: t => ({ halfM: [0.85 * t.size * t.crown[0], 0.85 * t.size * t.crown[0], 0.5 * t.size * (t.crown[2] - t.crown[1])], at: [0, 0, 0.5 * t.size * (t.crown[1] + t.crown[2])], material: matterOf(t.form.species, t.turned).leaf, filled: 0.8 }),
  levels: OFF.map((lengthM, l) => ({
    error: () => ({ lengthM, light: 0.01 }), bytes: () => l ? 2e6 : 0, ...l < 4 && { whole: true as const },
    ...l ? { needs: { job: `wood${l}` } } : { corners: 24 },
    more: [l < 4 ? { corners: 0 } : { needs: { job: `leaves${l}` } }, l === 0 ? { corners: 240 } : l < 4 ? { needs: { job: `crown${l}` } } : { corners: 0 }],
  })),
  row: { fixed: { crown: 'vec3f', thick: 'f32', size: 'f32', own: 'f32', seen: 'f32', leaf: 'material', twig: 'material', ridge: 'material', furrow: 'material', crust: 'material', moss: 'material', tip: 'material' } },
  fixed: (t: Tree) => ({ crown: t.crown, thick: t.thickM, size: t.size, own: t.own, seen: t.seenM, ...matterOf(t.form.species, t.turned) }),
  piece: { row: { fixed: { number: 'u32' } }, values: (p: Part) => ({ number: p.number }) },
  jobs: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].flatMap(l => {
    const job = (make: (k: FormKey, level: number) => Made) => ({ estimateMs: 400, of: (t: Tree) => t.form, run: (k: FormKey) => make(k, l) });
    return [[`wood${l}`, job(timber)], l < 4 ? [`crown${l}`, job(crown)] : [`leaves${l}`, job(leaves)]];
  })),
  fields: { reads: ['land.height', 'water.level', 'climate', 'cover'], owns: [cover] },
  gpu: { wgsl: `${floraWgsl}\n${treeWgsl}` },
});
