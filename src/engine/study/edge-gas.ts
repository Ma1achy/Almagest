/**
 * A cloud's edge lit by a hot star: tools/objects/molecules/scene.py with the rules of chem.py, line by line. The volume is a stack of planes through or
 * beside the star; star columns are followed inside each plane. The gas light is read from tables of the exact solvers (edge.json, written by tools/study/edge.py).
 */
import data from './edge/map.json';

const PC = 3.0857e18, Q0 = 10 ** 49.1, G_1PC = 2.6e3, CAB = 1.6e-4, OAB = 3.2e-4, AV_H = 1 / 1.87e21, C = 2.99792458e10, R_H2 = 3e-17, D0 = 3.4e-11, PUMP = 9;
export const WIDTH_PC = 2.4, DEPTH_PC = 1.1, EDGE_LINES = 11, EDGE_RADIO = 6;
const { exp, log, sqrt, max, min, floor, abs } = Math;

const COS = Float64Array.from({ length: 1024 }, (_, i) => Math.cos(i / 1023 * 2 * Math.PI)), SIN = Float64Array.from({ length: 1024 }, (_, i) => Math.sin(i / 1023 * 2 * Math.PI));
function corner(i: number, j: number, k: number, sd: number, x: number, y: number, z: number) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647) + Math.imul(sd, 1274126177)) >>> 0;
  h = Math.imul(h ^ h >>> 13, 1274126177) >>> 0; h = Math.imul(h ^ h >>> 15, 2246822519) >>> 0; h = (h ^ h >>> 16) >>> 0;
  const t = h & 1023, q = (h >>> 10 & 1023) / 511.5 - 1, r = sqrt(max(1 - q * q, 0));
  return COS[t]! * r * x + SIN[t]! * r * y + q * z;
}
export function noise(x: number, y: number, z: number, sd: number) {
  const i = floor(x), j = floor(y), k = floor(z), a = x - i, b = y - j, c = z - k, u = a ** 3 * (a * (a * 6 - 15) + 10), v = b ** 3 * (b * (b * 6 - 15) + 10), w = c ** 3 * (c * (c * 6 - 15) + 10);
  let o = 0;
  for (let p = 0; p < 2; p++) for (let q = 0; q < 2; q++) for (let r = 0; r < 2; r++) o += (p ? u : 1 - u) * (q ? v : 1 - v) * (r ? w : 1 - w) * corner(i + p, j + q, k + r, sd, a - p, b - q, c - r);
  return o * 1.55;
}
function fbm(x: number, y: number, z: number, sd: number, n: number, gain: number) {
  let o = 0, a = 1, t = 0;
  for (let i = 0; i < n; i++) { o += a * noise(x, y, z, sd + i); t += a * a; a *= gain; const X = 2.03 * (.8 * x + .6 * y), Y = 2.03 * (-.6 * x + .8 * y) + 7.1; x = X; y = Y; z = 2.03 * z + 3.7; }
  return o / sqrt(t);
}
/** Hydrogen density of the unlit cloud (cm-3); x to the right, y down, z away, in pc. */
function cloud(x: number, y: number, z: number, fine: number) {
  const wx = .16 * fbm(1.7 * x, 1.7 * y, 1.7 * z, 31, 4, .5), wy = .16 * fbm(1.7 * x + 9, 1.7 * y, 1.7 * z, 41, 4, .5), d = .62 * (x - 1.18) + .80 * (y - .62) + .25 * abs(z) ** 1.5 + wx + wy, X = x + wx, Y = y + wy;
  const f = fbm(2.6 * X, 2.6 * Y, 2.6 * z, 1, fine, .62), r = 1 - abs(fbm(3.4 * X + 5, 3.4 * Y, 3.4 * z, 61, fine - 1, .6)) * 1.9;
  return exp(log(5200) + 1.45 * f + .9 * r - .7) / (1 + exp(-(d + .02) / .05)) + 4;
}

// ---- chem.py
const shield = (N: number, b = 2) => { const x = N / 5e14; return .965 / (1 + x / b) ** 2 + .035 / sqrt(1 + x) * exp(-8.5e-4 * sqrt(1 + x)); };
const h2Share = (n: number, G: number, N: number) => 1 / (1 + D0 * G * shield(N) / (2 * R_H2 * n));
const carbon3 = new Float64Array(3);
function carbon(n: number, G: number, Av: number, xH2: number, NH2: number, NCO: number) {
  const g = G * exp(-.7 * Av), gc = G * exp(-1.2 * Av), th = 1 / (1 + (NCO / 3e14) ** .6) * exp(-(NH2 / 2.6e21)), co = 1.2e-10 * g * th, chx = 5e-10 * g;
  const beta = 5e-10 * OAB / (5e-10 * OAB + chx / max(n * xH2 / 2, 1e-10)), form = 5e-16 * n * xH2 / 2 * beta, f = form / (form + co + 1e-17), ion = 2.1e-10 * gc + 1e-16, rec = 1.8e-11 * n * CAB + 3e-15 * n, cp = ion / (ion + rec);
  carbon3[0] = (1 - f) * cp; carbon3[1] = (1 - f) * (1 - cp); carbon3[2] = f;
}
function ice(n: number, G: number, Td: number) { const stick = n * OAB * .25 * 1.45e4 * sqrt(30 / 16), off = 1e-3 * 1e8 * G / 4 + 1e10 * exp(-4800 / Td + 11.5); return stick / (stick + off + 1e-6 * n); }
export function pdrT(n: number, G: number, xH2: number, xCp: number, xO: number) {
  let a = log(8), b = log(8000); const Td = 12.2 * max(G, 1e-3) ** .2 + 5;
  for (let it = 0; it < 34; it++) {
    const t = .5 * (a + b), T = exp(t), ne = n * (xCp + 1e-6), X = max(G, 1e-6) * sqrt(T) / ne, eps = 4.87e-2 / (1 + 4e-3 * X ** .73) + 3.65e-2 * (T / 1e4) ** .7 / (1 + 2e-4 * X);
    let heat = 1.3e-24 * eps * G + 3e-27; const gd = 1e-12 * sqrt(T) * exp(-1000 / T) * (1 - xH2) + 1.4e-12 * sqrt(T) * exp(-18100 / (T + 1200)) * xH2 / 2;
    heat += PUMP * R_H2 * n * (1 - xH2) * 3.2e-12 * n * gd / (n * gd + 2e-7) * .5;
    const cH = 7.6e-10 * (T / 100) ** .14 * (1 - xH2) + 3.8e-10 * (T / 100) ** .14 * xH2 / 2, c = cH * n + 8.629e-6 / sqrt(T) * 2.15 / 4 * ne, up = c * 2 * exp(-91.2 / T);
    let cool = xCp * up / (up + c + 2.3e-6) * 2.3e-6 * 1.26e-14 / 1.5;
    const q1 = 9.2e-11 * (T / 100) ** .67 * n, q2 = 4.3e-11 * (T / 100) ** .8 * n, x1 = .6 * exp(-227.7 / T), f1 = q1 * x1 / (q1 * (1 + x1) + 8.9e-5 * .3); cool += xO * f1 * 8.9e-5 * .3 * 3.14e-14;
    const x2 = .2 * exp(-326.6 / T), f2 = q2 * x2 / (q2 * (1 + x2) + 1.75e-5); cool += xO * f2 * 1.75e-5 * 1.37e-14;
    cool += 3.8e-33 * sqrt(T) * (T - Td) * (1 - .8 * exp(-75 / T)) * n + xH2 * (1 - xCp / 3e-4) * 2.5e-27 * n / (n + 600) * (T / 10) ** 2.4;
    if (heat > cool) a = t; else b = t;
  }
  return exp(.5 * (a + b));
}

// ---- tables
interface Packed { size: number[]; enc: string; scale: number[]; b64: string }
interface Sheet { size: number[]; log: boolean; scale: number[]; t: Float32Array }
const open = (p: Packed): Sheet => { const s = atob(p.b64), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); return { size: p.size, log: p.enc === 'log', scale: p.scale, t: new Float32Array(b.buffer) }; };
let sheets: Record<'neb' | 'co' | 'hco' | 'hot' | 'casc', Sheet> | null = null;
/** sheets.py read(): along three axes [first, step, number], stored encoded and decoded after the blend. */
function read(s: Sheet, ax: number[][], x: number, y: number, z: number, out: Float64Array) {
  const at = (v: number, g: number[]) => { const t = min(g[2]! - 1, max(0, (v - g[0]!) / g[1]!)), i = min(floor(t), g[2]! - 2); return [i, t - i] as const; };
  const [i, a] = at(x, ax[0]!), [j, b] = at(y, ax[1]!), [k, c] = at(z, ax[2]!), J = s.size[1]!, K = s.size[2]!, N = s.size[3]!;
  for (let n = 0; n < N; n++) out[n] = 0;
  for (let q = 0; q < 8; q++) { const w = (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? c : 1 - c); if (!w) continue; const o = (((i + (q & 1)) * J + j + (q >> 1 & 1)) * K + k + (q >> 2)) * N; for (let n = 0; n < N; n++) out[n]! += w * s.t[o + n]!; }
  for (let n = 0; n < N; n++) out[n] = (s.log ? 2 ** out[n]! : out[n]! ** 2) * s.scale[n]!;
}

export interface EdgePlane { lines: Float32Array; radio: Float32Array; dust: Float32Array }
/** How a picture W wide is laid out (run()). */
export function edgeShape(W: number) {
  const H = Math.trunc(W * 9 / 16), px = WIDTH_PC / W, xs = .17 * WIDTH_PC, ys = .20 * WIDTH_PC * 9 / 16, GW = Math.trunc(W * 1.18), GH = Math.trunc(H * 1.3), nr = Math.trunc((Math.hypot(GW * px - xs, GH * px - ys) + 5 * px) / px);
  return { W, H, px, xs, ys, GW, GH, nr, nth: 4 * nr };
}
/**
 * One plane at depth z: light per pc of depth in each of the eleven bands (with the starlight its dust scatters) and six radio lines, in the old
 * pictures' units over a pc, and its dust in magnitudes of A_V per pc.
 */
export function edgePlane(z: number, W: number, fine = 7): EdgePlane {
  sheets ??= { neb: open(data.neb), co: open(data.co), hco: open(data.hco), hot: open(data.hot), casc: open(data.casc) };
  const T = sheets, { H, px, xs, ys, GW, GH, nr, nth } = edgeShape(W), dr = px, aB = 2.59e-13 * .8 ** -.83;
  const L0 = new Float32Array(GW * GH), tex = new Float32Array(GW * GH);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const x = (i + .5) * px, y = (j + .5) * px; L0[j * GW + i] = log(cloud(x, y, z, fine)); tex[j * GW + i] = fbm(5 * x, 5 * y, 5 * z, 91, fine, .6); }
  const bil = (A: Float32Array, x: number, y: number) => {
    x = min(max(x, 0), GW - 1.001); y = min(max(y, 0), GH - 1.001); const i = Math.trunc(x), j = Math.trunc(y), f = x - i, g = y - j, o = j * GW + i;
    return (1 - g) * ((1 - f) * A[o]! + f * A[o + 1]!) + g * ((1 - f) * A[o + GW]! + f * A[o + GW + 1]!);
  };
  // plane(): density, share of ionising light left (0 in neutral gas), G, T, H2 share, C+, CO, ice, Av from the star, on (angle, radius).
  const F = Array.from({ length: 9 }, () => new Float32Array(nth * nr)), n0 = new Float64Array(nr);
  for (let t = 0; t < nth; t++) {
    const th = 2 * Math.PI * (t + .5) / nth, cx = Math.cos(th), sy = Math.sin(th), base = t * nr; let N = 0, end = nr, front = -1;
    for (let i = 0; i < nr; i++) {
      const r = (i + .5) * dr, x = (xs + r * cx) / px - .5, y = (ys + r * sy) / px - .5;
      if (x < -3 || y < -3 || x > GW + 2 || y > GH + 2) { end = i; break; }
      n0[i] = exp(bil(L0, x, y));
      if (front < 0) { N += n0[i]! * dr * PC; if (N > 5.5e21 * (.12 + r * r / (r * r + .6))) front = i; }
    }
    const hit = front >= 0; if (!hit) front = end;
    const rf = (front + .5) * dr, R2f = rf * rf + z * z, h = .11 * max(sqrt(R2f), .2); let absorbed = 1e-9, nII = 0;
    if (hit) nII = sqrt(Q0 / (4 * Math.PI * R2f * PC * PC) / (aB * h * PC * .5));
    for (let i = 0; i < front; i++) {
      const r = (i + .5) * dr, e = (rf - r) / h, q = bil(tex, (xs + r * cx) / px - .5, (ys + r * sy) / px - .5), R2 = r * r + z * z;
      // A wind keeps the gas round the star thin.
      n0[i] = (38 + nII * (.72 * exp(-e) + .28 / (1 + e) ** 2)) * exp(.55 * q) * (.04 + .96 * (1 - exp(-((R2 / .16) ** 1.5)))); absorbed += aB * n0[i]! ** 2 * 4 * Math.PI * R2 * dr * PC ** 3;
    }
    const k = hit ? min(sqrt(.985 * Q0 / absorbed), 3) : min(1, sqrt(.97 * Q0 / absorbed)); let left = 1, Av = 0, NH2 = 0, NCO = 0;
    for (let i = 0; i < end; i++) {
      const r = (i + .5) * dr, R2 = r * r + z * z, o = base + i;
      if (i < front && left > 2e-3) {
        const n = n0[i]! * k; F[0]![o] = n; F[1]![o] = left; left -= aB * n * n * 4 * Math.PI * R2 * dr * PC ** 3 / Q0; F[2]![o] = G_1PC / R2 * exp(-1.8 * Av); F[3]![o] = 8000; F[8]![o] = Av; Av += n * dr * PC * AV_H * .5;
      } else {
        const n = i >= front ? n0[i]! : n0[i]! * k * 20; Av += .5 * n * dr * PC * AV_H; const G = G_1PC / R2 * exp(-1.8 * Av) + .5, x2 = h2Share(n, G, NH2);
        carbon(n, G, Av, x2, NH2, NCO); const co = carbon3[2]!, fz = ice(n, G, 12.2 * G ** .2 + 5);
        F[0]![o] = n; F[2]![o] = G; F[4]![o] = x2; F[5]![o] = carbon3[0]!; F[6]![o] = co * (1 - .55 * fz); F[7]![o] = fz; F[8]![o] = Av;
        const dN = n * dr * PC; NH2 += .5 * x2 * dN; NCO += CAB * co * dN; Av += .5 * dN * AV_H;
      }
    }
    for (let i = end; i < nr; i++) for (let f = 0; f < 9; f++) F[f]![base + i] = end > 0 ? F[f]![base + end - 1]! : 0;
  }
  // to_image() and light(). Ionised and neutral gas are not blended: a pixel takes the kind of its nearest cell.
  const NB = EDGE_LINES, lines = new Float32Array(H * W * NB), radio = new Float32Array(H * W * EDGE_RADIO), dust = new Float32Array(H * W), O = new Float64Array(9), J = new Float64Array(NB), a11 = new Float64Array(NB), b11 = new Float64Array(NB), two = new Float64Array(2), one = new Float64Array(1);
  const row = (left: number) => { const L = data.left; if (left >= L[0]!) return 0; for (let i = 1; i < L.length; i++) if (left >= L[i]!) return i - (left - L[i]!) / (L[i - 1]! - L[i]!); return L.length - 1; };
  const nU = data.du.length, glow = (kind: number, b: number, lu: number) => { let i = 0; while (i < nU - 2 && lu >= data.du[i + 1]!) i++; const f = min(1, max(0, (lu - data.du[i]!) / (data.du[i + 1]! - data.du[i]!))), o = (kind * nU + i) * NB + b; return exp((1 - f) * data.db[o]! + f * data.db[o + NB]!); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = (i + .5) * px - xs, y = (j + .5) * px - ys, r = min(max(sqrt(x * x + y * y) / dr - .5, 0), nr - 1.001), turn = Math.atan2(y, x) / (2 * Math.PI), t = (turn - floor(turn)) * nth - .5, a = Math.trunc(r), f = r - a, b = floor(t), g = t - b, b0 = (b + nth) % nth, b1 = (b + 1) % nth;
    const near = F[1]![(g > .5 ? b1 : b0) * nr + a + (f > .5 ? 1 : 0)]! > 0; let w = 0; O.fill(0);
    for (let q = 0; q < 4; q++) { const o = (q & 2 ? b1 : b0) * nr + a + (q & 1), wt = (q & 1 ? f : 1 - f) * (q & 2 ? g : 1 - g); if (F[1]![o]! > 0 === near) { w += wt; for (let k = 0; k < 9; k++) O[k]! += wt * F[k]![o]!; } }
    // Stored in single precision by the old program between its steps.
    for (let k = 0; k < 9; k++) O[k] = Math.fround(O[k]! / w);
    if (!near) O[3] = Math.fround(pdrT(O[0]!, O[2]!, O[4]!, CAB * O[5]!, OAB));
    const n = O[0]!, left = O[1]!, G = O[2]!, Tg = O[3]!, x2 = O[4]!, cp = O[5]!, co = O[6]!, at = j * W + i, d2 = x * x + y * y + z * z, lu = Math.log10(max(G / 1.14, .1)); J.fill(0);
    if (near) {
      const phi = Q0 * left / (4 * Math.PI * d2 * PC ** 2);
      read(T.neb, [data.rows, data.u, data.v], row(left), Math.log10(phi / n / C), Math.log10(n), a11); for (let q = 0; q < NB; q++) J[q] = a11[q]! * n * n;
      radio[at * 6 + 3] = 6.8e-38 * 8000 ** -.5 * 5.2 * n ** 2 * 1.1;
    } else {
      const pump = PUMP * R_H2 * n * (1 - x2), lt = Math.log10(Tg); read(T.hot, data.ht, lt, Math.log10(n), x2, a11); read(T.casc, data.ht, lt, Math.log10(n), x2, b11); for (let q = 0; q < NB; q++) J[q] = (a11[q]! + pump * b11[q]!) * n;
      const grad = .9 / PC * sqrt(max(n, 1) / 1e3) + 1 / PC, Y = CAB * co * n;
      if (Y > 1e-7) {
        const l2 = Math.log10(max(n * x2 / 2, 1)), col = Y / grad, ch = 2e-5 * Y, cl = ch / grad;
        read(T.co, data.gt, lt, l2, Math.log10(col), two); read(T.hco, data.gt, lt, l2, Math.log10(cl) + 4, one); radio[at * 6] = two[0]! * Y; radio[at * 6 + 1] = two[1]! * Y; radio[at * 6 + 2] = one[0]! * ch;
      }
      const cH = 7.6e-10 * (Tg / 100) ** .14 * (1 - x2) + 3.8e-10 * (Tg / 100) ** .14 * x2 / 2, c = n * cH / 2.3e-6, up = c * 2 * exp(-91.2 / Tg);
      radio[at * 6 + 4] = up / (up + 1 + c) * CAB * cp * n * 2.3e-6 * 1.26e-14; radio[at * 6 + 5] = n * (1 - x2);
    }
    for (let q = 0; q < NB; q++) if (data.dust[q]) J[q]! += glow(near ? 1 : 0, q, lu) * n;
    const dA = n * (near ? .5 : 1) * AV_H; dust[at] = dA * PC;
    for (let q = 0; q < NB; q++) { const kx = data.kext[q]! * .921; lines[at * NB + q] = PC * (J[q]! / (4 * Math.PI) + data.albedo[q]! * kx * dA * data.star[q]! * exp(-kx * O[8]!) / (4 * Math.PI * d2 * PC ** 2) / (4 * Math.PI)); }
    for (let q = 0; q < 6; q++) radio[at * 6 + q]! *= PC / (4 * Math.PI);
  }
  return { lines, radio, dust };
}
