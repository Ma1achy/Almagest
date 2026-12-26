import type { V3 } from './open';

/** Ways over a face, each for as much light, on the face's axes; the third its normal. */
const MANY = 24, WAYS: readonly V3[] = Array.from({ length: MANY }, (_, i) => { const r = Math.sqrt((i + 0.5) / MANY), a = i * 2.399963; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]; });
/**
 * The share of the sky at a corner of a solid that is known by a formula, beside open.ts, which asks meshes: `shut` says how far on from a place a ray is free, m, or 0 where it is in the solid.
 * As there, the land hides nothing: a ray that goes down is lit from it, unless `asksDown`. Asked once for each box `cellM` wide and way of the face.
 */
export function around(shut: (x: number, y: number, z: number) => number, cellM: number, farM: number, asksDown = false): (p: V3, n: V3) => number {
  const known = new Map<string, number>();
  return (p, n) => {
    const key = `${p.map(x => Math.round(x / cellM)).join()},${n.map(x => Math.round(3 * x)).join()}`, had = known.get(key); if (had !== undefined) return had;
    const a: V3 = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], u0: V3 = [a[1] * n[2] - a[2] * n[1], a[2] * n[0] - a[0] * n[2], a[0] * n[1] - a[1] * n[0]], l = Math.hypot(...u0), u = u0.map(x => x / l), v = [n[1] * u[2]! - n[2] * u[1]!, n[2] * u[0]! - n[0] * u[2]!, n[0] * u[1]! - n[1] * u[0]!]; let free = 0;
    for (const w of WAYS) {
      const d = [0, 1, 2].map(k => w[0] * u[k]! + w[1] * v[k]! + w[2] * n[k]!); let t = 1.5 * cellM; if (d[2]! < 0 && !asksDown) { free++; continue; }
      while (t < farM) { const on = shut(p[0] + t * d[0]!, p[1] + t * d[1]!, p[2] + t * d[2]!); if (on <= 0) break; t += Math.max(on, 0.5 * cellM); }
      if (t >= farM) free++;
    }
    known.set(key, free / MANY); return free / MANY;
  };
}
