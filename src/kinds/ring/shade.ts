/** What the planet does to its ring's light, and the ring to the planet's: tables of scene.py on cloud/ringed-giants (`shadow_table`, `planetshine`, `ringshine`). Lengths in equatorial radii, light over that of a white matt face turned to the star. */
import type { V3 } from '../../core/light/sunlight';
import type { Rings } from './systems';

/** Light past the edge of a planet with air, by height over the scale height from -60 to 40 (Baum and Code 1953: bending spreads it), times haze. */
export const EDGE = 2048;
export function edgeTable(): Float64Array {
  return Float64Array.from({ length: EDGE }, (_, i) => {
    const y = -60 + 100 * i / (EDGE - 1); let a = -60, b = 140, q = 0;
    for (let k = 0; k < 60; k++) { q = .5 * (a + b); if (q - Math.exp(-q) + 1 > y) b = q; else a = q; }
    const e = Math.exp(-q); return 1 / (1 + e) * Math.exp(-.10 * e);
  });
}
let edge: Float64Array | undefined;
/** Share of the star seen past the planet from a point; `inv`: its equator over its polar radius, `air`: scale height, `width`: the star's angular radius. */
export function eclipse(p: V3, s: V3, inv: number, width: number, air: number): number {
  const z = p[2] * inv, sz = s[2] * inv, d = -(p[0] * s[0] + p[1] * s[1] + z * sz) / (s[0] * s[0] + s[1] * s[1] + sz * sz);
  if (d <= 0) return 1;
  const e = Math.hypot(p[0] + d * s[0], p[1] + d * s[1], z + d * sz) - 1, soft = width * d, T = edge ??= edgeTable();
  if (e > 40 * air + soft) return 1;
  if (e < -60 * air - soft) return 0;
  let o = 0;
  for (let k = 0; k < 5; k++) {
    const u = -.8 + .4 * k, f = ((e + u * soft) / air + 60) / 100 * (EDGE - 1), w = Math.sqrt(1 - u * u) / 4.1716;
    if (f <= 0) continue;
    if (f >= EDGE - 1) { o += w; continue; }
    const i = Math.floor(f); o += w * (T[i]! * (1 - f + i) + T[i + 1]! * (f - i));
  }
  o = Math.min(o, 1); return soft <= 1 ? o : 1 - (1 - o) / (soft * soft);
}
/** The law of the stones: its scale, so that its mean over all directions is 1. */
export function stoneScale(power: number): number {
  let s = 0; const n = 4000, h = Math.PI / n, f = (x: number) => (Math.PI - x) ** power * Math.sin(x);
  for (let i = 0; i <= n; i++) s += (i % n ? 1 : .5) * f(i * h) * h;
  return 2 / s;
}
export const stones = (c: number, R: Rings, scale: number) => { const a = Math.acos(Math.min(Math.max(c, -1), 1)); return scale * (Math.PI - a) ** R.power * (1 + R.surge * Math.exp(-a / .008) + .25 * Math.exp(-a / .09)); };
export const dustLaw = (c: number) => [[.985, .10], [.93, .16], [.70, .36], [.15, .38]].reduce((o, [g, f]) => o + f! * (1 - g! * g!) / (1 + g! * g! + 2 * g! * c) ** 1.5, 0);

/** Light that leaves the planet by height of the star and of the eye over it (cosines), cosine between them, and sine of the latitude: over a white face turned to the star. */
export type Sends = (star: number, eye: number, between: number, sinLatitude: number) => V3;
/** On each face of the ring, the pole's side first: `RADII` from `from` to `to`, `HOURS` from noon to midnight, a fourth number unused. */
export const RADII = 14, HOURS = 19;
export function* planetShine(sends: Sends, sinSun: number, inv: number, from: number, to: number, nl = 24, nh = 48): Generator<void, Float32Array<ArrayBuffer>> {
  const out = new Float32Array(2 * RADII * HOURS * 4), s: V3 = [Math.sqrt(Math.max(1 - sinSun * sinSun, 0)), 0, sinSun];
  for (let i = 0; i < RADII; i++) for (let j = 0; j < HOURS; j++) {
    const r = from + (to - from) * i / (RADII - 1), f = Math.PI * j / (HOURS - 1), x = r * Math.cos(f), y = r * Math.sin(f);
    for (let e = 0; e < nl; e++) {
      const la = -Math.PI / 2 + Math.PI * (e + .5) / nl, cl = Math.cos(la), z = Math.sin(la), face = z > 0 ? 0 : 1;
      for (let h = 0; h < nh; h++) {
        const lo = 2 * Math.PI * (h + .5) / nh, n0 = cl * Math.cos(lo), n1 = cl * Math.sin(lo), m0 = n0 * s[0] + z * s[2];
        if (m0 < -.05) continue;
        const a = x - n0, b = y - n1, c = -z / inv, d2 = a * a + b * b + c * c, d = Math.sqrt(d2), m = (a * n0 + b * n1 + c * z) / d;
        if (m <= 0) continue;
        const v = sends(m0, m, (a * s[0] + c * s[2]) / d, z), w = m * Math.abs(c) / d / d2 * cl * (Math.PI / nl) * (2 * Math.PI / nh) / Math.PI, at = 4 * ((face * RADII + i) * HOURS + j);
        out[at]! += w * v[0]; out[at + 1]! += w * v[1]; out[at + 2]! += w * v[2];
      }
    }
    yield;
  }
  return out;
}
/** What the ring shows by radius, height of the eye and side, without shadows; `c`: cosine between the ways to the star and to the eye. */
export type Shows = (r: number, mu: number, face: 0 | 1, c: number) => V3;
/** Ring light that falls on the planet, over a white face: `nl` latitudes of its normal by `nh` hours from noon to midnight. */
export function* ringShine(shows: Shows, sinSun: number, inv: number, width: number, air: number, from: number, to: number, nl: number, nh: number, nr = 40, na = 120): Generator<void, Float32Array<ArrayBuffer>> {
  const E = new Float32Array(nl * nh * 4), s: V3 = [Math.sqrt(Math.max(1 - sinSun * sinSun, 0)), 0, sinSun], dr = (to - from) / nr, da = 2 * Math.PI / na;
  const lit = Float64Array.from({ length: nr * na }, (_, q) => { const r = from + (Math.floor(q / na) + .5) * dr, f = q % na * da; return eclipse([r * Math.cos(f), r * Math.sin(f), 0], s, inv, width, air); });
  for (let q = 0; q < nl; q++) {
    const la = -Math.PI / 2 + Math.PI * q / (nl - 1);
    for (let h = 0; h < nh; h++) {
      const lo = Math.PI * h / (nh - 1), n0 = Math.cos(la) * Math.cos(lo), n1 = Math.cos(la) * Math.sin(lo), n2 = Math.sin(la), k = 1 / Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2 / inv ** 2), X = n0 * k, Y = n1 * k, Z = n2 * k / inv ** 2;
      for (let i = 0; i < nr; i++) { const r = from + (i + .5) * dr; for (let j = 0; j < na; j++) {
        const S = lit[i * na + j]!; if (S < 1e-4) continue;
        const a = r * Math.cos(j * da) - X, b = r * Math.sin(j * da) - Y, c = -Z, d2 = a * a + b * b + c * c, d = Math.sqrt(d2), m = (a * n0 + b * n1 + c * n2) / d;
        if (m <= 0 || Math.abs(c) < 1e-6) continue;
        const v = shows(r, Math.max(Math.abs(c / d), 1e-4), -c * s[2] > 0 ? 0 : 1, -(a * s[0] + c * s[2]) / d), w = S * m * Math.abs(c) / d / d2 * r * dr * da / Math.PI;
        for (let g = 0; g < 3; g++) E[4 * (q * nh + h) + g]! += w * v[g]!;
      } }
    }
    yield;
  }
  return E;
}
