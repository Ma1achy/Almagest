/**
 * Trees, grown by rule from their species, age and room (src/flora/grow.ts). A tree is two things here, wood and leaves: they have different meshes, and one thing has one.
 * All trees of a species share a few grown forms; each has its own size, way round and tone.
 */
import { kind, type Item, type PieceGroup } from '../../engine/kind';
import { NONE, materialRow, type MaterialRow, type V3 } from '../../engine/matter/types';
import { substance } from '../../engine/matter/substances';
import { inCell } from '../../engine/place';
import { standing } from '../../engine/stand';
import floraWgsl from '../../flora/flora.wgsl?raw';
import { SPECIES, suits, type SpeciesId } from '../../flora/species';
import { STANDS, formOf, leaves, timber, type FormKey } from './form';
import treeWgsl from './tree.wgsl?raw';

/** What the workers make a mesh from. */
export interface PartKey extends FormKey { part: 'wood' | 'leaves' }
/** `size`: over the grown form's; `own`: 0 to 1. `highM`, `thickM`: of the form's trunk, for the farthest level. */
export interface Tree { key: PartKey; size: number; own: number; reachM: number; seenM: number; highM: number; thickM: number }
/** A bunch of shoots: its middle and radius on the form's axes, m. The wood is one piece. */
export interface Bunch { at: V3; reach: number; own: number }

/** Farthest a tree is drawn, m, and the room one has where it likes it best, m. */
const REACH = 400, ROOM = 17;
const of = (id: string, rough: number): MaterialRow => materialRow({ sub: [substance(id), NONE, NONE, NONE], rough });
const MATTER: Record<SpeciesId, { leaf: MaterialRow; twig: MaterialRow; bark: MaterialRow }> = {
  oak: { leaf: of('oak leaf', 0.35), twig: of('oak bark', 0.5), bark: materialRow({ sub: [substance('oak bark'), substance('oak furrow'), substance('bark crust'), substance('moss')], share: [0.6, 0.2, 0.2, 0], rough: 0.5 }) },
};

/** The two things that make up one tree. `n`: its number. */
export function treeAt(n: number, place: Item<Tree>['place'], key: FormKey, size: number, own: number): Item<Tree, Bunch>[] {
  const f = formOf(key), data = { size, own, reachM: f.reachM * size * 1.02, seenM: REACH, highM: 0.75 * f.K.H, thickM: f.K.D / 2 };
  const pieces = f.bunches.map((b, i): Bunch => ({ at: b.at, reach: b.reachM, own: (i * 0.618034 + own) % 1 })), groups = f.bunches.map((b): PieceGroup => ({ count: 1, at: b.at.map(x => x * size) as unknown as V3, reachM: b.reachM * size * 1.02 }));
  return [{ n: 2 * n, place, data: { ...data, key: { ...key, part: 'wood' } }, pieces: [{ at: [0, 0, 0], reach: 0, own }] }, { n: 2 * n + 1, place, data: { ...data, key: { ...key, part: 'leaves' } }, pieces, groups }];
}

/** Off by at most this, m, from far to near. Chosen for what a wood costs, not measured: leaves are thinned out and made larger, which moves no outline by a length one could name. */
const OFF = [0.06, 0.03, 0.013, 0.006, 0.0025, 0.0008] as const;
export const tree = kind({
  id: 'tree',
  under: ['body'],
  settings: { amount: { default: 1, range: [0, 2], help: 'Trees where they can grow, times what the climate would bear.' } },
  place: {
    layers: [{ cellM: 130, reachM: REACH }],
    *items(ctx, cell) {
      const body = ctx.body;
      if (!body) return;
      // A lattice with room for one tree a cell; whether one stands there is up to the year's weather, and to chance.
      const n = Math.max(1, Math.round(130 / ROOM)), g = Math.max(1, Math.round(body.gravity / 9.81 * 10));
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i, dir = inCell(cell, (i + 0.15 + 0.7 * ctx.chance(k, 1)) / n, (j + 0.15 + 0.7 * ctx.chance(k, 2)) / n), here = { body: body.id, dir };
        const like = (Object.keys(SPECIES) as SpeciesId[]).map(id => ({ id, fit: suits(SPECIES[id].niche, ctx.fields.at('climate', here)) })).reduce((a, b) => b.fit > a.fit ? b : a);
        if (ctx.chance(k, 0) >= 0.7 * like.fit * ctx.settings.amount || ctx.fields.at('water.level', here) !== null) continue;
        const r = body.radiusM + ctx.fields.at('land.height', here) - 0.05, stand = Math.min(STANDS.length - 1, Math.floor(STANDS.length * ctx.chance(k, 3)));
        yield* treeAt(k, { frame: cell.frame, offset: [dir[0] * r, dir[1] * r, dir[2] * r], turn: standing(dir, 2 * Math.PI * ctx.chance(k, 4)) }, { species: like.id, stand, g }, 0.85 + 0.3 * ctx.chance(k, 5), ctx.chance(k, 6));
      }
    },
  },
  reachM: item => item.data.reachM,
  levels: [
    { error: () => ({ lengthM: OFF[0], light: 0.01 }), corners: 24, bytes: () => 0 },
    ...[1, 2, 3, 4, 5].map(l => ({ error: () => ({ lengthM: OFF[l]!, light: 0.01 }), needs: { job: `level${l}` }, bytes: () => 4e6 })),
  ],
  row: { fixed: { trunk: 'vec2f', size: 'f32', own: 'f32', leafy: 'f32', seen: 'f32', leaf: 'material', twig: 'material', bark: 'material' } },
  fixed: (t: Tree) => ({ trunk: [t.highM, t.thickM] as const, size: t.size, own: t.own, leafy: t.key.part === 'leaves' ? 1 : 0, seen: t.seenM, ...MATTER[t.key.species] }),
  piece: { row: { fixed: { at: 'vec3f', reach: 'f32', own: 'f32' } }, values: (b: Bunch) => ({ at: b.at, reach: b.reach, own: b.own }) },
  jobs: Object.fromEntries([1, 2, 3, 4, 5].map(l => [`level${l}`, { estimateMs: 400, of: (t: Tree) => t.key, run: (k: PartKey) => k.part === 'wood' ? timber(k, l) : leaves(k, l) }])),
  fields: { reads: ['land.height', 'water.level', 'climate'] },
  gpu: { wgsl: `${floraWgsl}\n${treeWgsl}` },
});
