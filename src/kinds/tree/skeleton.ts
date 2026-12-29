/** The axes of a grown tree, as they grew, and where its shoots sit. */
import type { Lines, Skeleton } from '../../engine/skeleton';
import { grow } from '../../makers/flora/grow';
import type { V3 } from '../../makers/flora/kit';
import { evenly } from '../../core/evenly';
import { placeOf, speciesOf, type FormKey } from './form';

/** Shoots that stand for all: a beech has a hundred thousand. */
const SHOOTS = 400;
/** Errors of the levels, m; the last one has all. */
const ERRORS_M = [4, 2, 1, 0.5, 0.25, 0.12, 0.06, 0] as const;

/** A trunk, limb or twig from where it leaves another to its tip. */
interface Axis { at: V3[]; radiiM: number[]; longM: number }

export function skeletonOf(key: FormKey): Skeleton {
  const K = grow(speciesOf(key.species), placeOf(key)), axes: Axis[] = [], shoots = Math.min(SHOOTS, K.at.length), leaves = new Float32Array(3 * shoots);
  // How far each node is from the farthest tip it bears, and which way that lies: there its axis goes on.
  const bears = new Float64Array(K.n), on = new Int32Array(K.n).fill(-1);
  const there = (i: number) => K.up[i]! >= 0 && K.r[i]! > 0, reach = (i: number) => far(K.P[i]!, K.P[K.up[i]!]!) + bears[i]!;
  for (let i = K.n - 1; i > 0; i--) if (there(i)) { const up = K.up[i]!, m = reach(i); if (m > bears[up]!) { bears[up] = m; on[up] = i; } }
  for (let i = 0; i < K.n; i++) {
    const up = K.up[i]!;
    if (up >= 0 && (!there(i) || on[up] === i)) continue;
    const axis: Axis = up < 0 ? { at: [K.P[i]!], radiiM: [K.r[i]!], longM: bears[i]! } : { at: [K.P[up]!, K.P[i]!], radiiM: [K.r[i]!, K.r[i]!], longM: reach(i) };
    for (let n = on[i]!; n >= 0; n = on[n]!) { axis.at.push(K.P[n]!); axis.radiiM.push(K.r[n]!); }
    if (axis.at.length > 1) axes.push(axis);
  }
  for (const { p, r } of K.roots) axes.push({ at: p, radiiM: r, longM: p.reduce((m, q, i) => i ? m + far(q, p[i - 1]!) : 0, 0) });
  evenly(shoots).forEach((from, i) => { const { m } = K.at[Math.floor(from * K.at.length / shoots)]!; leaves.set([m[3]!, m[7]!, m[11]!], 3 * i); });
  return { levels: ERRORS_M.map(errorM => lines(axes, errorM)), leaves, crownM: K.at.length ? [K.R, K.base, K.H] : null };
}
const far = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function lines(axes: readonly Axis[], errorM: number): Lines {
  const ends: number[] = [], radiiM: number[] = [];
  for (const { at, radiiM: wide, longM } of axes) {
    if (longM <= errorM) continue;
    // source: Douglas and Peucker 1973, corners that lie farther than the error from the line between those that stay
    const walk = (from: number, to: number): void => {
      let most = errorM, corner = -1;
      for (let i = from + 1; i < to; i++) { const m = beside(at[i]!, at[from]!, at[to]!); if (m > most || !errorM && corner < 0) { most = Math.max(m, most); corner = i; } }
      if (corner >= 0) { walk(from, corner); walk(corner, to); return; }
      ends.push(...at[from]!, ...at[to]!); radiiM.push(wide[from]!);
    };
    walk(0, at.length - 1);
  }
  return { errorM, ends: Float32Array.from(ends), radiiM: Float32Array.from(radiiM) };
}
/** From a point to the line between two, m. */
function beside(p: V3, a: V3, b: V3): number {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, e = [p[0] - a[0], p[1] - a[1], p[2] - a[2]] as const, l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  const t = l > 0 ? Math.min(1, Math.max(0, (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / l)) : 0;
  return Math.hypot(e[0] - t * d[0], e[1] - t * d[1], e[2] - t * d[2]);
}
