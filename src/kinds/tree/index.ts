/**
 * Trees, grown by rule from their species, age and room (src/flora/grow.ts). One tree is one thing of three meshes: its wood, its leaves in bunches, and a far crown
 * that takes the bunches' place beyond some 70 m. At ten times its height it goes over into the far wood (../far-wood). All trees of a species share a few grown forms; each has its own size, way round and tone. It owns the field `cover`.
 */
import { kind, type Item, type Made, type PieceGroup } from '../../engine/kind';
import { NONE, materialRow, type MaterialRow, type V3 } from '../../engine/matter/types';
import { TURNED } from '../../engine/matter/growing';
import { season } from '../../engine/matter/pigment';
import { leafMix, paintMix, type Mixed } from '../../engine/matter/wild';
import { isWild } from '../../flora/trees/wild';
import { LEAF_M, substance } from '../../engine/matter/substances';
import { grownCell, madeCell } from '../../engine/made-land';
import { standing } from '../../engine/stand';
import { grownAt } from '../../flora/sites/all';
import { hasBank } from '../../flora/sites/bank';
import { grownFor, type Stem, type Turn } from '../../flora/sites/wood';
import { isLiving } from '../../ground/makers';
import { grows } from '../../photometric/body/land/relief';
import floraWgsl from '../../flora/flora.wgsl?raw';
import varyWgsl from '../../flora/vary.wgsl?raw';
import { FARTHEST, leanIn, numberIn, vary as varied } from '../../flora/vary';
import { TREES, tipPaint } from '../../flora/trees/all';
import { crown, formOf, leaves, nameOf, timber, type FormKey } from './form';
import { CELL, cover, handOverM, tallOf, treesIn } from './sown';
import treeWgsl from './tree.wgsl?raw';
export { cover, handOverM } from './sown';

/** `size`: over the grown form's; `own`: 0 to 1. `crown`: of the form, its radius and the heights where it begins and ends; `thickM`: half the trunk; for the farthest level. */
export interface Tree { form: FormKey; /** How far its leaves have turned, in eighths; 0: summer. */ turned?: number; size: number; own: number; /** Its own number and lean (flora/vary.ts `packed`). */ vary?: number; reachM: number; /** As the far wood reckons it (sown.ts `tallOf`). */ tallM: number; /** From here on the far wood shows it. */ seenM: number; crown: V3; thickM: number; /** Share of the sky left open at its foot, by its own crown too; all of it when left out. */ open?: number }
/** The wood, a bunch of leaves, or the far crown: which it is follows from its group's mesh. */
export interface Part { number: number }
const WOOD = 0, LEAVES = 1, CROWN = 2;

/** Trees by height, m: the small ones are placed in small cells near by only, since they go over into the far wood sooner. */
const BANDS = [{ from: 0, to: 4, cellM: 32 }, { from: 4, to: 8, cellM: 65 }, { from: 8, to: 14, cellM: CELL }, { from: 14, to: 20, cellM: CELL }, { from: 20, to: 28, cellM: CELL }, { from: 28, to: 60, cellM: CELL }] as const;
/** The band of the logs, and how far one is seen, in lengths. */
const LOGS = 2, LOG_SEEN = 25;
const of = (id: string, rough: number): MaterialRow => materialRow({ sub: [substance(id), NONE, NONE, NONE], rough });
export interface Matter { leaf: MaterialRow; twig: MaterialRow; ridge: MaterialRow; furrow: MaterialRow; crust: MaterialRow; moss: MaterialRow; tip: MaterialRow }
const MATTER = new Map<string, Matter>([['oak', { leaf: { ...of('oak leaf', 0.35), thickM: LEAF_M }, twig: of('oak bark', 0.5), ridge: of('oak bark', 0.5), furrow: of('oak furrow', 0.6), crust: of('bark crust', 0.5), moss: of('moss', 0.8), tip: of('oak bark', 0.5) }]]);
const mixed = (m: Mixed, rough: number): MaterialRow => materialRow({ sub: [0, 1, 2, 3].map(i => m.ids[i] ? substance(m.ids[i]) : NONE) as never, share: [0, 1, 2, 3].map(i => m.share[i] ?? 0) as never, rough });
/** A species that no list holds is mixed from the ends of what leaves and barks can be (engine/matter/wild.ts). */
function wildMatter(id: string, turned: number): Matter {
  const S = TREES[id]!, { bark: b } = S, leaf = { ...mixed(leafMix(season(S.pigment, S.evergreen ? 0 : turned / 8, S.red ?? 0)), S.gloss ?? 0.45), thickM: LEAF_M }, tip = tipPaint(S), twig = mixed(paintMix(b.top.map((x, i) => 0.6 * x + 0.4 * b.low[i]!) as never), 0.7);
  return { leaf, twig, ridge: mixed(paintMix(b.top), 0.8), furrow: mixed(paintMix(b.low), 0.8), crust: mixed(paintMix(b.odd), 0.8), moss: of('moss', 0.8), tip: tip?.tran ? { ...mixed(paintMix(tip.refl, true), tip.rough), thickM: LEAF_M } : tip ? mixed(paintMix(tip.refl), tip.rough) : twig };
}
export function matterOf(id: string, turned = 0): Matter {
  if (isWild(id)) { const k = `${id},${turned}`; let m = MATTER.get(k); if (!m) MATTER.set(k, m = wildMatter(id, turned)); return m; }
  if (turned && !TREES[id]!.evergreen) {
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
export function treeAt(n: number, place: Item<Tree>['place'], form: FormKey, size: number, own: number, turned = 0, open = 1, vary = 0): Item<Tree, Part> {
  const { form: same, pieces, groups, reachM, crown, thickM } = partsOf(form);
  const tallM = tallOf(form) * size;
  return { n, place, data: { form: same, ...turned && { turned }, ...open < 1 && { open }, ...vary && { vary }, size, own, reachM: reachM * size * (vary ? FARTHEST : 1.02), tallM, seenM: form.log ? LOG_SEEN * form.log.L : handOverM(tallM), crown, thickM }, pieces, groups, size };
}

/** A tree for a stem that somebody has (flora/sites/wood.ts `wood`): the grown form that the far wood shows too. */
export function treeOf(n: number, place: Item<Tree>['place'], stem: Stem, look?: Turn): Item<Tree, Part> {
  const t = grownFor(stem, undefined, false);
  return treeAt(n, place, { species: stem.S.name, stand: t.variant, g: 10, as: t.E, ...look?.bare && { bare: look.bare } }, t.size, (stem.id >>> 7 & 255) / 255, Math.round(8 * (look?.autumn ?? 0)));
}

const MOVED = new WeakMap<object, readonly PieceGroup[]>(), ROUND = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
/** Where the bunches of a tree with a number of its own hang: worked out once, for the few that stand near. */
function moved({ data: t, groups }: Item<Tree, Part>): readonly PieceGroup[] | undefined {
  if (!t.vary || !groups) return groups; let had = MOVED.get(t); if (had) return had;
  const n = numberIn(t.vary), lean = leanIn(t.vary), f = { R: t.crown[0], H: t.crown[2] };
  MOVED.set(t, had = groups.map(g => { if (g.mesh !== LEAVES) return { ...g, reachM: g.reachM * FARTHEST }; const at = varied(g.at, n, f, lean); return { ...g, at, reachM: Math.max(g.reachM, ...ROUND.map(d => { const p = varied([g.at[0] + g.reachM * d[0], g.at[1] + g.reachM * d[1], g.at[2] + g.reachM * d[2]], n, f, lean); return 1.1 * Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]); })) }; }));
  return had;
}

/** Off by at most this, m, from far to near: where the far crown's blades are some 14 pixels wide, and by cost for the near levels. Not measured as lengths. */
const OFF = [0.6, 0.16, 0.08, 0.04, 0.01, 0.004, 0.0012, 0.0003] as const;
export const tree = kind({
  id: 'tree',
  under: ['body'],
  // Where a place made by hand has them, and on every living world that nobody drew.
  wanted: s => s.spheres.some(x => grows(x.land) || x.land?.place && (isLiving(x.land.place.maker) || hasBank(x.land.place.maker) || x.land.place.alien)) ? {} : null,
  settings: { amount: { default: 1, range: [0, 1], help: 'Share of the trees that the climate would bear.' }, sorts: { default: 'oak', choices: ['oak', 'all', 'river'], help: 'Oaks alone; every tree where the place suits it; or the trees of a river bank.' } },
  place: {
    layers: BANDS.map(b => ({ cellM: b.cellM, reachM: handOverM(b.to) })),
    *items(ctx, cell) {
      const body = ctx.body, band = BANDS[cell.layer ?? 0]!;
      if (!body) return;
      let k = 0;
      for (const t of treesIn(ctx, cell, band.from >= 20)) if (t.tallM >= band.from && t.tallM < band.to) yield treeAt(k++, { frame: cell.frame, offset: [t.at[0], t.at[1], t.at[2]], turn: standing(t.up, t.turn) }, t.form, t.size, t.own, t.turned, t.open, t.vary);
      const place = body.land?.place;
      // Logs lie with the trees of the middle band.
      if (cell.layer !== LOGS || !place && !grows(body.land)) return;
      const made = madeCell(body, cell) ?? grownCell(body, cell, ctx.fields), grown = made?.grown ?? (place && grownAt(place.maker)); if (!grown) return;
      if (made) for (const g of grown.logs(...made.box)) {
        const p = made.there(g.x, g.y, g.z), l = Math.hypot(...p);
        if (made.uv(p) && (made.grown || Math.hypot(g.x, g.y) < made.wholeM)) yield treeAt(k++, { frame: cell.frame, offset: [p[0], p[1], p[2]], turn: standing([p[0] / l, p[1] / l, p[2] / l], made.heading + g.turn) }, { species: g.species, stand: 0, g: 10, log: g.log }, 1, 0.5, 0, grown.open?.(g.x, g.y));
      }
    },
  },
  rangeM: t => [0, t.seenM],
  groupsOf: moved,
  reachM: item => item.data.reachM,
  mean: t => ({ halfM: [0.85 * t.size * t.crown[0], 0.85 * t.size * t.crown[0], 0.5 * t.size * (t.crown[2] - t.crown[1])], at: [0, 0, 0.5 * t.size * (t.crown[1] + t.crown[2])], material: matterOf(t.form.species, t.turned).leaf, filled: 0.8 }),
  levels: OFF.map((lengthM, l) => ({
    // The far crown's blades are as wide as the tree allows: on a small one they are small, but never better than the nearest crown's own leaves.
    error: (t: Tree) => ({ lengthM: l < 4 ? Math.max(lengthM * Math.min(1, t.tallM / 20), OFF[4]! * 1.2 ** (4 - l)) : lengthM, light: 0.01 }), bytes: () => l ? 2e6 : 0, ...l < 4 && { whole: true as const },
    ...l ? { needs: { job: `wood${l}` } } : { corners: 24 },
    more: [l < 4 ? { corners: 0 } : { needs: { job: `leaves${l}` } }, l === 0 ? { corners: 240 } : l < 4 ? { needs: { job: `crown${l}` } } : { corners: 0 }],
  })),
  row: { fixed: { crown: 'vec3f', thick: 'f32', size: 'f32', own: 'f32', seen: 'f32', log: 'f32', open: 'f32', vary: 'u32', leaf: 'material', twig: 'material', ridge: 'material', furrow: 'material', crust: 'material', moss: 'material', tip: 'material' } },
  fixed: (t: Tree) => ({ crown: t.crown, thick: t.thickM, size: t.size, own: t.own, seen: t.seenM, log: Number(!!t.form.log), open: t.open ?? 1, vary: t.vary ?? 0, ...matterOf(t.form.species, t.turned) }),
  piece: { row: { fixed: { number: 'u32' } }, values: (p: Part) => ({ number: p.number }) },
  jobs: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].flatMap(l => {
    const job = (make: (k: FormKey, level: number) => Made) => ({ estimateMs: 400, of: (t: Tree) => t.form, run: (k: FormKey) => make(k, l) });
    return [[`wood${l}`, job(timber)], l < 4 ? [`crown${l}`, job(crown)] : [`leaves${l}`, job(leaves)]];
  })),
  fields: { reads: ['land.height', 'water.level', 'climate', 'cover'], owns: [cover] },
  gpu: { wgsl: `${floraWgsl}\n${varyWgsl}\n${treeWgsl}`, sky: true },
});
