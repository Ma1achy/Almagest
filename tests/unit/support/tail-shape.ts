/**
 * The shape of a merger disc's tidal tails (ADR 0131): its stars beyond 1.5 disc radii of its core,
 * split into two tails by their directions. A tail's length is its 99th-percentile distance from the
 * core; its width is the median over its stars of the local full width, 2√3 σ across the main axis
 * of the star's 24 nearest tail stars (a uniform band's full width), so a curved tail is not counted
 * wide for its bend.
 */
import type { MergerDesc } from '../../../src/sim/merger';

type Vec3 = readonly [number, number, number];

export interface TailShape {
  n: number;
  length: number;
  width: number;
  ratio: number;
}

/** The two tails of disc `g`: its stars beyond 1.5 disc radii, split by a 2-means on their directions. */
export function tailShapes(
  D: Pick<MergerDesc, 'n' | 'gals'>,
  cur: ArrayLike<number>,
  core: Vec3,
  g: 0 | 1,
): TailShape[] {
  const rmax = D.gals[g].rmax;
  const first = g === 0 ? 0 : D.n[0];
  const count = D.n[g];
  const stars: { d: number; p: [number, number, number]; u: [number, number, number] }[] = [];
  for (let i = first; i < first + count; i++) {
    const p: [number, number, number] = [
      (cur[i * 4] ?? 0) - core[0],
      (cur[i * 4 + 1] ?? 0) - core[1],
      (cur[i * 4 + 2] ?? 0) - core[2],
    ];
    const d = Math.hypot(...p);
    if (d < 1.5 * rmax) continue;
    stars.push({ d, p, u: [p[0] / d, p[1] / d, p[2] / d] });
  }
  if (stars.length < 80) return [];
  // 2-means on the unit directions, seeded by the farthest star and the star farthest from it
  const far = stars.reduce((a, b) => (b.d > a.d ? b : a));
  let c0 = far.u;
  let c1 = stars.reduce((a, b) => (dot(b.u, c0) < dot(a.u, c0) ? b : a)).u;
  let lab: number[] = [];
  for (let it = 0; it < 20; it++) {
    lab = stars.map((s) => (dot(s.u, c0) >= dot(s.u, c1) ? 0 : 1));
    const mean = (k: number): [number, number, number] => {
      const m = [0, 0, 0];
      stars.forEach((s, j) => {
        if (lab[j] !== k) return;
        for (let a = 0; a < 3; a++) m[a] = (m[a] ?? 0) + (s.u[a] ?? 0);
      });
      const l = Math.hypot(m[0] ?? 0, m[1] ?? 0, m[2] ?? 0) || 1;
      return [(m[0] ?? 0) / l, (m[1] ?? 0) / l, (m[2] ?? 0) / l];
    };
    c0 = mean(0);
    c1 = mean(1);
  }
  return [0, 1].map((k) => shapeOf(stars.filter((_, j) => lab[j] === k))).filter((t) => t.n >= 40);
}

const dot = (a: readonly number[], b: readonly number[]) =>
  (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);

function shapeOf(stars: { d: number; p: [number, number, number] }[]): TailShape {
  if (stars.length < 40) return { n: stars.length, length: 0, width: 0, ratio: 0 };
  const ds = stars.map((s) => s.d).sort((a, b) => a - b);
  const length = ds[Math.floor(0.99 * (ds.length - 1))] ?? 0;
  // the local width: at each star, the spread of its K nearest tail stars across their main axis
  const K = 24;
  const widths: number[] = [];
  for (const s of stars) {
    const near = stars
      .map((t) => ({ t, d2: dist2(s.p, t.p) }))
      .sort((a, b) => a.d2 - b.d2)
      .slice(0, K)
      .map((x) => x.t.p);
    const [, l2] = eigen3(cov(near));
    widths.push(2 * Math.sqrt(3 * Math.max(0, l2)));
  }
  widths.sort((a, b) => a - b);
  const width = widths[Math.floor(widths.length / 2)] ?? 0;
  return { n: stars.length, length, width, ratio: length ? width / length : 0 };
}

const dist2 = (a: readonly number[], b: readonly number[]) =>
  ((a[0] ?? 0) - (b[0] ?? 0)) ** 2 +
  ((a[1] ?? 0) - (b[1] ?? 0)) ** 2 +
  ((a[2] ?? 0) - (b[2] ?? 0)) ** 2;

function cov(ps: readonly (readonly number[])[]): number[][] {
  const m = [0, 1, 2].map((a) => ps.reduce((t, p) => t + (p[a] ?? 0), 0) / ps.length);
  const c = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const p of ps)
    for (let a = 0; a < 3; a++)
      for (let b = 0; b < 3; b++)
        (c[a] as number[])[b] =
          ((c[a] as number[])[b] ?? 0) +
          (((p[a] ?? 0) - (m[a] ?? 0)) * ((p[b] ?? 0) - (m[b] ?? 0))) / ps.length;
  return c;
}

/** The eigenvalues of a symmetric 3×3 matrix, largest first (Jacobi rotations). */
function eigen3(m0: number[][]): [number, number, number] {
  const m = m0.map((r) => r.slice());
  const at = (i: number, j: number) => (m[i] as number[])[j] ?? 0;
  const set = (i: number, j: number, v: number) => {
    (m[i] as number[])[j] = v;
  };
  for (let sweep = 0; sweep < 30; sweep++) {
    for (const [p, q] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ] as const) {
      const apq = at(p, q);
      if (Math.abs(apq) < 1e-15) continue;
      const th = (at(q, q) - at(p, p)) / (2 * apq);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1);
      const s = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = at(k, p);
        const akq = at(k, q);
        set(k, p, c * akp - s * akq);
        set(k, q, s * akp + c * akq);
      }
      for (let k = 0; k < 3; k++) {
        const apk = at(p, k);
        const aqk = at(q, k);
        set(p, k, c * apk - s * aqk);
        set(q, k, s * apk + c * aqk);
      }
    }
  }
  const e = [at(0, 0), at(1, 1), at(2, 2)].sort((a, b) => b - a);
  return [e[0] ?? 0, e[1] ?? 0, e[2] ?? 0];
}
