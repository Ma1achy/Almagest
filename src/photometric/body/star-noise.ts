/** Twin of body/star-noise.wgsl and of `sn_network` in star-sun.wgsl, for what is laid out before it is drawn (star-curves.ts). From cloud/stars-look-3 (stars-look/base.h, solar.h). */
import type { V3 } from './light';

const m = Math.imul, u = (x: number) => x >>> 0, mix = (a: number, b: number, t: number) => a + (b - a) * t;
const hash = (i: number, j: number, k: number, s: number) => { let h = m(i, 0x8da6b343) ^ m(j, 0xd8163841) ^ m(k, 0xcb1ab31f) ^ m(s, 0x9e3779b1); h ^= h >>> 15; h = m(h, 0x2c1b3c6d); h ^= h >>> 12; h = m(h, 0x297a2d39); return u(h ^ h >>> 15); };
const share = (h: number) => (h >>> 8) / 16777216;
const corner = (i: number, j: number, k: number, s: number, x: number, y: number, z: number) => { const h = hash(i, j, k, s); return ((h & 1023) * 2 / 1023 - 1) * x + ((h >>> 10 & 1023) * 2 / 1023 - 1) * y + ((h >>> 20 & 1023) * 2 / 1023 - 1) * z; };
/** Gradient noise: mean 0, spread 1. */
export function starNoise(x: number, y: number, z: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, w = (q: number) => q * q * q * (q * (q * 6 - 15) + 10), wx = w(a), wy = w(b);
  const face = (n: number) => mix(mix(corner(i, j, k + n, s, a, b, c - n), corner(i + 1, j, k + n, s, a - 1, b, c - n), wx), mix(corner(i, j + 1, k + n, s, a, b - 1, c - n), corner(i + 1, j + 1, k + n, s, a - 1, b - 1, c - n), wx), wy);
  return 5.2 * mix(face(0), face(1), w(c));
}
export const noise3 = (p: V3, f: number, s: number): V3 => [starNoise(p[0] * f, p[1] * f, p[2] * f, s), starNoise(p[0] * f + 31.7, p[1] * f + 5.1, p[2] * f, s + 7), starNoise(p[0] * f, p[1] * f + 47.3, p[2] * f + 11.9, s + 13)];
/** The cell of the last `starWall`: distance to its site, and its own number, 0 to 1. */
export const lastCell = { d: 0, id: 0 };
/** How far a place is from the wall of its cell; t: the cells' clock. */
export function starWall(x: number, y: number, z: number, s: number, t: number): number {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let a = 9, b = 9;
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
    const v = t + share(hash(X + i, Y + j, Z + k, s)), g = Math.floor(v), h = hash(X + i, Y + j, Z + k, u(s + 31 + m(g, 977))), h2 = u(m(h, 0x9e3779b1) ^ h >>> 13);
    const far = Math.hypot(X + i + share(h) - x, Y + j + share(u(m(h, 0x2c1b3c6d))) - y, Z + k + share(u(m(h2, 0x297a2d39))) - z), d = far - .42 * Math.max(Math.sin(3.14159265 * (v - g)), 0) ** .6 * (.45 + .75 * share(h2)) + .3;
    if (d < a) { b = a; a = d; lastCell.d = far; lastCell.id = share(u(m(h2, 0x8da6b343))); } else if (d < b) b = d;
  }
  return b - a;
}
/** The bright web between supergranules, 0 to 1. `size`: a supergranule over the radius; hours. */
export function starNetwork(n: V3, sharp: number, seed: number, size: number, hours: number): number {
  const p = n.map(x => x / size) as V3, a = noise3(p, 1.3, seed + 21), b = noise3(p, 4.1, seed + 22), q = p.map((x, i) => .8 * (x + .22 * a[i]! + .07 * b[i]!));
  return Math.exp(-((Math.max(starWall(q[0]!, q[1]!, q[2]!, seed + 23, hours / 30), 0) / sharp) ** 2)) * Math.min(Math.max(.55 + .55 * starNoise(p[0] * 3, p[1] * 3, p[2] * 3, seed + 24), 0), 1);
}

/** What the field over a star follows from (sun-rows.ts, SunNow): dipole, source surface, poles, G and radii. */
export interface StarField { m: V3; rss: number; poles: readonly { at: V3; q: number }[] }
export function starField(f: StarField, p: V3): V3 {
  const r2 = p[0] ** 2 + p[1] ** 2 + p[2] ** 2, r = Math.sqrt(r2), a = 3 * (p[0] * f.m[0] + p[1] * f.m[1] + p[2] * f.m[2]) / (r2 * r2 * r), c = 1 / (r2 * r) - 1 / f.rss ** 3; let x = p[0] * a - f.m[0] * c, y = p[1] * a - f.m[1] * c, z = p[2] * a - f.m[2] * c;
  for (const { at, q } of f.poles) { const i = p[0] - at[0], j = p[1] - at[1], k = p[2] - at[2], l = i * i + j * j + k * k, w = q / (l * Math.sqrt(l)); x += w * i; y += w * j; z += w * k; }
  return [x, y, z];
}
/** The level field of the low canopy, G: that of the regions and that of the quiet network. Twin of `hy_canopy` in star-hydrogen.wgsl. `net`: strength of the network, G. */
export function starCanopy(f: StarField, n: V3, h: number, seed: number, size: number, net: number): V3 {
  const b = starField(f, n.map(x => x * (1 + h)) as V3), k = 1 / (size * 1.15), s = seed + 211, w = noise3(n, k * .45, s + 9), N = n.map((x, i) => x * k + .35 * w[i]!) as V3, e = .06, up: V3 = Math.abs(n[2]) < .9 ? [0, 0, 1] : [1, 0, 0];
  const c0: V3 = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]], l = Math.hypot(...c0), a = c0.map(x => x / l) as V3, c: V3 = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
  const rough = (t: number, v: V3) => { const x = N[0] + t * v[0], y = N[1] + t * v[1], z = N[2] + t * v[2]; return (starNoise(x, y, z, s) + .3 * starNoise(x * 2.03 + 17.1, y * 2.03 + 5.3, z * 2.03 + 9.7, s + 101)) / Math.sqrt(1.09); }, f0 = rough(0, a), fa = (rough(e, a) - f0) / e, fc = (rough(e, c) - f0) / e, out = b[0] * n[0] + b[1] * n[1] + b[2] * n[2];
  return [0, 1, 2].map(i => b[i]! - n[i]! * out - net * (a[i]! * fa + c[i]! * fc)) as V3;
}
