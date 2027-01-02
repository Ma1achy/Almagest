import { noteFault } from '../../../core/workers/spawn';
import { unrested, worldKind, type Cell, type PlaceContext } from '../../../engine/run/things/kind';
import type { Item } from '../../../makers/shared/records/things';
import { grownCell, madeCell, onRecordedPlace } from '../../../engine/run/things/ground/made';
import { standing } from '../../../core/physics/frames/stand';
import { unit } from '../../../core/math/vec';
import { standingOver } from '../../../engine/run/things/ground/stand-frame';
import { grownAt } from '../../../makers/life/flora/sites/all';
import { hasBank } from '../../../makers/life/flora/sites/bank';
import { grownFor, type Stem, type Turn } from '../../../makers/life/flora/sites/wood';
import { isLiving } from '../../../makers/land/local-ground/makers';
import { beforeLandPlants, plantGround } from '../../../engine/simulate/life/plant-ground';
import { grows } from '../../../makers/land/planet-sites/site-place';
import { treeLevels } from './levels';
import { formOf, grownOf, type FormKey, speciesOf } from '../../../engine/simulate/life/tree/form';
import { partsOf, type Part } from '../../../engine/simulate/life/tree/parts';
import { barkMeans } from '../../../engine/simulate/life/tree/bark';
import { matterIn, treeAt, veinsOf, type Tree } from '../../../engine/simulate/life/tree/record';
import { skeletonOf } from '../../../makers/life/flora/axes';
import { deadTreesOf } from '../../../engine/simulate/life/tree/dead';
import { CELL, cover, handOverM, readyTrees, treesIn, treeTally } from '../../../engine/simulate/life/tree/sown';
export { cover, handOverM } from '../../../engine/simulate/life/tree/sown';

const BANDS = [
  { from: 0, to: 4, cellM: 32 },
  { from: 4, to: 8, cellM: 65 },
  { from: 8, to: 14, cellM: CELL },
  { from: 14, to: 20, cellM: CELL },
  { from: 20, to: 28, cellM: CELL },
  { from: 28, to: 60, cellM: CELL },
] as const;
const LOGS = 2;

export function treeOf(n: number, place: Item<Tree>['place'], stem: Stem, look?: Turn): Item<Tree, Part> {
  const t = grownFor(stem, undefined, false);
  return treeAt(n, place, { species: stem.S.name, stand: t.variant, g: 10, as: t.E, ...look?.bare && { bare: look.bare } }, t.size, (stem.id >>> 7 & 255) / 255, Math.round(8 * (look?.autumn ?? 0)));
}

const FIRM_M = 0.025, HIGH_M = 6;
function firm(key: FormKey) {
  const { K } = formOf(key), c: number[] = [], put = (a: readonly number[], b: readonly number[], ra: number, rb: number) => { if (Math.max(ra, rb) > FIRM_M && Math.min(a[2]!, b[2]!) < HIGH_M) c.push(...a, ...b, Math.max(ra, 0.005), Math.max(rb, 0.005)); };
  K.P.forEach((p, i) => { const u = K.up[i]!; if (u >= 0 && K.r[i]! > 0 && K.r[u]! > 0) put(K.P[u]!, p, K.r[u]!, K.r[i]!); });
  for (const t of K.roots) for (let i = 1; i < t.p.length; i++) put(t.p[i - 1]!, t.p[i]!, t.r[i - 1]!, t.r[i]!);
  return { p: new Float32Array(0), f: new Uint32Array(0), cones: Float32Array.from(c) };
}
const UPRIGHT = [0, 0, 0, 1] as const;
function* sow(ctx: PlaceContext<{ amount: number; sorts: string }>, cell: Cell): Iterable<Item<Tree, Part> | undefined> {
  const body = ctx.body, band = BANDS[cell.layer ?? 0]!;
  if (!body || beforeLandPlants(body.land)) return;
  const known = (id: string) => {
    const tree = speciesOf(id);
    if (!tree.ok) noteFault(`No tree '${tree.error.id}'. Leaving it out.`);
    return tree.ok;
  };
  let k = 0;
  yield* readyTrees(ctx, cell, band.from >= 20, band.from);
  for (const t of treesIn(ctx, cell, band.from >= 20, band.from, band.to)) if (t.tallM >= band.from && t.tallM < band.to && known(t.form.species)) { yield treeAt(k++, { frame: cell.frame, offset: [t.at[0], t.at[1], t.at[2]], turn: standing(t.up, t.turn) }, t.form, t.size, t.own, t.turned, t.open, ctx.whole); yield undefined; }
  const place = body.land?.place;
  if (cell.layer !== LOGS || !place && !grows(body.land)) return;
  const made = madeCell(body, cell) ?? grownCell(body, cell, ctx.fields), grown = made?.grown ?? (place && grownAt(place.maker)); if (!grown) return;
  if (made?.grown && made.grown.of.causes.deep(made.grown.face, ...made.box)) return;
  if (made?.grown) yield* made.grown.ready(made.box);
  if (made) for (const g of grown.logs(...made.box)) {
    const p = made.there(g.x, g.y, g.z);
    if (made.uv(p) && known(g.species) && (made.grown || Math.hypot(g.x, g.y) < made.wholeM)) {
      const place: Item<Tree>['place'] = { frame: cell.frame, offset: [...p], turn: standingOver(body, unit([...p]), made.heading + g.turn) };
      yield treeAt(k++, place, { species: g.species, stand: 0, g: 10, log: g.log }, 1, 0.5, 0, ctx.forContact ? undefined : grown.open?.(g.x, g.y));
    }
  }
}
export const tree = worldKind({
  id: 'tree',
  matter: [],
  under: ['body'],
  wanted: s => s.spheres.some(x => plantGround(x.land) || !!deadTreesOf(x.land) || x.land?.place && (isLiving(x.land.place.maker) || hasBank(x.land.place.maker) || x.land.place.alien)) ? {} : null,
  settings: { amount: { default: 1, range: [0, 1], help: 'Share of the trees that the climate would bear.' }, sorts: { default: 'oak', choices: ['oak', 'all', 'river'], help: 'Oaks alone; every tree where the place suits it; or the trees of a river bank.' } },
  place: {
    layers: BANDS.map(b => ({ cellM: b.cellM, reachM: handOverM(b.to), early: onRecordedPlace, local: 'climate' as const })),
    items: (ctx, cell) => unrested(sow(ctx, cell)),
    steps: sow,
    tally: (ctx, cell) => {
      const band = BANDS[cell.layer ?? 0]!;
      return treeTally(ctx, cell, band.from >= 20, band.from, band.to);
    },
  },
  refine: (item, parts) => treeAt(item.n, item.place, item.data.form, item.data.size, item.data.own, item.data.turned, item.data.open, false, parts as ReturnType<typeof partsOf>),
  rangeM: t => [0, t.seenM],
  reachM: item => item.data.reachM,
  heightM: t => t.tallM,
  grows: { of: t => t.form.log ? null : { from: t.form, size: t.size, turn: UPRIGHT }, grow: (k: FormKey) => skeletonOf(grownOf(k)) },
  mean: t => ({ halfM: [0.85 * t.size * t.crown[0], 0.85 * t.size * t.crown[0], 0.5 * t.size * (t.crown[2] - t.crown[1])], at: [0, 0, 0.5 * t.size * (t.crown[1] + t.crown[2])], material: matterIn(t.form, t.turned).leaf, filled: 0.8 }),
  ...treeLevels, distributed: true,
  row: { fixed: { crown: 'vec3f', thick: 'f32', size: 'f32', own: 'f32', seen: 'f32', log: 'f32', open: 'f32', silica: 'f32', veins: 'vec3f', bark: 'vec3f', leaf: 'material', twig: 'material', ridge: 'material', furrow: 'material', crust: 'material', moss: 'material', tip: 'material' } },
  fixed: (t: Tree) => ({ crown: t.crown, thick: t.thickM, size: t.size, own: t.own, seen: t.seenM, log: Number(!!t.form.log), open: t.open ?? 1, silica: t.form.weathered?.silicaM ?? 0, veins: veinsOf(t.form.species, t.turned), bark: barkMeans(t.form.species, t.form.weathered), ...matterIn(t.form, t.turned) }),
  piece: { row: { fixed: { number: 'u32' } }, values: (p: Part) => ({ number: p.number }) },
  solid: { estimateMs: 400, keep: 'tree-1', stuff: () => 'oak bark', of: (t: Tree) => t.form, faces: firm },
  fields: { reads: ['land.relief', 'water.level', 'climate', 'cover'], owns: [cover] },
});
