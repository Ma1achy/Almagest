/** The noise of cloud/planet-effects and ground-close (pat.rs), bit for bit. */
const mix = (a: number, b: number, t: number) => a + (b - a) * t, quint = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
export const hash = (x: number, y: number, z: number, s: number): number => { let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ Math.imul(s, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; };
export const bit = (h: number, k: number): number => { let q = (h + Math.imul(k, 0x9e3779b9)) | 0; q = Math.imul(q ^ (q >>> 16), 0x85ebca6b); q = Math.imul(q ^ (q >>> 13), 0xc2b2ae35); return ((q ^ (q >>> 16)) >>> 8) / 16777216; };
const lean = (h: number, x: number, y: number): number => { switch (h & 7) { case 0: return x + 0.4 * y; case 1: return -x + 0.4 * y; case 2: return y - 0.4 * x; case 3: return -y - 0.4 * x; case 4: return 0.8 * (x + y); case 5: return 0.8 * (x - y); case 6: return 0.8 * (-x - y); default: return 0.8 * (y - x); } };
export function g2(x: number, y: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = quint(a), v = quint(b), n0 = lean(hash(i, j, 0, s), a, b), n1 = lean(hash(i + 1, j, 0, s), a - 1, b), n2 = lean(hash(i, j + 1, 0, s), a, b - 1), n3 = lean(hash(i + 1, j + 1, 0, s), a - 1, b - 1);
  return 1.25 * mix(mix(n0, n1, u), mix(n2, n3, u), v);
}
