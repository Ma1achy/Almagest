import type { Made } from '../../../../makers/shared/records/things';
import { boughsOf } from '../../../../makers/life/flora/grow';
import { packNormal } from '../../../../core/math/geometry/normal';
import { Rand, type Vector3, add, cross, sub, unit } from '../../../../makers/life/flora/kit';
import { packHalf2 } from '../../../../core/memory/f16';
import { branchShare } from './bark';
import { LIMB_SIDES } from './spray.twin';
import { laidOnLeaves, leavesLie, SPRAY_STEPS, spraySizes } from './sprays';
import { drawBunches } from '../../surface/bunches';
import { lying, placedSpecies, placeOf, speciesShares, standingLeaves, type FormKey } from './form';

// source: OURS, a crown by as many of its marks as its coarsest spray has room for, and its stems and limbs in straight pieces
export const MARKS = 2048, LIMBS = 160, SIDES = LIMB_SIDES;
export const BOUGH_HEAD = 11 + SPRAY_STEPS.length, MARK_WORDS = 2, LIMB_WORDS = 10;
// source: OURS, more than any step of sprays or limbs asks for, so that each step draws its own number
// source: OURS, a tree of fewer leaves than this, such as a palm, has leaves larger than a spray, and sprays are laid along them
const FEW = 512;
const LOWEST = 1 / 8, LONGEST = 0.04, MOST_CORNERS = 3 << 20;

export function boughs(key: FormKey, fine = key.bare || key.log ? 0 : branchShare(key.species), onLeaves = laidOnLeaves(key.species)): Made {
  const S = placedSpecies(key.species), E = placeOf(key), told = key.log ? { K: lying(key.log), marks: [], spreadM: 0, hangM: 0, leafM2: 0 } : boughsOf(S, E), { K } = told, large = !key.log && told.marks.length > 0 && (onLeaves || told.marks.length < FEW), { marks, spreadM, hangM, leafM2 } = large ? { ...leavesAt(key), hangM: 0 } : told, R = new Rand(E.seed * 31 + 5);
  const open = (p: Vector3) => { const t = Math.min(1, Math.max(0, (p[2] - K.base) / Math.max(0.1, K.H - K.base))), out = Math.hypot(p[0], p[1]) / (K.R * Math.max(0.2, S.profile(t))); return Math.min(1, Math.max(out, 0.9 * t)); };
  // source: MEASURED on birch, willow, oak, beech and hawthorn (1 January 2027), few limbs reach down into the lowest eighth of a crown, and it has some half of the leaves that its marks ask for
  const reached = (z: number) => Math.min(1, 0.3 + 0.7 * Math.max(0, z - K.base) / (LOWEST * Math.max(0.1, K.H - K.base)));
  const shown = large ? [...marks] : marks.filter(p => R.u() < (0.25 + 0.75 * open(p)) * reached(p[2]));
  for (let i = 0; i < Math.min(MARKS, shown.length); i++) { const j = i + Math.floor(R.u() * (shown.length - i)), was = shown[i]!; shown[i] = shown[j]!; shown[j] = was; }
  const some = shown.slice(0, MARKS), limbs = limbsOf(K, key.log ? 0 : LONGEST * K.H);
  const words = new Uint32Array(BOUGH_HEAD + MARK_WORDS * some.length + LIMB_WORDS * limbs.length), floats = new Float32Array(words.buffer);
  words.set([some.length, limbs.length]);
  const { wood, extra } = key.bare || key.log ? { wood: 0, extra: 0 } : speciesShares(key.species);
  // source: OURS, the branches that are too fine for a limb stand among the leaves, as much as they cover
  const all = 1 + fine;
  floats.set([spreadM, hangM, leafM2 * all, K.R, K.base, K.H, (wood + fine) / all, extra / all, ...spraySizes(key.species, E.age), leavesLie(key.species)], 2);
  some.forEach((p, i) => { words.set([packHalf2(p[0], p[1]), packHalf2(p[2], open(p))], BOUGH_HEAD + MARK_WORDS * i); });
  limbs.forEach((l, i) => { const o = BOUGH_HEAD + MARK_WORDS * some.length + LIMB_WORDS * i; floats.set([...l.from, l.fromM, ...l.to, l.toM], o); words.set([packNormal(l.leaves), packNormal(l.arrives)], o + 8); });
  return { index: new Uint32Array(0), words, corners: MOST_CORNERS };
}

// source: OURS, places spread evenly over the coarse leaves, as in kinds/life/herb/strokes.ts
function leavesAt(key: FormKey): { marks: Vector3[]; spreadM: number; leafM2: number } {
  const places: Vector3[] = [], until: number[] = [];
  let all = 0;
  drawBunches(standingLeaves(key), ({ p, f }) => {
    for (let t = 0; t < f.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map(k => { const at = 3 * f[t + k]!; return [p[at]!, p[at + 1]!, p[at + 2]!] as Vector3; }) as [Vector3, Vector3, Vector3];
      all += Math.hypot(...cross(sub(b, a), sub(c, a))) / 2;
      places.push([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]); until.push(all);
    }
  });
  const marks: Vector3[] = [];
  for (let i = 0, t = 0; i < MARKS && places.length; i++) { while (until[t]! < (i + 0.5) / MARKS * all) t++; marks.push(places[t]!); }
  return { marks, spreadM: Math.sqrt(all / MARKS), leafM2: all };
}

interface Limb { readonly from: Vector3; readonly fromM: number; readonly to: Vector3; readonly toM: number; readonly leaves: Vector3; readonly arrives: Vector3 }
function limbsOf(K: ReturnType<typeof boughsOf>['K'], longestM: number): Limb[] {
  const pieces: { from: number; to: number }[] = [], length = new Float64Array(K.n), from = new Int32Array(K.n), ends = new Uint8Array(K.n).fill(1), most = new Float64Array(K.n), grown = K.r[0]! > 0;
  for (let i = 1; i < K.n; i++) { const u = K.up[i]!; if (u >= 0 && K.ord[i]! <= 1 && K.ord[u] === K.ord[i]) ends[u] = 0; }
  // source: Leonardo's rule as in thickening(), a limb by its share of what the foot carries; it narrows to a fifth at its end
  const limbs = K.up.filter((u, i) => u >= 0 && K.ord[i] === 1 && K.ord[u] === 0).length, limbM = 0.5 * K.D * Math.min(0.6, Math.max(1, limbs) ** (-1 / 2.4));
  for (let i = 0; i < K.n; i++) most[i] = Math.max(0.1, K.ord[i] === 0 ? K.H : K.R);
  const run = new Float64Array(K.n), thick = (i: number) => grown ? Math.max(0, K.r[i]!) : K.ord[i] === 0 ? 0.5 * K.D * (1 - 0.8 * Math.min(1, Math.max(0, K.P[i]![2]) / K.H)) : limbM * (1 - 0.8 * Math.min(1, run[i]! / most[i]!));
  for (let i = 1; i < K.n; i++) {
    const u = K.up[i]!;
    if (u < 0 || K.ord[i]! > 1 || K.r[i]! < 0) { from[i] = i; continue; }
    const starts = K.ord[u] !== K.ord[i], piece = Math.hypot(...sub(K.P[i]!, K.P[u]!));
    run[i] = (starts ? 0 : run[u]!) + piece;
    from[i] = starts || length[u]! >= longestM ? u : from[u] || u;
    length[i] = (from[i] === u ? 0 : length[u]!) + piece;
    if (length[i]! >= longestM || ends[i]) pieces.push({ from: from[i]!, to: i });
  }
  // source: OURS, two pieces of one limb meet in one ring, across the mean of their ways
  const way = ({ from: a, to: b }: { readonly from: number; readonly to: number }) => unit(sub(K.P[b]!, K.P[a]!)), next = new Map<number, Vector3>(), before = new Map<number, Vector3>();
  for (const one of pieces) { before.set(one.to, way(one)); if (K.ord[one.from] === K.ord[one.to]) next.set(one.from, way(one)); }
  const meets = (own: Vector3, other: Vector3 | undefined) => other ? unit(add(own, other)) : own;
  const out = pieces.map((one): Limb => { const own = way(one); return { from: K.P[one.from]!, fromM: thick(one.from), to: K.P[one.to]!, toM: thick(one.to), leaves: K.ord[one.from] === K.ord[one.to] ? meets(own, before.get(one.from)) : own, arrives: meets(own, next.get(one.to)) }; });
  return out.sort((a, b) => b.fromM - a.fromM).slice(0, LIMBS);
}
