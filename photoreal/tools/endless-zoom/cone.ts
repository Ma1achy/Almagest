/**
 * Stars inside a view cone, however far away: each rung of the ladder (one-world/ladder.ts) is walked along the axis only where the
 * cone crosses the galaxy, brightest rung first, until the budget is spent. The flux limit then rises to what was reached, so what is
 * left out stays in the smooth light and no light is lost or counted twice.
 */
import { cellStars, ladder, lumOf, shownAt, STEP, type Star } from '../objects/one-world/ladder';
import type { Galaxy, V3 } from '../objects/one-world/galaxy';

export interface Found { stars: Star[]; limit: number; cells: number; born: number; rungs: number }
const ZMAX = 0.55, RMAX = 5.2;

/** Where a cone about eye + d t meets the drawn galaxy: near and far t, or null. */
export function crossing(eye: V3, d: V3, half: number): [number, number] | null {
  // the slab and cylinder, widened by the cone at the far side of the galaxy
  const wide = Math.tan(half) * (Math.hypot(...eye) + RMAX), z = ZMAX + wide, R = RMAX + wide; let a = 0, b = Infinity;
  if (Math.abs(d[2]) < 1e-12) { if (Math.abs(eye[2]) > z) return null; } else { const p = (-z - eye[2]) / d[2], q = (z - eye[2]) / d[2]; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); }
  const A = d[0] ** 2 + d[1] ** 2, B = eye[0] * d[0] + eye[1] * d[1], C = eye[0] ** 2 + eye[1] ** 2 - R * R, D = B * B - A * C;
  if (A > 1e-18) { if (D <= 0) return null; const s = Math.sqrt(D); a = Math.max(a, (-B - s) / A); b = Math.min(b, (-B + s) / A); } else if (C > 0) return null;
  return b > a ? [a, b] : null;
}

/** Stars above `limit` (1e6 Lsun per scene unit squared) within `half` of the axis d; at most about `budget` of them, and `most` cells opened. */
export function coneStars(g: Galaxy, eye: V3, d: V3, half: number, limit: number, budget = 120000, most = 400000): Found {
  const out: Found = { stars: [], limit, cells: 0, born: 0, rungs: 0 }, x = crossing(eye, d, half); if (!x) return out;
  const tan = Math.tan(half), rs = ladder(g);
  for (let k = 0; k < rs.length; k++) {
    const r = rs[k]!, s = r.size, reach = Math.sqrt(r.lum * 10 ** (0.2 * STEP) / limit), far = Math.min(x[1], reach); if (far <= x[0]) continue;
    // cells this rung would open, before opening any
    const volume = Math.PI / 3 * ((far * tan + s) ** 3 - (x[0] * tan + s) ** 3) / Math.max(tan, 1e-9) , want = tan > 1e-6 ? volume / s ** 3 : Math.PI * (far - x[0]) / s;
    if (out.stars.length > budget || out.cells + want > most) { out.limit = Math.max(limit, r.lum * 10 ** (0.2 * STEP) / x[0] ** 2 || limit); break; }
    out.rungs = k + 1; const seen = new Set<string>(), hc = 0.8661 * s;
    for (let t = x[0]; t < far + s; t += 0.5 * s) {
      const w = Math.ceil((t * tan + hc) / s), m = eye.map((e, i) => Math.floor((e + d[i]! * t) / s));
      for (let c = m[2]! - w; c <= m[2]! + w; c++) { if (Math.abs((c + 0.5) * s) > ZMAX + s) continue; for (let b = m[1]! - w; b <= m[1]! + w; b++) for (let a = m[0]! - w; a <= m[0]! + w; a++) {
        const v: V3 = [(a + 0.5) * s - eye[0], (b + 0.5) * s - eye[1], (c + 0.5) * s - eye[2]], along = v[0] * d[0] + v[1] * d[1] + v[2] * d[2], off = Math.sqrt(Math.max(0, v[0] ** 2 + v[1] ** 2 + v[2] ** 2 - along * along));
        if (off > along * tan + hc) continue; const key = `${a}.${b}.${c}`; if (seen.has(key)) continue; seen.add(key); out.cells++;
        for (const q of cellStars(g, k, a, b, c)) { out.born++; const e = [q.at[0] - eye[0], q.at[1] - eye[1], q.at[2] - eye[2]] as V3, l = e[0] * d[0] + e[1] * d[1] + e[2] * d[2], d2 = e[0] ** 2 + e[1] ** 2 + e[2] ** 2; if (l > 0 && d2 - l * l <= (l * tan) ** 2 && q.lum > limit * d2) out.stars.push(q); }
      } }
    }
  }
  return out;
}
export { lumOf, shownAt };
