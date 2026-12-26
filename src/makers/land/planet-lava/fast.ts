// Quick noise and map reads for pictures. Integer lattice hashing, so cells can be addressed per frame as in planet-surfaces/core.ts.
export const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const hash = (x: number, y: number, z: number) => { let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; };
export const rnd = (x: number, y: number, z: number) => hash(x, y, z) / 4294967296;
const G = new Float32Array(256 * 3); for (let i = 0; i < 256; i++) { const z = 1 - (2 * i + 1) / 256, a = i * 2.399963229728653, r = Math.sqrt(1 - z * z); G[i * 3] = r * Math.cos(a); G[i * 3 + 1] = r * Math.sin(a); G[i * 3 + 2] = z; }
const P = new Uint8Array(1024); { let s = 12345; const p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { s = Math.imul(s, 1103515245) + 12345 | 0; const j = (s >>> 8) % (i + 1), t = p[i]!; p[i] = p[j]!; p[j] = t; } for (let i = 0; i < 1024; i++) P[i] = p[i & 255]!; }
/** A plane of numbers; the old picture maker shared these among its threads. */
export const shared = (n: number) => new Float32Array(n);
/** The shuffled numbers of `n3`, for the graphics card. */
export const NOISE_ORDER: ArrayLike<number> = P.subarray(0, 256);
/** Gradient noise, about -1..1 (rms 0.33). Repeats after 256 cells: use for detail only. */
export function n3(x: number, y: number, z: number): number {
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z); x -= fx; y -= fy; z -= fz; const X = fx & 255, Y = fy & 255, Z = fz & 255;
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10), A = P[X]! + Y, B = P[X + 1]! + Y, AA = P[A]! + Z, AB = P[A + 1]! + Z, BA = P[B]! + Z, BB = P[B + 1]! + Z;
  const g = (h: number, a: number, b: number, c: number) => { h = P[h]! * 3; return G[h]! * a + G[h + 1]! * b + G[h + 2]! * c; };
  const p = g(AA, x, y, z), q = g(BA, x - 1, y, z), r = g(AB, x, y - 1, z), s = g(BB, x - 1, y - 1, z), p1 = g(AA + 1, x, y, z - 1), q1 = g(BA + 1, x - 1, y, z - 1), r1 = g(AB + 1, x, y - 1, z - 1), s1 = g(BB + 1, x - 1, y - 1, z - 1);
  const a = p + u * (q - p), b = r + u * (s - r), c = p1 + u * (q1 - p1), d = r1 + u * (s1 - r1), e = a + v * (b - a), f = c + v * (d - c); return (e + w * (f - e)) * 1.6;
}
/** Octaves from l0 down to twice the footprint; amplitude 1 at l0, times `gain` each halving. */
export function fbm(x: number, y: number, z: number, l0: number, oct: number, gain: number, fp: number): number {
  let s = 0, a = 1, l = l0; for (let i = 0; i < oct; i++) { const w = l / fp; if (w < 2) break; const k = w < 4 ? (w - 2) / 2 : 1; s += a * k * n3(x / l + i * 17.3, y / l - i * 9.1, z / l + i * 5.7); a *= gain; l *= 0.5; } return s;
}
/** Ridged: 0..1 crests. */
export function ridge(x: number, y: number, z: number, l0: number, oct: number, gain: number, fp: number): number {
  let s = 0, a = 1, n = 0, l = l0; for (let i = 0; i < oct; i++) { const w = l / fp; if (w < 2) break; const k = w < 4 ? (w - 2) / 2 : 1, q = 1 - Math.abs(n3(x / l + i * 11.3, y / l + i * 7.7, z / l - i * 3.1)) * 1.6; s += a * k * q * q; n += a; a *= gain; l *= 0.5; } return n ? s / n : 0;
}
/** 2-D cells: nearest distance f1, distance to the wall `edge`, id. Lengths in cells. */
export const W = { f1: 0, f2: 0, edge: 0, id: 0, dx: 0, dy: 0 };
export function cell2(x: number, y: number, seed: number): void {
  const ix = Math.floor(x), iy = Math.floor(y); let a = 1e9, b = 1e9, id = 0, ax = 0, ay = 0, bx = 0, by = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const h = hash(ix + i, iy + j, seed), px = ix + i + 0.08 + 0.84 * (h & 65535) / 65536 - x, py = iy + j + 0.08 + 0.84 * (h >>> 16) / 65536 - y, d = px * px + py * py; if (d < a) { b = a; bx = ax; by = ay; a = d; ax = px; ay = py; id = h; } else if (d < b) { b = d; bx = px; by = py; } }
  W.f1 = Math.sqrt(a); W.f2 = Math.sqrt(b); W.edge = (b - a) / (2 * (Math.hypot(bx - ax, by - ay) || 1)); W.id = id; W.dx = ax; W.dy = ay;
}
/** Nearest feature distance in 3-D cells, 0..~1. */
export function worley(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz; let a = 9;
  for (let k = -1; k <= 1; k++) { const cz = k < 0 ? fz : k > 0 ? 1 - fz : 0; if (cz * cz > a) continue; for (let j = -1; j <= 1; j++) { const cy = j < 0 ? fy : j > 0 ? 1 - fy : 0; if (cz * cz + cy * cy > a) continue; for (let i = -1; i <= 1; i++) { const cx = i < 0 ? fx : i > 0 ? 1 - fx : 0; if (cz * cz + cy * cy + cx * cx > a) continue; const h = hash(ix + i, iy + j, iz + k + seed * 101), px = i + (h & 1023) / 1024 - fx, py = j + ((h >>> 10) & 1023) / 1024 - fy, pz = k + ((h >>> 20) & 1023) / 1024 - fz, d = px * px + py * py + pz * pz; if (d < a) a = d; } } }
  return Math.sqrt(a);
}

/** Bilinear read, clamped. u, v in cells. */
export function bil(A: Float32Array, nx: number, ny: number, u: number, v: number): number { u = u < 0 ? 0 : u > nx - 1.001 ? nx - 1.001 : u; v = v < 0 ? 0 : v > ny - 1.001 ? ny - 1.001 : v; const i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * nx + i; return (A[o]! * (1 - a) + A[o + 1]! * a) * (1 - b) + (A[o + nx]! * (1 - a) + A[o + nx + 1]! * a) * b; }
/** Smooth (quadratic spline) read: no creases between cells. */
export function quad(A: Float32Array, nx: number, ny: number, u: number, v: number): number {
  u = u < 1 ? 1 : u > nx - 2 ? nx - 2 : u; v = v < 1 ? 1 : v > ny - 2 ? ny - 2 : v; const i = Math.round(u), j = Math.round(v), a = u - i, b = v - j, x0 = 0.5 * (0.5 - a) ** 2, x1 = 0.75 - a * a, x2 = 0.5 * (0.5 + a) ** 2, o = (j - 1) * nx + i, p = o + nx, q = p + nx;
  return 0.5 * (0.5 - b) ** 2 * (A[o - 1]! * x0 + A[o]! * x1 + A[o + 1]! * x2) + (0.75 - b * b) * (A[p - 1]! * x0 + A[p]! * x1 + A[p + 1]! * x2) + 0.5 * (0.5 + b) ** 2 * (A[q - 1]! * x0 + A[q]! * x1 + A[q + 1]! * x2);
}
