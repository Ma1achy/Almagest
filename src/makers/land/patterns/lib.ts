export const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const COST = { noise: 0, cell: 0, wave: 0, stone: 0, matter: 0, read: 0, rays: 0, steps: 0 };
export function hash(x: number, y: number, s: number): number { let h = (Math.imul(x, 0x8da6b343) + Math.imul(y, 0xd8163841) + Math.imul(s, 0x165667b1)) | 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return h ^ (h >>> 15); }
export function hash3(x: number, y: number, z: number, s: number): number { let h = (Math.imul(x, 0x8da6b343) + Math.imul(y, 0xd8163841) + Math.imul(z, 0xcb1ab31f) + Math.imul(s, 0x165667b1)) | 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return h ^ (h >>> 15); }
/** 0..1 from ten bits of a hash. */
export const bit = (h: number, k: number) => ((h >>> k) & 1023) / 1023;
const N = 256, CX = new Float64Array(N), CY = new Float64Array(N), GX = new Float64Array(N), GY = new Float64Array(N), GZ = new Float64Array(N);
for (let i = 0; i < N; i++) { const a = i / N * 2 * Math.PI, z = 1 - (2 * i + 1) / N, b = i * 2.399963229728653, r = Math.sqrt(1 - z * z); CX[i] = Math.cos(a) * 4.636; CY[i] = Math.sin(a) * 4.636; GX[i] = r * Math.cos(b) * 5.2423; GY[i] = r * Math.sin(b) * 5.2423; GZ[i] = z * 5.2423; }
export function noise2D(x: number, y: number, s: number): number {
  COST.noise++; const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), p = hash(i, j, s) & 255, q = hash(i + 1, j, s) & 255, r = hash(i, j + 1, s) & 255, t = hash(i + 1, j + 1, s) & 255;
  const e = CX[p]! * a + CY[p]! * b, f = CX[q]! * (a - 1) + CY[q]! * b, g = CX[r]! * a + CY[r]! * (b - 1), h = CX[t]! * (a - 1) + CY[t]! * (b - 1); return (e + (f - e) * u) * (1 - v) + (g + (h - g) * u) * v;
}
export function noise3D(x: number, y: number, z: number, s: number): number {
  COST.noise++; const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), w = c * c * c * (c * (c * 6 - 15) + 10); let o = 0;
  for (let d = 0; d < 2; d++) { let q = 0; const C = c - d; for (let e = 0; e < 2; e++) { const m = hash3(i, j + e, k + d, s) & 255, n = hash3(i + 1, j + e, k + d, s) & 255, B = b - e, p = GX[m]! * a + GY[m]! * B + GZ[m]! * C, r = GX[n]! * (a - 1) + GY[n]! * B + GZ[n]! * C; q += (e ? v : 1 - v) * (p + (r - p) * u); } o += (d ? w : 1 - w) * q; }
  return o;
}
export function fractalNoise2D(x: number, y: number, L: number, H: number, fp: number, s: number, n = 9): number { let o = 0, a = 1; const q = 0.4796, g = q ** H; for (let k = 0; k < n && L > 2 * fp; k++) { o += a * smooth(2, 3.4, L / fp) * noise2D(x / L + k * 17.3, y / L - k * 9.1, s + k); const t = x; x = 0.8 * x - 0.6 * y; y = 0.6 * t + 0.8 * y; L *= q; a *= g; } return o; }
export function fractalNoise3D(x: number, y: number, z: number, L: number, H: number, fp: number, s: number, n = 9): number { let o = 0, a = 1; const q = 0.4796, g = q ** H; for (let k = 0; k < n && L > 2 * fp; k++) { o += a * smooth(2, 3.4, L / fp) * noise3D(x / L + k * 17.3, y / L - k * 9.1, z / L + k * 5.7, s + k); const t = x; x = 0.8 * x - 0.6 * z; z = 0.6 * t + 0.8 * z; L *= q; a *= g; } return o; }
export function ridgedNoise2D(x: number, y: number, L: number, H: number, fp: number, s: number, n = 7): number { let o = 0, a = 1, w = 1; const q = 0.47, g = q ** H; for (let k = 0; k < n && L > 2 * fp; k++) { const v = 1 - Math.min(1, Math.abs(noise2D(x / L + k * 7.7, y / L + k * 3.1, s + k)) * 1.1), r = v * v * w; o += a * smooth(2, 3.4, L / fp) * r; w = sat(0.25 + 1.2 * r); const t = x; x = 0.8 * x - 0.6 * y; y = 0.6 * t + 0.8 * y; L *= q; a *= g; } return o; }

export const CELL_SAMPLE = { d1: 0, d2: 0, e: 0, id: 0, id2: 0, cx: 0, cy: 0 };
/** Cells on a plane. `j` 0..1: 0 square grid, 1 fully scattered. */
export function cell2D(x: number, y: number, s: number, j = 0.9): void {
  COST.cell++; const i0 = Math.floor(x), j0 = Math.floor(y); let a = 1e9, b = 1e9, ax = 0, ay = 0, bx = 0, by = 0, ia = 0, ib = 0;
  for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const h = hash(i0 + p, j0 + q, s), X = i0 + p + 0.5 + j * (bit(h, 0) - 0.5) - x, Y = j0 + q + 0.5 + j * (bit(h, 10) - 0.5) - y, d = X * X + Y * Y; if (d < a) { b = a; bx = ax; by = ay; ib = ia; a = d; ax = X; ay = Y; ia = h; } else if (d < b) { b = d; bx = X; by = Y; ib = h; } }
  CELL_SAMPLE.d1 = Math.sqrt(a); CELL_SAMPLE.d2 = Math.sqrt(b); CELL_SAMPLE.e = (b - a) / (2 * Math.hypot(ax - bx, ay - by)); CELL_SAMPLE.id = hash(ia, 1, 7); CELL_SAMPLE.id2 = hash(ib, 1, 7); CELL_SAMPLE.cx = -ax; CELL_SAMPLE.cy = -ay;
}
export function hex(x: number, y: number, s: number, j: number): void {
  COST.cell++; const Y0 = y / 0.8660254, j0 = Math.floor(Y0); let a = 1e9, b = 1e9, ax = 0, ay = 0, bx = 0, by = 0, ia = 0, ib = 0;
  for (let q = -1; q < 3; q++) { const r = j0 + q, o = r & 1 ? 0.5 : 0, i0 = Math.floor(x - o); for (let p = -1; p < 3; p++) { const h = hash(i0 + p, r, s), X = i0 + p + o + j * (bit(h, 0) - 0.5) - x, Y = (r + j * (bit(h, 10) - 0.5)) * 0.8660254 - y, d = X * X + Y * Y; if (d < a) { b = a; bx = ax; by = ay; ib = ia; a = d; ax = X; ay = Y; ia = h; } else if (d < b) { b = d; bx = X; by = Y; ib = h; } } }
  CELL_SAMPLE.d1 = Math.sqrt(a); CELL_SAMPLE.d2 = Math.sqrt(b); CELL_SAMPLE.e = (b - a) / (2 * Math.hypot(ax - bx, ay - by)); CELL_SAMPLE.id = hash(ia, 1, 7); CELL_SAMPLE.id2 = hash(ib, 1, 7); CELL_SAMPLE.cx = -ax; CELL_SAMPLE.cy = -ay;
}
export function cell3D(x: number, y: number, z: number, s: number): void {
  COST.cell++; const i0 = Math.floor(x - 0.5), j0 = Math.floor(y - 0.5), k0 = Math.floor(z - 0.5); let a = 1e9, b = 1e9, ia = 0;
  for (let r = 0; r < 2; r++) for (let q = 0; q < 2; q++) for (let p = 0; p < 2; p++) { const h = hash3(i0 + p, j0 + q, k0 + r, s), X = i0 + p + 0.5 + 0.62 * (bit(h, 0) - 0.5) - x, Y = j0 + q + 0.5 + 0.62 * (bit(h, 10) - 0.5) - y, Z = k0 + r + 0.5 + 0.62 * (bit(h, 20) - 0.5) - z, d = X * X + Y * Y + Z * Z; if (d < a) { b = a; a = d; ia = h; } else if (d < b) b = d; }
  CELL_SAMPLE.d1 = Math.sqrt(a); CELL_SAMPLE.d2 = Math.sqrt(b); CELL_SAMPLE.e = (CELL_SAMPLE.d2 - CELL_SAMPLE.d1) * 0.5; CELL_SAMPLE.id = hash(ia, 1, 7);
}
// source: Tricard et al. 2019 (rad, -pi..pi)
export const WAVE_SAMPLE = { a: 0 };
export function wave(x: number, y: number, ux: number, uy: number, spread: number, s: number, tight = 1.4): number {
  COST.wave++; const g = 2.2, i0 = Math.floor(x / g), j0 = Math.floor(y / g); let re = 0, im = 0, w = 0;
  for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const h = hash(i0 + p, j0 + q, s), X = (i0 + p + bit(h, 0)) * g, Y = (j0 + q + bit(h, 10)) * g, px = x - X, py = y - Y, r = (px * px + py * py) * tight / (g * g); if (r >= tight) continue; const k = Math.exp(-r) * (1 - r / tight) ** 2, a = spread * (bit(h, 20) - 0.5) * 2, c = Math.cos(a), n = Math.sin(a), ph = 6.2831853 * ((ux * c - uy * n) * px + (uy * c + ux * n) * py + ux * X + uy * Y + 0.55 * bit(hash(h, 3, 5), 0)); re += k * Math.cos(ph); im += k * Math.sin(ph); w += k; }
  WAVE_SAMPLE.a = Math.hypot(re, im) / (w + 1e-9); return Math.atan2(im, re);
}
export const crest = (ph: number, lean: number) => { const t = ph / 6.2831853 + 0.5, c = 0.5 + 0.35 * lean; return t < c ? 0.5 - 0.5 * Math.cos(Math.PI * t / c) : 0.5 + 0.5 * Math.cos(Math.PI * (t - c) / (1 - c)); };

/** One size class of stones, top height above the ground (0: none here). */
export const STONE_SAMPLE = { h: 0, id: 0, r: 9 };
/** D: largest width, m. cover: share of places with a stone. round: 0 broken, 1 river-worn. flat: height over width. */
export function stone(x: number, y: number, D: number, cover: number, round: number, flat: number, s: number): number {
  COST.stone++; STONE_SAMPLE.h = 0; STONE_SAMPLE.r = 9; const g = D * 1.12, X = x / g, Y = y / g, i0 = Math.floor(X), j0 = Math.floor(Y);
  for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) {
    const h = hash(i0 + p, j0 + q, s); if (bit(h, 20) > cover) continue; const k = hash(h, 5, s), R = 0.5 * D * (0.55 + 0.45 * bit(k, 0)), px = (X - i0 - p - 0.5 - 0.7 * (bit(h, 0) - 0.5)) * g / R, py = (Y - j0 - q - 0.5 - 0.7 * (bit(h, 10) - 0.5)) * g / R; if (px * px + py * py > 2.2) continue;
    const a = bit(k, 10) * 6.283, c = Math.cos(a), n = Math.sin(a), asp = 1 + 0.75 * bit(k, 20), u = px * c + py * n, v = (py * c - px * n) * asp; let r = Math.sqrt(u * u + v * v); if (r > 1.35) continue;
    if (round < 1) { const m = hash(k, 9, s); let t = 0; for (let e = 0; e < 7; e++) { const w = (u * COS7[e]! + v * SIN7[e]!) / (0.74 + 0.26 * ((m >>> (e * 4)) & 15) / 15); if (w > t) t = w; } r = mix(t, r, round); }
    if (r >= 1) continue; const tilt = (1 - round) * 0.35 * ((bit(hash(k, 2, 3), 0) - 0.5) * u + (bit(hash(k, 2, 3), 10) - 0.5) * v), top = mix(Math.min(1, (1 - r) * 3.2) * (0.8 + tilt), Math.sqrt(1 - r * r), 0.35 + 0.65 * round), H = R * 2 * flat / Math.sqrt(asp) * (0.75 + 0.5 * bit(k, 5)) * (top - 0.3); if (H > STONE_SAMPLE.h) { STONE_SAMPLE.h = H; STONE_SAMPLE.id = k; STONE_SAMPLE.r = r; }
  } return STONE_SAMPLE.h;
}
const COS7 = Float64Array.from({ length: 7 }, (_, e) => Math.cos(e * 0.8976 + 0.3)), SIN7 = Float64Array.from({ length: 7 }, (_, e) => Math.sin(e * 0.8976 + 0.3));
export const PACK_SAMPLE = { h: 0, id: 0, D: 0, r: 0, seen: 0 };
export function pack(x: number, y: number, D: number, small: number, cover: number, round: number, flat: number, fp: number, s: number, grow = 1): void {
  PACK_SAMPLE.h = 0; PACK_SAMPLE.id = 0; PACK_SAMPLE.D = 0; PACK_SAMPLE.r = 1; let under = 0; for (let d = small, k = Math.round(Math.log2(D / small)); d <= D * 1.01; d *= 2, k--) { if (d < 1.6 * fp) continue; const f = smooth(1.6, 3, d / fp), h = stone(x + k * 3.7 * D, y - k * 1.9 * D, d, cover * grow ** k, round, flat, s + 31 * k) * f; if (h > 0) { const t = h + 0.35 * under; if (t > PACK_SAMPLE.h) { PACK_SAMPLE.h = t; PACK_SAMPLE.id = STONE_SAMPLE.id | 1; PACK_SAMPLE.D = d; PACK_SAMPLE.r = STONE_SAMPLE.r; } } under = PACK_SAMPLE.h; }
}
/** Beds in a pile, thickness L on average, varying three to one. BD.id of the bed, BD.t 0..1 up through it, BD.e distance to the nearest parting in units of L. */
export const BED_SAMPLE = { id: 0, t: 0, e: 0 };
export function bed(z: number, L: number, s: number): void { const u = z / L, i = Math.floor(u), b = i + 0.7 * (bit(hash(i, 3, s), 0) - 0.5) + 0.35, k = u < b ? i - 1 : i, lo = k + 0.7 * (bit(hash(k, 3, s), 0) - 0.5) + 0.35, hi = k + 1 + 0.7 * (bit(hash(k + 1, 3, s), 0) - 0.5) + 0.35; BED_SAMPLE.id = hash(k, 11, s); BED_SAMPLE.t = (u - lo) / (hi - lo); BED_SAMPLE.e = Math.min(u - lo, hi - u); }
