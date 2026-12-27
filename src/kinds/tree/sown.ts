/** Which tree stands where, for the trees near by and for the far wood alike: the same tree, whichever of the two shows it. */
import type { Cell, PlaceContext, Tally } from '../../engine/kind';
import type { OwnerOf } from '../../engine/fields/index';
import type { V3 } from '../../core/matter/types';
import { grownCell, madeCell, madeShare } from '../../engine/things/made-land';
import { inCell } from '../../engine/place';
import { cellLevel } from '../../engine/things/strewn';
import type { Box } from '../../makers/flora/sites/box';
import { cellMiddle } from '../../engine/place';
import { canopyOf } from '../../makers/flora/sites/wood/canopy';
import { sharedForm } from '../../makers/flora/places/place';
import { sizeAt } from '../../makers/flora/grow';
import { noise, smooth } from '../../makers/flora/kit';
import { grownAt } from '../../makers/flora/sites/all';
import type { Grown } from '../../makers/flora/sites/places';
import { sharedForms } from '../../makers/flora/sites/wood';
import { SPECIES, suits, type SpeciesId } from '../../makers/flora/species';
import { INVENTED, TREES } from '../../makers/flora/trees/all';
import { wetness } from '../../makers/flora/wet';
import { alienTrees } from '../../makers/alien/life/stems';
import { isAlien } from '../../makers/ground/makers';
import { faceOf } from '../../core/math/cube';
import { STANDS, type FormKey } from './form';

/** Width of a cell of the lattice, m, and the room a tree has in a closed wood, m. */
export const CELL = 130, ROOM = 13;
/** Where a cell asks for water: rivers are narrow. */
const ROUND = Array.from({ length: 81 }, (_, i) => [(i % 9 + 0.5) / 9, (Math.floor(i / 9) + 0.5) / 9] as const);
/** Height of a grown form, m, without the chance in it: nothing need be grown to know it. */
export function tallOf(k: FormKey): number {
  if (k.log) return 2 * k.log.r;
  const S = TREES[k.species]!, E = k.as ?? STANDS[k.stand]!;
  return S.H * sizeAt(E.age).h * (1 + 0.22 * E.crowd * (S.form === 'crown' ? 1 : 0.3)) * (k.g / 10) ** -0.33;
}
/** From this many heights on a tree is part of the far wood; over the last quarter of the way there its blades go over one by one. */
export const HAND = 10;
export const handOverM = (heightM: number): number => HAND * heightM;

/** Forms that trees share, for the far wood: those of the engine's own woods, or a living place's trees or bushes. */
export interface FarSet { species: string; style: 'own' | 'tree' | 'bush'; g: number; browse?: number }
export const formsOf = (s: FarSet): FormKey[] => s.style === 'own' ? STANDS.map((_, stand) => ({ species: s.species, stand, g: s.g })) : sharedForms(TREES[s.species]!, s.style === 'bush', s.browse).map((as, i) => ({ species: s.species, stand: i % 3, g: s.g, as }));
/** A tree where it stands. `at`: its foot in the body's frame, m; `turn`: about `up`. `far`: its place in `set`'s forms. */
export interface Standing { at: V3; up: V3; turn: number; form: FormKey; size: number; own: number; turned: number; bare: number; tallM: number; set: FarSet; far: number; /** On a piece of land that floats. */ afloat?: true; /** Share of the sky left open at its foot (Living `open`). */ open?: number }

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

/** The species that suits a year best, and how well. */
const best = (year: Parameters<typeof suits>[1]) => (Object.keys(SPECIES) as SpeciesId[]).map(id => ({ id, fit: suits(SPECIES[id].niche, year) })).reduce((a, b) => b.fit > a.fit ? b : a);
/** How closely trees stand at a place: as the climate bears, in woods and clearings some 100 to 200 m wide. */
export const cover: OwnerOf = { id: 'tree', field: 'cover', reads: ['climate', 'water.level'], value: (p, fields) => {
  if (fields.at('water.level', p) !== null) return { share: 0, heightM: 0, light: 1 };
  const { id, fit } = best(fields.at('climate', p)), at = (m: number, seed: number) => noise(p.dir[0] * p.radiusM / m, p.dir[1] * p.radiusM / m, p.dir[2] * p.radiusM / m, seed);
  const share = 0.95 * fit * smooth(-0.7, 0.5, at(500, 811) + 0.5 * at(170, 812));
  return { share, heightM: 0.9 * SPECIES[id].H * Math.sqrt(share), light: 1 - 0.93 * share };
} };


type Sowing = { amount: number; sorts: string };
/** All trees whose foot is in a cell, in an order that does not change. Cells of any width give the same ones. `large`: without the young ones, for where they would not be seen under the others. */
/** source: sharedForm() gives bushes age 0.8, zero crowd and at most 1.25 times their shared height. */
const bushFromM = (large: boolean, fromM: number, gravity: number) => large ? Math.min(fromM, 20) / (1.25 * (Math.max(1, Math.round(gravity / 0.981)) / 10) ** -0.33) : 0;
export function* readyTrees(ctx: PlaceContext<Sowing>, cell: Cell, large = false, fromM = 0, within?: Box): Generator<undefined, void> {
  const body = ctx.body;
  if (!body) return;
  const made = madeCell(body, cell) ?? grownCell(body, cell, ctx.fields);
  if (made?.grown) yield* made.grown.ready(within ?? made.box, { large, minimumBushM: bushFromM(large, fromM, body.gravity), shade: !large });
}
const LOOKS = 4;
export function* treeTally(ctx: PlaceContext<Sowing>, cell: Cell, fromM = 0, toM = Infinity): Generator<undefined, Tally | null> {
  const body = ctx.body;
  if (!body) return null;
  const made = madeCell(body, cell) ?? grownCell(body, cell, ctx.fields), sorts = new Map<string, { count: number; tallM: number }>();
  const add = (species: string, tallM: number, count: number) => {
    if (!(count > 0 && tallM >= fromM && tallM < toM)) return;
    const s = sorts.get(species) ?? { count: 0, tallM: 0 };
    sorts.set(species, { count: s.count + count, tallM: s.tallM + count * tallM });
  };
  const looks = Array.from({ length: LOOKS * LOOKS }, (_, i) => [(i % LOOKS + 0.5) / LOOKS, (Math.floor(i / LOOKS) + 0.5) / LOOKS] as const);
  if (made?.grown) {
    const ground = made.grown, { of, face } = ground, [x0, y0, x1, y1] = made.box, square = (x1 - x0) * (y1 - y0) / looks.length, g = Math.max(1, Math.round(body.gravity / 0.981));
    yield* of.causes.ready(face, ...made.box);
    for (const [u, v] of looks) {
      yield;
      const x = x0 + u * (x1 - x0), y = y0 + v * (y1 - y0), h = of.causes.at(face, x, y);
      if (h.bank < 0 || ground.base(x, y) < 0 || ground.deep(x, y) > 0) continue;
      const open = of.open(h) * (1 - of.claimed(face, x, y, h));
      if (!open) continue;
      for (const part of of.steps(face, x, y, h)) {
        const company = canopyOf(part.step, ground);
        for (const tree of company.trees) {
          const form = sharedForm({ ...tree, id: 0, crowd: company.crowd, bush: false, T: h.T, wet: h.wet }, 1, {});
          add(tree.S.name, tallOf({ species: tree.S.name, stand: form.v, g, as: form.E }) * form.f, tree.perHa * part.share * square * of.causes.crowds(face, x, y) * open / 1e4);
        }
      }
    }
  } else if (made) return null;
  else {
    // source: `lattice`: one tree a square of ROOM a side, where a number falls below the share of cover.
    const squares = 2 * cellMiddle(cell, body.radiusM).reachM ** 2 / ROOM ** 2 / looks.length, g = Math.max(1, Math.round(body.gravity / 9.81 * 10));
    for (const [u, v] of looks) {
      yield;
      const here = { body: body.id, dir: inCell(cell, u, v), radiusM: body.radiusM };
      if (ctx.fields.at('water.level', here) !== null) continue;
      const species = best(ctx.fields.at('climate', here)).id;
      add(species, tallOf({ species, stand: 1, g }), ctx.fields.at('cover', here).share * ctx.settings.amount * squares);
    }
  }
  const all = [...sorts].sort((a, b) => b[1].count - a[1].count || (a[0] < b[0] ? -1 : 1)), count = all.reduce((n, [, s]) => n + s.count, 0);
  return count ? { count, what: all[0]![0], tallM: all.reduce((m, [, s]) => m + s.tallM, 0) / count } : null;
}
/** Farther from the middle of its place no stem is large enough in a picture for the sky at its foot to be worked out, m. */
const SHADED_M = 250;
export function* treesIn(ctx: PlaceContext<Sowing>, cell: Cell, large = false, fromM = 0, toM = Infinity, within?: Box): Iterable<Standing> {
  const body = ctx.body;
  if (!body) return;
  // A place made by hand has its own trees, each grown as its maker says.
  const made = madeCell(body, cell) ?? grownCell(body, cell, ctx.fields), madeShareAt = madeShare(body), R = body.radiusM;
  const g = Math.max(1, Math.round(body.gravity / 0.981));
  const minimumBushM = bushFromM(large, fromM, body.gravity);
  const maker = made?.maker, stems: Iterable<Grown & { up?: V3 }> = !made || !maker ? [] : made.grown ? made.grown.trees(...within ?? made.box, large, minimumBushM, (species, t) => {
    const heightM = tallOf({ species, g, as: t.E, stand: t.variant }) * t.size;
    return heightM >= fromM && heightM < toM;
  }) : grownAt(maker) ? grownAt(maker)!.trees(...made.box, large) : isAlien(maker) && body.land?.place?.alien ? alienTrees(body.land.place.alien, R, ...made.box) : [];
  const grown = made?.grown ?? (maker && grownAt(maker));
  // On a world that nobody drew a place has no middle: there the small ones that stand among the others are shaded, whose cells know the young trees too.
  const shaded = (t: { x: number; y: number }) => grown && grown.open && (made?.grown ? !large : Math.hypot(t.x, t.y) < SHADED_M);
  if (made) for (const t of stems) {
    const p = made.there(t.x, t.y, t.z), l = Math.hypot(...p), up = p.map(x => x / l) as unknown as V3;
    if (!made.uv(p) || madeShareAt(up) < 0.5) continue;
    const r = !t.up && Math.hypot(t.x, t.y) > made.wholeM ? R + ctx.fields.at('land.height', { body: body.id, dir: up, radiusM: R }) - 0.05 : l, bare = t.look?.bare ?? 0, gees = isAlien(made.maker) || made.grown ? g : 10, form: FormKey = { species: t.stem.S.name, stand: t.variant, g: gees, as: t.E, ...bare && { bare } };
    const q = t.up && made.there(t.x + t.up[0], t.y + t.up[1], t.z + t.up[2]);
    yield { at: [up[0] * r, up[1] * r, up[2] * r], up: q ? [q[0] - p[0], q[1] - p[1], q[2] - p[2]] : up, turn: made.heading + t.turn, form, size: t.size, own: (t.stem.id >>> 7 & 255) / 255, turned: Math.round(8 * (t.look?.autumn ?? 0)), bare, tallM: tallOf(form) * t.size, set: { species: t.stem.S.name, style: t.stem.bush ? 'bush' : 'tree', g: gees }, far: t.far, ...t.up && { afloat: true as const }, ...shaded(t) && { open: grown!.open!(t.x, t.y) } };
  }
  if (made?.grown) return;
  // The lattice has cells of its own: those over a smaller cell, or in a larger one.
  const level = cellLevel(R, CELL), up = cell.level - level, [face, i0, j0] = cell.at, wide = 2 ** Math.max(0, -up);
  for (let b = 0; b < wide; b++) for (let a = 0; a < wide; a++) {
    const own: Cell = { frame: cell.frame, level, layer: 0, at: up > 0 ? [face, Math.floor(i0 / 2 ** up), Math.floor(j0 / 2 ** up)] : [face, i0 * wide + a, j0 * wide + b] };
    yield* lattice(ctx, own, up > 0 ? dir => { const f = faceOf([...dir]), n = 2 ** cell.level; return f.face === face && Math.floor((f.u + 1) / 2 * n) === i0 && Math.floor((f.v + 1) / 2 * n) === j0; } : () => true, madeShareAt);
  }
}
/** One tree a square of the lattice, with room for a closed wood. */
function* lattice(ctx: PlaceContext<Sowing>, cell: Cell, mine: (dir: V3) => boolean, madeShareAt: (dir: V3) => number): Iterable<Standing> {
  const body = ctx.body!, chance = ctx.chanceIn(cell), n = Math.max(1, Math.round(CELL / ROOM)), g = Math.max(1, Math.round(body.gravity / 9.81 * 10));
  let water: number | null | undefined;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, dir = inCell(cell, (i + 0.15 + 0.7 * chance(k, 1)) / n, (j + 0.15 + 0.7 * chance(k, 2)) / n);
    if (!mine(dir) || madeShareAt(dir) >= 0.5) continue;
    const here = { body: body.id, dir, radiusM: body.radiusM }, { share } = ctx.fields.at('cover', here);
    if (chance(k, 0) >= share * ctx.settings.amount || ctx.fields.at('water.level', here) !== null) continue;
    let species: string = best(ctx.fields.at('climate', here)).id;
    if (ctx.settings.sorts !== 'oak') {
      const year = ctx.fields.at('climate', here), mean = (f: (m: (typeof year)[number]) => number) => year.reduce((a, m) => a + f(m), 0) / year.length, z = ctx.fields.at('land.height', here);
      if (water === undefined) { water = null; for (const [u, v] of ROUND) { const l = ctx.fields.at('water.level', { ...here, dir: inCell(cell, u, v) }); if (l !== null) water = Math.max(l, water ?? -Infinity); } }
      const sort = sortAt(ctx.settings.sorts, (m, seed) => noise(dir[0] * body.radiusM / m, dir[1] * body.radiusM / m, dir[2] * body.radiusM / m, seed), mean(m => m.kelvin), wetness(mean(m => m.kelvin), mean(m => m.rainMm), water === null ? 1e9 : Math.max(0, z - water)), chance(k, 8));
      if (!sort) continue;
      species = sort;
    }
    // Broad with room about it, narrow and of any age among others.
    const r = body.radiusM + ctx.fields.at('land.height', here) - 0.05, stand = chance(k, 3) > 1.6 * share ? 0 : 1 + Math.floor((STANDS.length - 1) * chance(k, 7)), form: FormKey = { species, stand, g }, size = 0.85 + 0.3 * chance(k, 5);
    yield { at: [dir[0] * r, dir[1] * r, dir[2] * r], up: dir, turn: 2 * Math.PI * chance(k, 4), form, size, own: chance(k, 6), turned: 0, bare: 0, tallM: tallOf(form) * size, set: { species, style: 'own', g }, far: stand };
  }
}
