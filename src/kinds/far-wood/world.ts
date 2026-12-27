/**
 * Wood too far off for each tree to be a thing of its own: one thing is all trees of one species in a patch of ground, one piece a tree. A tree here is the grown form
 * that ../tree shows near by, its leaves gathered into few blades with the same area together, and a trunk. The smaller it is on the screen, the fewer and wider its
 * blades. At ten times its height a tree comes over from ../tree blade by blade. Farther on still, the tallest of each square of ground bears the leaves of all.
 */
import { unrested, worldKind, type Cell, type Item, type Made, type PieceGroup, type PlaceContext, type Share } from '../../engine/kind';
import type { MaterialRow, V3 } from '../../core/matter/types';
import { grownCell, madeCell } from '../../engine/things/made-land';
import { standTileM } from '../../makers/flora/sites/grown';
import { partsOfBox, type Box } from '../../makers/flora/sites/box';
import { crowns } from '../../makers/flora/sites/wood/canopy';
import { cellMiddle } from '../../engine/place';
import { inFrame, standing } from '../../engine/level/stand';
import { packNormal } from '../../engine/surface/ball';
import { grownFor, type Stem, type Turn } from '../../makers/flora/sites/wood';
import { TREES } from '../../makers/flora/trees/all';
import { matterOf } from '../tree/world';
import { formOf, gathered, grownOf, type FormKey } from '../tree/form';
import { skeletonOf } from '../../makers/flora/axes';
import { evenly } from '../../core/math/evenly';
import { atOnce } from '../../makers/galaxy/slices';
import { formsOf, handOverM, readyTrees, tallOf, treesIn, treeTally, type FarSet, type Standing } from '../tree/sown';
export { HAND } from '../tree/sown';

/** Blades of a crown when all are drawn, and at each level with a mesh. The first few of them stand for all: they are kept in such an order. */
export const BLADES = 600, SOME = [40, 200, BLADES] as const;
/** Corners before the blades: two upright strips for the trunk; and those of the farthest form. */
const TRUNK = 12, BLOB = 24;
/** Version of what grows them, by one set's words: a test fails when these change and this does not. Work kept between visits goes by it. */
export const FORMS_VERSION = '6ac2a1b5bdf3';
const HEAD = 4, FORM = 8, BLADE = 6, LEAVES = 5;

/** `far`: its form among those of the set. `leaf`: which of the patch's leaf colours. `more`: how much more leaf it bears than its own. `turn`: about z, radians. */
export interface FarTree { at: V3; turn: number; size: number; far: number; own: number; leaf: number; more: number; tallM: number }
/** `fromM`: nothing of it is seen nearer than this; `untilM`: 0: no end. `layer`: where its trees go over into the next form: 1 at GATHER, 0 never. */
export interface Wood { set: FarSet; bare: number; turned: readonly number[]; tallM: number; fromM: number; seenM: number; gather: 0 | 1 | 2; reachM: number }

/** Every tree is its own to here, m, or for the tallest to this many heights; from there on squares of ground so wide have one. */
export const OWN_M = 300, OWN_HEIGHTS = 14, SQUARE = 10, MOST_MORE = 4;
export const gatherM = (tallM: number): number => Math.max(OWN_M, OWN_HEIGHTS * tallM);
/** Trees up to so tall are kept in the first layer, the tallest have one of their own; then the gathered ones. */
const TALL = OWN_M / OWN_HEIGHTS, TALLEST = 45, FAR_M = 1400, /** Wood on floating land stands free against the sky, and is seen this far. */ AFLOAT_M = 9000;
const LAYERS = [{ cellM: 130, reachM: OWN_M }, { cellM: 130, reachM: OWN_HEIGHTS * TALLEST, fromM: 0.75 * handOverM(TALL) }, { cellM: 260, reachM: FAR_M, fromM: 0.75 * OWN_M }, { cellM: 1040, reachM: AFLOAT_M, applies: (land?: NonNullable<PlaceContext['body']>['land']) => !!land?.place?.alien }] as const;
/** Trees are kept apart by height, m: a level is chosen for the tallest of a patch, and the small ones are seen from nearer. */
const HEIGHTS = [0, 4, 7, 12, 1e9] as const;
/** Trees in a run that picks its level by itself lie in a square this wide, m. */
const RUN = 32;

const SETS = new Map<string, FarSet>(), setOf = (s: FarSet): FarSet => { const k = `${s.species},${s.style},${s.g},${s.browse ?? 0}`; let v = SETS.get(k); if (!v) SETS.set(k, v = s); return v; };
/** One thing for the trees of one set and bareness. Their feet are on the patch's axes. */
function patch(n: number, place: Item<Wood>['place'], set: FarSet, bare: number, turned: readonly number[], trees: readonly FarTree[], gather: 0 | 1 | 2, seenM: number): Item<Wood, FarTree> {
  const runs = new Map<string, FarTree[]>();
  for (const t of trees) { const k = `${Math.floor(t.at[0] / RUN)},${Math.floor(t.at[1] / RUN)}`, l = runs.get(k); if (l) l.push(t); else runs.set(k, [t]); }
  const reachM = (t: FarTree) => t.tallM + 0.8 * t.tallM, pieces: FarTree[] = [], groups: PieceGroup[] = [];
  for (const l of runs.values()) {
    const at = [0, 1, 2].map(i => { const v = l.map(t => t.at[i]!); return (Math.min(...v) + Math.max(...v)) / 2; }) as unknown as V3;
    groups.push({ count: l.length, at, reachM: Math.max(...l.map(t => reachM(t) + Math.hypot(t.at[0] - at[0], t.at[1] - at[1], t.at[2] - at[2]))) }); pieces.push(...l);
  }
  const tall = trees.map(t => t.tallM), most = Math.max(...tall), least = Math.min(...tall);
  return { n, place, data: { set: setOf(set), bare, turned, tallM: most, fromM: 0.75 * (gather === 2 ? gatherM(least) : handOverM(least)), seenM, gather, reachM: Math.max(...trees.map(t => reachM(t) + Math.hypot(...t.at))) }, pieces, groups };
}
/** Things for trees that are already on a patch's axes: one for each set, bareness and handful of leaf colours. */
function patches(n: number, place: Item<Wood>['place'], trees: readonly (Omit<FarTree, 'leaf'> & { set: FarSet; bare: number; turned: number })[], gather: 0 | 1 | 2, seenM: number): Item<Wood, FarTree>[] {
  const by = new Map<string, { set: FarSet; bare: number; turned: number[]; trees: FarTree[] }>();
  for (const t of trees) {
    let k = `${t.set.species},${t.set.style},${t.set.g},${t.bare},${gather === 2 ? 0 : HEIGHTS.findIndex(h => t.tallM < h)}`, p = by.get(k);
    while (p && !p.turned.includes(t.turned) && p.turned.length >= LEAVES) p = by.get(k += '+');
    if (!p) by.set(k, p = { set: t.set, bare: t.bare, turned: [], trees: [] });
    if (!p.turned.includes(t.turned)) p.turned.push(t.turned);
    p.trees.push({ at: t.at, turn: t.turn, size: t.size, far: t.far, own: t.own, more: t.more, tallM: t.tallM, leaf: p.turned.indexOf(t.turned) });
  }
  return [...by.values()].map((p, i) => patch(n + i, place, p.set, p.bare, p.turned, p.trees, gather, seenM));
}
/** Far wood for stems that somebody has (makers/flora/sites/wood/index.ts `wood`): `at` is a foot on the patch's axes, m. Near by, `treeOf` of ../tree shows the same ones. Without `seenM` it has no end. */
export function patchesAt(n: number, place: Item<Wood>['place'], trees: readonly { stem: Stem; at: V3; look?: Turn }[], seenM = 0): Item<Wood, FarTree>[] {
  return patches(n, place, trees.map(({ stem, at, look }) => { const t = grownFor(stem, undefined, false), species = stem.S.name; return { at, turn: t.turn, size: t.size, far: t.far, own: (stem.id >>> 7 & 255) / 255, more: 1, tallM: tallOf({ species, stand: 0, g: 10, as: t.E }) * t.size, set: { species, style: stem.bush ? 'bush' : 'tree', g: 10 } as const, bare: look?.bare ?? 0, turned: Math.round(8 * (look?.autumn ?? 0)) }; }), 0, seenM);
}

/** Leaf that a tree bears, for the sharing out: as its crown is wide. */
const leafy = (t: Standing) => TREES[t.set.species]!.lai * (TREES[t.set.species]!.R / TREES[t.set.species]!.H * t.tallM) ** 2;
const TEMPORARY = -(2 ** 30);
function* sow(ctx: PlaceContext<{ amount: number; sorts: string }>, cell: Cell): Iterable<Item<Wood, FarTree> | Share<Item<Wood, FarTree>> | undefined> {
  const body = ctx.body, layer = cell.layer ?? 0;
  if (!body || layer === 3 && !body.land?.place?.alien) return;
  const middle = cellMiddle(cell, body.radiusM).dir, turn = standing(middle), axes = [inFrame(turn, [1, 0, 0]), inFrame(turn, [0, 1, 0]), inFrame(turn, [0, 0, 1])] as const, base = body.radiusM + ctx.fields.at('land.height', { body: body.id, dir: middle, radiusM: body.radiusM }), origin: V3 = [middle[0] * base, middle[1] * base, middle[2] * base];
  const own = (v: V3): V3 => { const d = [v[0] - origin[0], v[1] - origin[1], v[2] - origin[2]]; return axes.map(a => d[0]! * a[0] + d[1]! * a[1] + d[2]! * a[2]) as unknown as V3; };
  // Which way a tree looks, on the patch's axes: its own x there.
  const about = (t: Pick<Standing, 'up' | 'turn'>) => { const x = inFrame(standing(t.up, t.turn), [1, 0, 0]), a = axes[0], b = axes[1]; return Math.atan2(x[0] * b[0] + x[1] * b[1] + x[2] * b[2], x[0] * a[0] + x[1] * a[1] + x[2] * a[2]); };
  let temporary = TEMPORARY;
  const early = (trees: Parameters<typeof patches>[2], gather: 1 | 2, seenM: number) => {
    const list = patches(temporary, { frame: cell.frame, offset: [...origin], turn }, trees, gather, seenM);
    temporary += list.length;
    return list;
  };
  const made = layer === 2 && grownCell(body, cell, ctx.fields);
  if (made) {
    const g = Math.max(1, Math.round(body.gravity / 0.981));
    const trees: Parameters<typeof patches>[2][number][] = [];
    let shared = 0;
    const share = () => { const from = shared; shared = trees.length; return early(trees.slice(from), 2, FAR_M); };
    yield* made.grown.of.causes.ready(made.grown.face, ...made.box);
    for (const t of crowns(made.grown, made.box, SQUARE, ctx.chance)) {
      const { species, form, own: tone } = t, p = made.there(t.x, t.y, t.heightM - 0.05);
      const tallM = tallOf({ species, g, stand: form.v, as: form.E }) * form.f;
      const up = made.grown.of.causes.dir(made.grown.face, t.x, t.y);
      const turn = about({ up, turn: made.heading + t.turn });
      trees.push({ at: own(p), turn, size: form.f, far: form.far, own: tone,
        more: Math.min(MOST_MORE, t.count), tallM, set: { species, style: 'tree' as const, g }, bare: 0, turned: 0 });
      if (!(trees.length & 15)) yield { share };
    }
    yield* patches(0, { frame: cell.frame, offset: [...origin], turn }, trees, 2, FAR_M);
    return;
  }
  const large = layer > 0, fromM = layer === 1 ? TALL : 0, gather = layer >= 2 ? 2 : 1, seenM = layer === 3 ? AFLOAT_M : layer === 2 ? FAR_M : 0;
  const here = (t: Standing) => layer === 3 ? !!t.afloat : layer === 2 ? !t.afloat : layer === 0 ? t.tallM <= TALL : t.tallM > TALL;
  const drawn = ({ t, at, more }: { t: Standing; at: V3; more: number }) => ({ at, turn: about(t), size: t.size, far: t.far, own: t.own, more, tallM: t.tallM, set: t.set, bare: t.bare, turned: t.turned });
  const wood = !madeCell(body, cell) && grownCell(body, cell, ctx.fields);
  if (wood) {
    const ready: Box[] = [];
    const share = () => early(ready.splice(0).flatMap(part => [...treesIn(ctx, cell, large, fromM, Infinity, part)].filter(here).map(t => drawn({ t, at: own(t.at), more: 1 }))), gather, seenM);
    for (const part of partsOfBox(wood.box, standTileM(large))) {
      yield* readyTrees(ctx, cell, large, fromM, part);
      ready.push(part);
      yield { share };
    }
  }
  yield* readyTrees(ctx, cell, large, fromM);
  const all: { t: Standing; at: V3; more: number }[] = [];
  for (const t of treesIn(ctx, cell, large, fromM)) { all.push({ t, at: own(t.at), more: 1 }); if (!(all.length & 15)) yield undefined; }
  let shown = all.filter(x => here(x.t));
  if (layer >= 2) {
    const squares = new Map<string, { x: (typeof all)[number]; sum: number }>();
    for (const x of all) { const k = `${Math.floor(x.at[0] / SQUARE)},${Math.floor(x.at[1] / SQUARE)}`, s = squares.get(k), w = leafy(x.t); if (!s) squares.set(k, { x, sum: w }); else { s.sum += w; if (x.t.tallM > s.x.t.tallM || x.t.tallM === s.x.t.tallM && x.t.own > s.x.t.own) s.x = x; } }
    shown = [...squares.values()].map(({ x, sum }) => ({ ...x, more: Math.min(MOST_MORE, sum / Math.max(leafy(x.t), 1e-6)) }));
  }
  yield* patches(0, { frame: cell.frame, offset: [...origin], turn }, shown.map(drawn), gather, seenM);
}

/** All forms of a set: for each its crown and trunk, m, and its blades. A pause after each tree: a set of a rich species takes many seconds, and what is near does not wait so long. */
export function* grownForms(set: FarSet): Generator<void, Made> {
  const forms = formsOf(set), order = evenly(BLADES), words = new Uint32Array(HEAD + forms.length * (FORM + BLADES * BLADE)), f = new Float32Array(words.buffer);
  words.set([BLADES, forms.length, HEAD, HEAD + forms.length * FORM]);
  for (const [i, k] of forms.entries()) {
    if (i) yield;
    const o = HEAD + i * FORM, dead = k.as?.snag, { K } = formOf(k), top = dead ? K.P.reduce((a, p, j) => K.r[j]! > 0 ? Math.max(a, p[2]) : a, 0.01) : K.H, { puts, all } = gathered(k, BLADES, 2);
    f.set([dead ? 0.8 * top : K.base, top, dead ? 0 : K.R, K.D / 2, dead ? 0 : all], o);
    order.forEach((from, j) => { const p = puts[from]!, at = HEAD + forms.length * FORM + (i * BLADES + j) * BLADE; f.set(p.at, at); words[at + 3] = packNormal(p.along); words[at + 4] = packNormal(p.up); words[at + 5] = (Math.round(255 * p.tone) | Math.round(255 * p.lit) << 8 | p.variant << 16) >>> 0; });
  }
  return { index: Uint32Array.from({ length: TRUNK + 6 * BLADES }, (_, i) => i), words };
}

export const library = (set: FarSet): Made => atOnce(grownForms(set));

const leafKeys = Array.from({ length: LEAVES }, (_, i) => `leaf${i}`);
/** Off by these shares of the tallest tree's height: where a blade of the level is some ten pixels wide. */
const OFF = [0.1, 0.0137, 0.0061, 0.0035] as const;
const FORMS = new WeakMap<FarSet, FormKey[]>();
const grownIn = (set: FarSet) => { let all = FORMS.get(set); if (!all) FORMS.set(set, all = formsOf(set)); return all; };
export const farWood = worldKind({
  id: 'far-wood',
  under: ['body'],
  with: 'tree',
  // The same settings as ../tree has: it is given those.
  settings: { amount: { default: 1, range: [0, 1], help: 'As for trees.' }, sorts: { default: 'oak', choices: ['oak', 'all', 'river'], help: 'As for trees.' } },
  place: { layers: LAYERS, items: (ctx, cell) => unrested(sow(ctx, cell)), steps: sow,
    tally: function* (ctx, cell) { const layer = cell.layer ?? 0; return layer === 3 ? null : yield* treeTally(ctx, cell, layer === 1 ? TALL : 0, layer === 0 ? TALL : Infinity); },
    counts: item => item.pieces!.reduce((n, tree) => n + tree.more, 0) },
  reachM: item => item.data.reachM,
  heightM: (wood, tree) => tree?.tallM ?? wood.tallM,
  grows: { of: (wood, tree) => tree ? { from: grownIn(wood.set)[tree.far]!, size: tree.size, turn: [0, 0, Math.sin(tree.turn / 2), Math.cos(tree.turn / 2)] } : null, grow: (k: FormKey) => skeletonOf(grownOf(k)) },
  rangeM: w => [w.fromM, w.seenM || (w.gather === 1 ? gatherM(w.tallM) : Infinity)],
  levels: OFF.map((share, l) => ({ error: (w: Wood) => ({ lengthM: share * w.tallM, light: 0.01 }), bytes: () => l ? 5e5 : 0, ...l ? { corners: TRUNK + 6 * SOME[l - 1]!, needs: { job: 'forms' } } : { corners: TRUNK + BLOB } })),
  row: { fixed: { open: 'f32', seen: 'f32', gather: 'u32', bark: 'material', ...Object.fromEntries(leafKeys.map(k => [k, 'material' as const])) as Record<'leaf0' | 'leaf1' | 'leaf2' | 'leaf3' | 'leaf4', 'material'> } },
  fixed: (w: Wood) => ({ open: 1 - w.bare, seen: w.seenM, gather: w.gather, bark: matterOf(w.set.species).ridge, ...Object.fromEntries(leafKeys.map((k, i): [string, MaterialRow] => [k, matterOf(w.set.species, w.turned[i] ?? w.turned[0]!).leaf])) }) as never,
  piece: { row: { fixed: { at: 'vec3f', turn: 'f32', size: 'f32', tall: 'f32', what: 'u32' } }, values: (t: FarTree) => ({ at: t.at, turn: t.turn, size: t.size, tall: t.tallM, what: (t.far | Math.round(255 * t.own) << 8 | t.leaf << 16 | Math.round(t.more * 31) << 20) >>> 0 }) },
  jobs: { forms: { estimateMs: 7000, keep: FORMS_VERSION, of: (w: Wood) => w.set, run: library, steps: grownForms } },
  fields: { reads: ['land.height', 'water.level', 'climate', 'cover'] },
});
