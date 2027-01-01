import type { GivesWay } from '../../../engine/run/level/gives-way';
import { unrested, worldKind, type Cell, type PlaceContext, type Share } from '../../../engine/run/things/kind';
import type { Item, Made, PieceGroup } from '../../../makers/shared/records/things';
import type { MaterialRow, Vector3 } from '../../../core/physics/matter/types';
import { beforeLandPlants } from '../../../engine/simulate/life/plant-ground';
import { grownCell, madeCell } from '../../../engine/run/things/ground/made';
import { standTileM } from '../../../makers/life/flora/sites/grown';
import { partsOfBox, type Box } from '../../../makers/life/flora/sites/box';
import { crowns } from '../../../makers/life/flora/sites/wood/canopy';
import { cellMiddle } from '../../../engine/run/things/place';
import { inFrame, standing } from '../../../core/physics/frames/stand';
import { packNormal } from '../../../core/math/geometry/normal';
import { grownFor, type Stem, type Turn } from '../../../makers/life/flora/sites/wood';
import { TREES } from '../../../makers/life/flora/trees/all';
import { matterIn } from '../../../engine/simulate/life/tree/record';
import { formOf, gathered, grownOf, type FormKey } from '../../../engine/simulate/life/tree/form';
import { skeletonOf } from '../../../makers/life/flora/axes';
import { evenly } from '../../../core/math/evenly';
import { atOnce } from '../../../makers/cosmos/galaxy/slices';
import { formsOf, handOverM, readyTrees, treesIn, treeTally, type FarSet, type Standing } from '../../../engine/simulate/life/tree/sown';
import { tallOf } from '../../../engine/simulate/life/tree/height';
export { HAND } from '../../../engine/simulate/life/tree/sown';

export const BLADES = 600, SOME = [6, 160, 40, 200, BLADES] as const, GROWN = 2;
const TRUNK = 12;
export const FORMS_VERSION = '495afe6b91d0';
const HEAD = 4, FORM = 8, BLADE = 6, LEAVES = 5;

type Radians = number;

export interface FarTree { at: Vector3; turn: Radians; size: number; far: number; own: number; leaf: number; more: number; tallM: number }
export interface Wood { set: FarSet; bare: number; turned: readonly number[]; tallM: number; fromM: number; seenM: number; gather: 0 | 1 | 2; reachM: number }

export const OWN_M = 300, OWN_HEIGHTS = 14, SQUARE = 10, MOST_MORE = 4;
export const gatherM = (tallM: number): number => Math.max(OWN_M, OWN_HEIGHTS * tallM);
const TALL = OWN_M / OWN_HEIGHTS, TALLEST = 45, FAR_M = 1400,   AFLOAT_M = 9000;
const TREES_NEAR: GivesWay = { near: [{ kind: 'tree' }], far: [{ kind: 'far-wood', layers: [2] }] }, WOOD_NEAR: GivesWay = { near: [{ kind: 'far-wood', layers: [0, 1] }] };
const LAYERS = [{ cellM: 130, reachM: OWN_M, givesWay: TREES_NEAR }, { cellM: 130, reachM: OWN_HEIGHTS * TALLEST, fromM: 0.75 * handOverM(TALL), givesWay: TREES_NEAR }, { cellM: 260, reachM: FAR_M, fromM: 0.75 * OWN_M, givesWay: WOOD_NEAR }, { cellM: 1040, reachM: AFLOAT_M, givesWay: WOOD_NEAR, applies: (land?: NonNullable<PlaceContext['body']>['land']) => !!land?.place?.alien }] as const;
const HEIGHTS_M = [0, 4, 7, 12, 1e9] as const;
const RUN_M = 32;

const SETS = new Map<string, FarSet>(), setOf = (s: FarSet): FarSet => { const k = `${s.species},${s.style},${s.g},${s.browse ?? 0},${s.weathered?.silicaM ?? ''}`; let v = SETS.get(k); if (!v) SETS.set(k, v = s); return v; };
function patch(n: number, place: Item<Wood>['place'], set: FarSet, bare: number, turned: readonly number[], trees: readonly FarTree[], gather: 0 | 1 | 2, seenM: number): Item<Wood, FarTree> {
  const runs = new Map<string, FarTree[]>();
  for (const t of trees) { const k = `${Math.floor(t.at[0] / RUN_M)},${Math.floor(t.at[1] / RUN_M)}`, l = runs.get(k); if (l) l.push(t); else runs.set(k, [t]); }
  const reachM = (t: FarTree) => t.tallM + 0.8 * t.tallM, pieces: FarTree[] = [], groups: PieceGroup[] = [];
  for (const l of runs.values()) {
    const mid = (i: 0 | 1 | 2) => {
      const v = l.map(t => t.at[i]);
      return (Math.min(...v) + Math.max(...v)) / 2;
    };
    const at: Vector3 = [mid(0), mid(1), mid(2)];
    groups.push({ count: l.length, at, reachM: Math.max(...l.map(t => reachM(t) + Math.hypot(t.at[0] - at[0], t.at[1] - at[1], t.at[2] - at[2]))) });
    pieces.push(...l);
  }
  const tall = trees.map(t => t.tallM), most = Math.max(...tall), least = Math.min(...tall);
  return { n, place, data: { set: setOf(set), bare, turned, tallM: most, fromM: 0.75 * (gather === 2 ? gatherM(least) : handOverM(least)), seenM, gather, reachM: Math.max(...trees.map(t => reachM(t) + Math.hypot(...t.at))) }, pieces, groups };
}
function patches(n: number, place: Item<Wood>['place'], trees: readonly (Omit<FarTree, 'leaf'> & { set: FarSet; bare: number; turned: number })[], gather: 0 | 1 | 2, seenM: number): Item<Wood, FarTree>[] {
  const by = new Map<string, { set: FarSet; bare: number; turned: number[]; trees: FarTree[] }>();
  for (const t of trees) {
    let k = `${t.set.species}${t.set.weathered ? ' weathered' : ''},${t.set.style},${t.set.g},${t.bare},${gather === 2 ? 0 : HEIGHTS_M.findIndex(h => t.tallM < h)}`, p = by.get(k);
    while (p && !p.turned.includes(t.turned) && p.turned.length >= LEAVES) p = by.get(k += '+');
    if (!p) by.set(k, p = { set: t.set, bare: t.bare, turned: [], trees: [] });
    if (!p.turned.includes(t.turned)) p.turned.push(t.turned);
    p.trees.push({ at: t.at, turn: t.turn, size: t.size, far: t.far, own: t.own, more: t.more, tallM: t.tallM, leaf: p.turned.indexOf(t.turned) });
  }
  return [...by.values()].map((p, i) => patch(n + i, place, p.set, p.bare, p.turned, p.trees, gather, seenM));
}
export function patchesAt(n: number, place: Item<Wood>['place'], trees: readonly { stem: Stem; at: Vector3; look?: Turn }[], seenM = 0): Item<Wood, FarTree>[] {
  return patches(n, place, trees.map(({ stem, at, look }) => { const t = grownFor(stem, undefined, false), species = stem.S.name; return { at, turn: t.turn, size: t.size, far: t.far, own: (stem.id >>> 7 & 255) / 255, more: 1, tallM: tallOf({ species, stand: 0, g: 10, as: t.E }) * t.size, set: { species, style: stem.bush ? 'bush' : 'tree', g: 10 } as const, bare: look?.bare ?? 0, turned: Math.round(8 * (look?.autumn ?? 0)) }; }), 0, seenM);
}

const leafy = (t: Standing) => TREES[t.set.species]!.lai * (TREES[t.set.species]!.R / TREES[t.set.species]!.H * t.tallM) ** 2;
const TEMPORARY = -(2 ** 30);
function* sow(ctx: PlaceContext<{ amount: number; sorts: string }>, cell: Cell): Iterable<Item<Wood, FarTree> | Share<Item<Wood, FarTree>> | undefined> {
  const body = ctx.body, layer = cell.layer ?? 0;
  if (!body || beforeLandPlants(body.land) || layer === 3 && !body.land?.place?.alien) return;
  const middle = cellMiddle(cell, body.radiusM).dir, turn = standing(middle), axes = [inFrame(turn, [1, 0, 0]), inFrame(turn, [0, 1, 0]), inFrame(turn, [0, 0, 1])] as const, base = body.radiusM + ctx.fields.at('land.height', { body: body.id, dir: middle, radiusM: body.radiusM }), origin: Vector3 = [middle[0] * base, middle[1] * base, middle[2] * base];
  const own = (v: Vector3): Vector3 => {
    const dx = v[0] - origin[0], dy = v[1] - origin[1], dz = v[2] - origin[2];
    return [
      dx * axes[0][0] + dy * axes[0][1] + dz * axes[0][2],
      dx * axes[1][0] + dy * axes[1][1] + dz * axes[1][2],
      dx * axes[2][0] + dy * axes[2][1] + dz * axes[2][2],
    ];
  };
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
    if (made.grown.of.causes.deep(made.grown.face, ...made.box)) return;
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
  const drawn = ({ t, at, more }: { t: Standing; at: Vector3; more: number }) => ({ at, turn: about(t), size: t.farSize ?? t.size, far: t.far, own: t.own, more, tallM: t.tallM, set: t.set, bare: t.bare, turned: t.turned });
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
  const all: { t: Standing; at: Vector3; more: number }[] = [];
  for (const t of treesIn(ctx, cell, large, fromM)) { all.push({ t, at: own(t.at), more: 1 }); if (!(all.length & 15)) yield undefined; }
  let shown = all.filter(x => here(x.t));
  if (layer >= 2) {
    const squares = new Map<string, { x: (typeof all)[number]; sum: number }>();
    for (const x of all) { const k = `${Math.floor(x.at[0] / SQUARE)},${Math.floor(x.at[1] / SQUARE)}`, s = squares.get(k), w = leafy(x.t); if (!s) squares.set(k, { x, sum: w }); else { s.sum += w; if (x.t.tallM > s.x.t.tallM || x.t.tallM === s.x.t.tallM && x.t.own > s.x.t.own) s.x = x; } }
    shown = [...squares.values()].map(({ x, sum }) => ({ ...x, more: Math.min(MOST_MORE, sum / Math.max(leafy(x.t), 1e-6)) }));
  }
  yield* patches(0, { frame: cell.frame, offset: [...origin], turn }, shown.map(drawn), gather, seenM);
}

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

const outlineOf = (species: string) => { const { H, D, R, base, lai } = TREES[species]!; return { crown: [base, R / H ** 1.5, D / H ** 2] as const, lai }; };
const leafKeys = Array.from({ length: LEAVES }, (_, i) => `leaf${i}`);
// source: a crown by its outline alone is as far off with many sprays as with few, so that a grown one stands before it as soon as it is there
const OFF = [0.1, 0.0999, 0.0137, 0.0061, 0.0035] as const;
const FORMS = new WeakMap<FarSet, FormKey[]>();
const grownIn = (set: FarSet) => { let all = FORMS.get(set); if (!all) FORMS.set(set, all = formsOf(set)); return all; };
export const farWood = worldKind({
  id: 'far-wood',
  matter: [],
  under: ['body'],
  with: 'tree',
  settings: { amount: { default: 1, range: [0, 1], help: 'As for trees.' }, sorts: { default: 'oak', choices: ['oak', 'all', 'river'], help: 'As for trees.' } },
  place: { layers: LAYERS, items: (ctx, cell) => unrested(sow(ctx, cell)), steps: sow,
    tally: function* (ctx, cell) { const layer = cell.layer ?? 0; return layer === 3 ? null : yield* treeTally(ctx, cell, layer > 0, layer === 1 ? TALL : 0, layer === 0 ? TALL : Infinity); },
    counts: item => item.pieces!.reduce((n, tree) => n + tree.more, 0) },
  reachM: item => item.data.reachM,
  heightM: (wood, tree) => tree?.tallM ?? wood.tallM,
  grows: { of: (wood, tree) => tree ? { from: grownIn(wood.set)[tree.far]!, size: tree.size, turn: [0, 0, Math.sin(tree.turn / 2), Math.cos(tree.turn / 2)] } : null, grow: (k: FormKey) => skeletonOf(grownOf(k)) },
  rangeM: w => [w.fromM, w.seenM || (w.gather === 1 ? gatherM(w.tallM) : Infinity)],
  levels: OFF.map((share, l) => ({ error: (w: Wood) => ({ lengthM: share * w.tallM, light: 0.01 }), bytes: () => l < GROWN ? 0 : 5e5, corners: TRUNK + 6 * SOME[l]!, ...l >= GROWN && { needs: { job: 'forms' } } })),
  row: { fixed: { crown: 'vec3f', lai: 'f32', open: 'f32', seen: 'f32', gather: 'u32', silica: 'f32', bark: 'material', foot: 'material', ...Object.fromEntries(leafKeys.map(k => [k, 'material' as const])) as Record<'leaf0' | 'leaf1' | 'leaf2' | 'leaf3' | 'leaf4', 'material'> } },
  fixed: (w: Wood) => ({ ...outlineOf(w.set.species), open: 1 - w.bare, seen: w.seenM, gather: w.gather, silica: w.set.weathered?.silicaM ?? 0, bark: matterIn(w.set).ridge, foot: matterIn(w.set).crust, ...Object.fromEntries(leafKeys.map((k, i): [string, MaterialRow] => [k, matterIn(w.set, w.turned[i] ?? w.turned[0]!).leaf])) }) as never,
  piece: { row: { fixed: { at: 'vec3f', turn: 'f32', size: 'f32', tall: 'f32', what: 'u32' } }, values: (t: FarTree) => ({ at: t.at, turn: t.turn, size: t.size, tall: t.tallM, what: (t.far | Math.round(255 * t.own) << 8 | t.leaf << 16 | Math.round(t.more * 31) << 20) >>> 0 }) },
  jobs: { forms: { estimateMs: 7000, keep: FORMS_VERSION, of: (w: Wood) => w.set, run: library, steps: grownForms } },
  fields: { reads: ['land.height', 'water.level', 'climate', 'cover'] },
});
