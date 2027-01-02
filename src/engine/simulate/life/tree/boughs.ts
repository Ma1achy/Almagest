import * as det from '../../../../core/math/det';
import type { Made } from '../../../../makers/shared/records/things';
import { boughsOf, flareAt, type Skel, type Species } from '../../../../makers/life/flora/grow';
import { FLAT } from '../../../../makers/life/flora/leaf';
import { packNormal } from '../../../../core/math/geometry/normal';
import { Rand, type Vector3, add, scale, sub, unit } from '../../../../makers/life/flora/kit';
import { packHalf2 } from '../../../../core/memory/f16';
import { branchShare } from './bark';
import { LIMB_SIDES } from './spray.twin';
import { blossomOf, markSize, sprayLight, sprayShare, SPRAY_STEPS, spraySizes, type SpraySize } from './sprays';
import { placesOn } from '../../surface/bunches';
import { formOf, lying, placedSpecies, placeOf, speciesShares, standingLeaves, type FormKey } from './form';

// source: OURS, a crown by as many of its marks as its coarsest spray has room for, and its stems and limbs in straight pieces
export const MARKS = 2048, LIMBS = 160, SIDES = LIMB_SIDES;
export const BOUGH_HEAD = 14 + 3 * SPRAY_STEPS.length, MARK_WORDS = 4, LIMB_WORDS = 10;
// source: OURS, a tree of fewer leaves than this, such as a palm, grows at once and has leaves larger than a spray: it is never told by marks
const FEW = 512;
// source: OURS, the step of leaves whose every leaf and leaflet still lies as it grew
const HUNG = 6;
// source: ESTIMATE, a spray is never as thin as a stalk nor wider than long
const SLIMMEST = 6, BROADEST = 1.6;
// source: OURS, as many places on the leaves as a tree of 2,400 sprays needs for each to have its own, and how far about its place a spray may lie, in lengths of a shoot
const LAID = 4096, SPREAD = 0.3;
// source: OURS, more than any step of sprays or limbs asks for, so that each step draws its own number
const LOWEST = 1 / 8, LONGEST = 0.04, MOST_CORNERS = 3 << 20;

// source: OURS, a mark on a blossom or a fruit tells how open it lies by so much more
const TIP = 2;
// source: makers/life/flora/growth/leaf.ts thinnedShoot(), how wide a head of blossom, a fruit or a thorn stands
function headM({ species }: FormKey): number {
  const extra = placedSpecies(species).shoot.extra;
  return extra ? FLAT.has(extra.kind) ? 2 * extra.size : extra.size : 0;
}
interface Mark { readonly at: Vector3; readonly axis: Vector3; readonly faces: Vector3; readonly open: number; readonly tip?: boolean }
interface Crown { readonly K: Skel; readonly marks: readonly Mark[]; readonly spreadM: number; readonly hangM: number; readonly leafM2: number; readonly longM: number; readonly grown: boolean; readonly sizes: readonly SpraySize[]}
function laid(key: FormKey, { K, marks, spreadM, hangM, leafM2, longM, grown, sizes }: Crown, fine: number, limbs: readonly Limb[]): Made {
  const words = new Uint32Array(BOUGH_HEAD + MARK_WORDS * marks.length + LIMB_WORDS * limbs.length), floats = new Float32Array(words.buffer), { wood, extra } = key.bare || key.log ? { wood: 0, extra: 0 } : speciesShares(key.species);
  words.set([marks.length, limbs.length]);
  // source: OURS, the branches that are too fine for a limb stand among the leaves, as much as they cover
  const all = 1 + fine, twigs = (wood + fine) / all;
  floats.set([spreadM, hangM, leafM2 * all, K.R, K.base, K.H, twigs, extra ? (1 - twigs) * (blossomOf(key.species) ?? extra / (1 - wood)) : 0, ...sizes.flat(), ...(grown ? sprayLight(key.species) : SPRAY_STEPS.map(() => 1)), headM(key), longM, sprayShare(key.species), Number(grown)], 2);
  marks.forEach(({ at, axis, faces, open, tip }, i) => { words.set([packHalf2(at[0], at[1]), packHalf2(at[2], open + (tip ? TIP : 0)), packNormal(axis), packNormal(faces)], BOUGH_HEAD + MARK_WORDS * i); });
  limbs.forEach((l, i) => { const o = BOUGH_HEAD + MARK_WORDS * marks.length + LIMB_WORDS * i; floats.set([...l.from, l.fromM, ...l.to, l.toM], o); words.set([packNormal(l.leaves), packNormal(l.arrives)], o + 8); });
  return { index: new Uint32Array(0), words, corners: MOST_CORNERS };
}
const UPWARD: Vector3 = [0, 0, 1], EVEN = SPRAY_STEPS.map((): SpraySize => [1, 1]);
const branches = (key: FormKey) => key.bare || key.log ? 0 : branchShare(key.species);
export function boughs(key: FormKey, measured = true): Made {
  const S = placedSpecies(key.species), E = placeOf(key), { K, marks, spreadM, hangM, leafM2 } = key.log ? { K: lying(key.log), marks: [], spreadM: 0, hangM: 0, leafM2: 0 } : boughsOf(S, E), R = new Rand(E.seed * 31 + 5);
  if (marks.length > 0 && marks.length < FEW) return sprays(key, measured);
  const open = (p: Readonly<Vector3>) => { const t = Math.min(1, Math.max(0, (p[2] - K.base) / Math.max(0.1, K.H - K.base))), out = det.hypot(p[0], p[1]) / (K.R * Math.max(0.2, S.profile(t))); return Math.min(1, Math.max(out, 0.9 * t)); };
  // source: MEASURED on birch, willow, oak, beech and hawthorn (1 January 2027), few limbs reach down into the lowest eighth of a crown, and it has some half of the leaves that its marks ask for
  const reached = (z: number) => Math.min(1, 0.3 + 0.7 * Math.max(0, z - K.base) / (LOWEST * Math.max(0.1, K.H - K.base)));
  const shown = marks.filter(p => R.u() < (0.25 + 0.75 * open(p)) * reached(p[2]));
  for (let i = 0; i < Math.min(MARKS, shown.length); i++) { const j = i + Math.floor(R.u() * (shown.length - i)), was = shown[i]!; shown[i] = shown[j]!; shown[j] = was; }
  return laid(key, { K, marks: shown.slice(0, MARKS).map(at => ({ at, axis: UPWARD, faces: UPWARD, open: open(at) })), spreadM, hangM, leafM2, longM: 0, grown: false, sizes: measured ? SPRAY_STEPS.map(() => markSize(key.species)) : EVEN }, branches(key), limbsOf(S, K, key.log ? 0 : LONGEST * K.H));
}
export function sprays(key: FormKey, measured = true): Made {
  if (key.log) return boughs(key, measured);
  // source: OURS, a leaf longer than the shoot that bears it, such as the frond of a palm, is a twig of its own, and a spray there goes the way of its leaflets
  const { S, K } = formOf(key), { leaf, shoot } = S, blades = leaf.L > shoot.len, { places, areaM2 } = placesOn(standingLeaves(key, HUNG), LAID, blades);
  // source: OURS, a spray is as slender as what it stands for: a shoot with its leaves to both sides, a leaflet, or a leaf
  const longM = blades ? leaf.shape === 'feather' ? leaf.W / 2 : leaf.L : Math.max(shoot.len, S.strands ?? 0), wideM = blades ? leaf.shape === 'feather' ? leaf.deep ?? longM / SLIMMEST : leaf.W : 1.4 * leaf.L;
  // source: makers/life/flora/growth/grow.ts hang(), the shoots of a strand stand out from it to all sides, and the strand itself hangs
  // source: OURS, a spray lies no further from its place than the next place along the blade, or it would leave a leaf that bends
  const slender = Math.min(SLIMMEST, Math.max(BROADEST, longM / wideM)), apartM = Math.sqrt(2 * slender * areaM2 / LAID);
  return laid(key, { K, marks: S.strands ? places.map(one => ({ ...one, axis: unit(add(scale(one.axis, 0.3), [0, 0, -1])) })) : places, spreadM: Math.min(SPREAD * longM, apartM), hangM: slender, leafM2: areaM2, longM, grown: true, sizes: measured ? spraySizes(key.species, placeOf(key).age) : EVEN }, branches(key), limbsOf(S, K, LONGEST * K.H));
}

interface Limb { readonly main: boolean; readonly from: Vector3; readonly fromM: number; readonly to: Vector3; readonly toM: number; readonly leaves: Vector3; readonly arrives: Vector3 }
// source: Cauchy, an outline of few corners shows its length over pi as its width, so it is drawn as much larger as it is shorter than a round one
const ROUND = Math.PI / (SIDES * det.sin(Math.PI / SIDES));
// source: OURS, rings so many diameters above the ground, for the foot widens within one
const FOOT = [0.15, 0.4, 0.9] as const;
function footed(S: Species, K: Skel, limbs: readonly Limb[]): Limb[] {
  const wide = (r: number, z: number, main: boolean) => r * ROUND * (main ? flareAt(S, K, Math.max(0, z) / Math.max(0.01, K.D)) : 1);
  return limbs.flatMap(({ main, ...l }) => {
    const rings = main ? FOOT.map(d => d * K.D).filter(z => z > l.from[2] + 0.01 && z < l.to[2] - 0.01) : [], at = [0, ...rings.map(z => (z - l.from[2]) / (l.to[2] - l.from[2])), 1];
    const point = (t: number) => [0, 1, 2].map(k => l.from[k]! + t * (l.to[k]! - l.from[k]!)) as Vector3, along = unit(sub(l.to, l.from));
    return at.slice(1).map((t, i): Limb => { const s = at[i]!, a = point(s), b = point(t); return { main, from: a, fromM: wide(l.fromM + s * (l.toM - l.fromM), a[2], main), to: b, toM: wide(l.fromM + t * (l.toM - l.fromM), b[2], main), leaves: s ? along : l.leaves, arrives: t < 1 ? along : l.arrives }; });
  });
}
// source: OURS, a root that stands above the ground as a stilt is a limb in this many pieces
const STILT = 4, STANDS_M = 0.3;
function stilted({ p, r }: Skel['roots'][number]): Limb[] {
  if (!p.some(([, , z]) => z > STANDS_M)) return [];
  const at = Array.from({ length: Math.min(STILT, p.length - 1) + 1 }, (_, i) => Math.round(i * (p.length - 1) / Math.min(STILT, p.length - 1)));
  const ways = at.slice(1).map((to, i) => unit(sub(p[to]!, p[at[i]!]!)));
  return ways.map((way, i): Limb => ({ main: true, from: p[at[i]!]!, fromM: r[at[i]!]! * ROUND, to: p[at[i + 1]!]!, toM: r[at[i + 1]!]! * ROUND, leaves: i ? unit(add(ways[i - 1]!, way)) : way, arrives: i + 1 < ways.length ? unit(add(way, ways[i + 1]!)) : way }));
}
function limbsOf(S: Species, K: Skel, longestM: number): Limb[] {
  const longest = (longestM: number) => { const all = limbsIn(S, K, longestM); return { longestM, all, main: all.filter(l => l.main).length }; };
  let told = longest(longestM);
  // source: OURS, a bush of many stems has each of them in longer pieces, so that its stems fill no more than two thirds of the limbs
  for (let round = 0; round < 6 && told.main > 2 / 3 * LIMBS; round++) told = longest(1.5 * told.longestM);
  return told.all.sort((a, b) => Number(b.main) - Number(a.main) || b.fromM - a.fromM).slice(0, LIMBS);
}
function limbsIn(S: Species, K: Skel, longestM: number): Limb[] {
  const pieces: { from: number; to: number }[] = [], length = new Float64Array(K.n), from = new Int32Array(K.n), ends = new Uint8Array(K.n).fill(1), first = new Int32Array(K.n), most = new Float64Array(K.n), grown = K.r[0]! > 0;
  // source: OURS, where a stem forks the thickest goes on and the others begin anew, or the foot would be drawn once for each
  const goesOn = new Int32Array(K.n).fill(-1);
  for (let i = 1; i < K.n; i++) { const u = K.up[i]!; if (u < 0 || K.ord[i]! > 1 || K.ord[u] !== K.ord[i]) continue; ends[u] = 0; if (goesOn[u]! < 0 || K.r[i]! > K.r[goesOn[u]!]!) goesOn[u] = i; }
  // source: Leonardo's rule as in thickening(), a limb by its share of what the foot carries; it narrows to a fifth at its end
  const limbs = K.up.filter((u, i) => u >= 0 && K.ord[i] === 1 && K.ord[u] === 0).length, limbM = 0.5 * K.D * Math.min(0.6, det.pow(Math.max(1, limbs), (-1 / 2.4)));
  for (let i = 0; i < K.n; i++) most[i] = Math.max(0.1, K.ord[i] === 0 ? K.H : K.R);
  const run = new Float64Array(K.n), thick = (i: number) => grown ? Math.max(0, K.r[i]!) : K.ord[i] === 0 ? 0.5 * K.D * (1 - 0.8 * Math.min(1, Math.max(0, K.P[i]![2]) / K.H)) : limbM * (1 - 0.8 * Math.min(1, run[i]! / most[i]!));
  for (let i = 1; i < K.n; i++) {
    const u = K.up[i]!;
    if (u < 0 || K.ord[i]! > 1 || K.r[i]! < 0) { from[i] = i; continue; }
    const starts = goesOn[u] !== i, piece = det.hypot(...sub(K.P[i]!, K.P[u]!));
    run[i] = (starts ? 0 : run[u]!) + piece;
    from[i] = starts || length[u]! >= longestM ? u : from[u] || u;
    // source: OURS, a limb leaves its trunk as thick as the limb is and not as the trunk
    first[i] = starts ? i : from[i] === u ? u : first[u]!;
    length[i] = (from[i] === u ? 0 : length[u]!) + piece;
    if (length[i]! >= longestM || ends[i]) pieces.push({ from: from[i]!, to: i });
  }
  // source: OURS, two pieces of one limb meet in one ring, across the mean of their ways
  const way = ({ from: a, to: b }: { readonly from: number; readonly to: number }) => unit(sub(K.P[b]!, K.P[a]!)), next = new Map<number, Vector3>(), before = new Map<number, Vector3>();
  for (const one of pieces) { before.set(one.to, way(one)); if (K.ord[one.from] === K.ord[one.to]) next.set(one.from, way(one)); }
  const meets = (own: Vector3, other: Vector3 | undefined) => other ? unit(add(own, other)) : own;
  const out = pieces.map((one): Limb => { const own = way(one); return { main: K.ord[one.to] === 0, from: K.P[one.from]!, fromM: thick(first[one.to]!), to: K.P[one.to]!, toM: thick(one.to), leaves: K.ord[one.from] === K.ord[one.to] ? meets(own, before.get(one.from)) : own, arrives: meets(own, next.get(one.to)) }; });
  return [...footed(S, K, out), ...K.roots.flatMap(stilted)];
}
