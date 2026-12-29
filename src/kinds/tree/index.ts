/**
 * Trees, grown by rule from their species, age and room (src/flora/grow.ts). One tree is one thing of three meshes: its wood, its leaves in bunches, and a far crown
 * that takes the bunches' place beyond some 70 m. All trees of a species share a few grown forms; each has its own size, way round and tone. It owns the field `cover`.
 */
import { kind, type Item, type Made, type PieceGroup } from '../../engine/kind';
import { NONE, materialRow, type MaterialRow, type V3 } from '../../engine/matter/types';
import type { OwnerOf } from '../../engine/fields/index';
import { LEAF_M, substance } from '../../engine/matter/substances';
import { inCell } from '../../engine/place';
import { standing } from '../../engine/stand';
import { noise, smooth } from '../../flora/kit';
import floraWgsl from '../../flora/flora.wgsl?raw';
import { SPECIES, suits, type SpeciesId } from '../../flora/species';
import { STANDS, crown, formOf, leaves, timber, type FormKey } from './form';
import treeWgsl from './tree.wgsl?raw';

/** `size`: over the grown form's; `own`: 0 to 1. `crown`: of the form, its radius and the heights where it begins and ends; `thickM`: half the trunk; for the farthest level. */
export interface Tree { form: FormKey; size: number; own: number; reachM: number; seenM: number; crown: V3; thickM: number }
/** The wood, a bunch of leaves, or the far crown: which it is follows from its group's mesh. */
export interface Part { number: number }
const WOOD = 0, LEAVES = 1, CROWN = 2;

/** Farthest a tree is drawn, m, and the room one has in a closed wood, m. */
const REACH = 450, ROOM = 13, CELL = 130;
const of = (id: string, rough: number): MaterialRow => materialRow({ sub: [substance(id), NONE, NONE, NONE], rough });
const MATTER: Record<SpeciesId, { leaf: MaterialRow; twig: MaterialRow; ridge: MaterialRow; furrow: MaterialRow; crust: MaterialRow; moss: MaterialRow }> = {
  oak: { leaf: { ...of('oak leaf', 0.35), thickM: LEAF_M }, twig: of('oak bark', 0.5), ridge: of('oak bark', 0.5), furrow: of('oak furrow', 0.6), crust: of('bark crust', 0.5), moss: of('moss', 0.8) },
};

/** What all trees of one form have in common, once a thread: a message between threads then carries it once too. */
const shared = new Map<string, { pieces: Part[]; groups: PieceGroup[] }>();
function partsOf(key: FormKey): { pieces: Part[]; groups: PieceGroup[] } {
  const name = JSON.stringify([key.species, key.stand, key.g]), had = shared.get(name);
  if (had) return had;
  const f = formOf(key), all = { at: [0, 0, 0] as const, reachM: f.reachM * 1.02, count: 1 }, made = {
    pieces: [{ number: 0 }, ...f.bunches.map((_, number) => ({ number })), { number: 0 }],
    groups: [{ ...all, mesh: WOOD }, ...f.bunches.map(b => ({ count: 1, at: b.at, reachM: b.reachM * 1.02, mesh: LEAVES })), { ...all, mesh: CROWN }],
  };
  shared.set(name, made);
  return made;
}
export function treeAt(n: number, place: Item<Tree>['place'], form: FormKey, size: number, own: number): Item<Tree, Part> {
  const { K, reachM } = formOf(form);
  return { n, place, data: { form, size, own, reachM: reachM * size * 1.02, seenM: REACH, crown: [K.R, K.base, K.H], thickM: K.D / 2 }, ...partsOf(form), size };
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
  settings: { amount: { default: 1, range: [0, 1], help: 'Share of the trees that the climate would bear.' } },
  place: {
    layers: [{ cellM: CELL, reachM: REACH }],
    *items(ctx, cell) {
      const body = ctx.body;
      if (!body) return;
      // A lattice with room for one tree a cell of a closed wood.
      const n = Math.max(1, Math.round(CELL / ROOM)), g = Math.max(1, Math.round(body.gravity / 9.81 * 10));
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i, dir = inCell(cell, (i + 0.15 + 0.7 * ctx.chance(k, 1)) / n, (j + 0.15 + 0.7 * ctx.chance(k, 2)) / n), here = { body: body.id, dir, radiusM: body.radiusM }, { share } = ctx.fields.at('cover', here);
        if (ctx.chance(k, 0) >= share * ctx.settings.amount || ctx.fields.at('water.level', here) !== null) continue;
        // Broad with room about it, narrow and of any age among others.
        const r = body.radiusM + ctx.fields.at('land.height', here) - 0.05, stand = ctx.chance(k, 3) > 1.6 * share ? 0 : 1 + Math.floor((STANDS.length - 1) * ctx.chance(k, 7));
        yield treeAt(k, { frame: cell.frame, offset: [dir[0] * r, dir[1] * r, dir[2] * r], turn: standing(dir, 2 * Math.PI * ctx.chance(k, 4)) }, { species: best(ctx.fields.at('climate', here)).id, stand, g }, 0.85 + 0.3 * ctx.chance(k, 5), ctx.chance(k, 6));
      }
    },
  },
  reachM: item => item.data.reachM,
  levels: OFF.map((lengthM, l) => ({
    error: () => ({ lengthM, light: 0.01 }), bytes: () => l ? 2e6 : 0, ...l < 4 && { whole: true as const },
    ...l ? { needs: { job: `wood${l}` } } : { corners: 24 },
    more: [l < 4 ? { corners: 0 } : { needs: { job: `leaves${l}` } }, l === 0 ? { corners: 240 } : l < 4 ? { needs: { job: `crown${l}` } } : { corners: 0 }],
  })),
  row: { fixed: { crown: 'vec3f', thick: 'f32', size: 'f32', own: 'f32', seen: 'f32', leaf: 'material', twig: 'material', ridge: 'material', furrow: 'material', crust: 'material', moss: 'material' } },
  fixed: (t: Tree) => ({ crown: t.crown, thick: t.thickM, size: t.size, own: t.own, seen: t.seenM, ...MATTER[t.form.species] }),
  piece: { row: { fixed: { number: 'u32' } }, values: (p: Part) => ({ number: p.number }) },
  jobs: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].flatMap(l => {
    const job = (make: (k: FormKey, level: number) => Made) => ({ estimateMs: 400, of: (t: Tree) => t.form, run: (k: FormKey) => make(k, l) });
    return [[`wood${l}`, job(timber)], l < 4 ? [`crown${l}`, job(crown)] : [`leaves${l}`, job(leaves)]];
  })),
  fields: { reads: ['land.height', 'water.level', 'climate', 'cover'], owns: [cover] },
  gpu: { wgsl: `${floraWgsl}\n${treeWgsl}` },
});
