// Lava land: old flows over one another, ropy and rubbly, with live channels, fronts and fissures. Reads the solved land map and adds detail that follows it.
import { type Cooling, type Glow, glow, skinT } from '../planet-lava/thermal.ts';
import { W, bil, cell2, fbm, mix, n3, quad, rnd, ridge, sat, smooth, worley } from '../planet-lava/fast.ts';
import { type Land } from '../planet-lava/land.ts';
import { type Grid, type Lights, type Vol, ground } from '../planet-lava/trace.ts';

/** One flow: rough 0 ropy .. 1 rubbly; age in years; hot: seconds since the skin of its slowest parts formed (0 = cold flow). */
export interface Flow { rough: number; age: number; hot: number }
export interface LandArgs { land: Land; flows: Flow[]; qmax: number; cool: Cooling; glow: Glow; gs: Grid[]; t: number; red: number[]; toes?: number; pit?: Pit }
/** A fallen-in tube roof: a shaft of radius r with the stream running past, depth m below the rim. dir: the way the stream runs. */
export interface Pit { x: number; y: number; r: number; depth: number; dir: number[] }
const pitIn = (p: Pit, x: number, y: number) => { const a = Math.atan2(y - p.y, x - p.x); return p.r * (1 + 0.16 * n3(Math.cos(a) * 1.2, Math.sin(a) * 1.2, 4) + 0.08 * n3(Math.cos(a) * 4, Math.sin(a) * 4, 6)) + 0.25 * n3(x / 0.7, y / 0.7, 1) + 0.09 * n3(x / 0.2, y / 0.2, 3) - Math.hypot(x - p.x, y - p.y); };
const P = { id: -1, thick: 0, s: 0, dx: 0, dy: 1, q: 0, h: 0, edge: 0 };
/** Read the map with margins roughened below its cell. */
function read(A: LandArgs, x: number, y: number, fp: number): void {
  const L = A.land, c = L.size / L.n, k = 0.8 * c, wx = x + k * n3(x / 5.5, y / 5.5, 1.5) + 0.4 * k * n3(x / 1.9, y / 1.9, 2.5), wy = y + k * n3(x / 5.5, y / 5.5, 7.5) + 0.4 * k * n3(x / 1.9, y / 1.9, 8.5), u = (wx + L.size / 2) / c - 0.5, v = (wy + L.size / 2) / c - 0.5; void fp;
  if (u < 2 || v < 2 || u > L.n - 3 || v > L.n - 3) { P.id = -1; P.q = 0; P.thick = 0; P.edge = 0; P.dx = 0; P.dy = 1; P.s = 0; P.h = ground(A.gs, x, y); return; } const q = Math.round(v) * L.n + Math.round(u); P.id = L.id[q]!; P.dx = L.dx[q]!; P.dy = L.dy[q]!; P.thick = bil(L.thick, L.n, L.n, u, v); P.s = L.s[q]!; P.q = P.id < 0 ? 0 : bil(L.flux, L.n, L.n, u, v) / A.qmax;
  let e = 0; for (const o of [1, -1, L.n, -L.n]) if (L.id[q + o] !== P.id) e++; P.edge = e / 4; const e2 = Math.min(u, v, L.n - 1 - u, L.n - 1 - v) / (L.n * 0.2), w = sat(e2); P.h = mix(ground(A.gs, x, y), quad(L.h, L.n, L.n, u, v), w * w * (3 - 2 * w));
}
/** Swelling toes of ropy lava: heights in m; leaves the toe's cell in W. */
export function ropy(x: number, y: number, fp: number, id: number, dx: number, dy: number): number {
  let h = 0; const wx = x + 0.7 * n3(x / 2.2, y / 2.2, id + 0.5) + 0.2 * n3(x / 0.6, y / 0.6, id + 0.5), wy = y + 0.7 * n3(x / 2.2, y / 2.2, id + 5.5) + 0.2 * n3(x / 0.6, y / 0.6, id + 9.5);
  h += 1.5 * smooth(0.0, 0.75, fbm(x, y, id + 2, 34, 3, 0.45, fp)) ; if (fp > 1.2) return h;                                    // tumuli and swells
  cell2(wx / 0.95, wy / 0.95, id + 11); h += 0.10 * Math.sqrt(sat(W.edge * 2.6)) * smooth(0.5, 0.2, fp); cell2(wx / 3.1, wy / 3.1, id); const e = W.edge, tid = W.id; h += 0.42 * Math.sqrt(sat(e * 2.4)) * (0.5 + 0.9 * rnd(tid | 0, 2, 1));
  if (fp < 0.09 && rnd(tid | 0, 9, 1) < 0.75) { const along = -(W.dx * dx + W.dy * dy) * 3.1, across = (-W.dx * dy + W.dy * dx) * 3.1, a = along - 0.22 * across * across + 0.18 * n3(x / 0.5, y / 0.5, id); h += 0.026 * smooth(0.09, 0.03, fp) * Math.sin(a * 2 * Math.PI / (0.11 + 0.10 * rnd(tid | 0, 4, 4))) * smooth(0.02, 0.16, e) * smooth(-1.3, 0.2, along); }
  h += 0.012 * fbm(x, y, id, 0.16, 5, 0.6, fp); return h;
}
export function rubble(x: number, y: number, fp: number, id: number, k: number): number {
  let h = 0.75 * fbm(x, y, id, 7, 4, 0.6, fp); if (fp < 1.2) { h += 0.55 * ridge(x, y, id + 3, 1.7, 6, 0.62, fp); for (const [S, a] of [[1.15, 0.45], [0.42, 0.18], [0.15, 0.07]] as [number, number][]) if (fp < S * 0.4) { const j = 0.25 * S * n3(x / (0.6 * S), y / (0.6 * S), id); cell2((x + j) / S, (y - j) / S, id + (S * 90 | 0)); h += a * smooth(S * 0.4, S * 0.15, fp) * (smooth(0, 0.16, W.edge) * (0.35 + 0.9 * rnd(W.id | 0, 1, 1)) + 0.7 * (W.dx * (rnd(W.id | 0, 2, 2) - 0.5) + W.dy * (rnd(W.id | 0, 3, 3) - 0.5))); } } return h * k;
}
const tmp = [0, 0, 0];
/** Skin age (s) of the live flow here, and the share and age of open cracks. */
let Z0 = 0;                                             // height of the point: on steep fronts the pattern must run up the face too
const H = { age: 0, crack: 0, cage: 5, chan: 0 };
export function live(A: LandArgs, f: Flow, x: number, y: number, fp: number, id: number): void {
  const L = A.land, c = L.size / L.n, ch = smooth(0.10, 0.34, P.q * (1 + 0.5 * n3(x / 9, y / 9, 3.3))), down = Math.exp(P.s / 420); H.chan = ch; H.crack = 0;
  // pattern carried by the flow: step back up the stream, so rafts and streaks follow it
  let px = x, py = y; if (ch > 0) for (let i = 0; i < 6; i++) { const u = (px + L.size / 2) / c - 0.5, v = (py + L.size / 2) / c - 0.5, a = bil(L.dx, L.n, L.n, u, v), b = bil(L.dy, L.n, L.n, u, v), l = Math.hypot(a, b) || 1; px -= a / l * 5; py -= b / l * 5; }
  const raft = fbm(px, py, 4.4 + A.t * 0.02, 11, 6, 0.58, fp), shear = smooth(0.12, 0.2, P.q) * smooth(0.5, 0.26, P.q), fine = fbm(x, y, 8.8 + Z0, 2.6, 6, 0.62, fp);
  const chAge = Math.exp(Math.log(9 * down) + 4.2 * smooth(-0.35, 0.5, raft) + 1.0 * fine - 1.9 * shear);
  H.age = Math.exp(mix(Math.log(f.hot * (0.5 + 1.2 * rnd(id, 3, 1))) + 1.8 * fine, Math.log(chAge), ch));
  // gaps in rubble show the inside; most at the front and margin, where blocks tumble
  const loose = f.rough * (1 - ch) * (0.45 + 0.75 * smooth(0.1, 0.75, P.edge) + 0.5 * smooth(0.25, 0.6, fbm(x, y, 3, 13, 4, 0.6, fp))); if (loose > 0.05 && fp < 1.5) { const j = 0.42 * n3(x / 0.7, y / 0.7, Z0 / 0.6 + id); cell2((x + 0.45 * Z0) / 0.95 + j, (y + 1.15 * Z0) / 0.95 - j, id + 103); const w = (0.03 + 0.17 * loose * rnd(W.id | 0, 7, 1) ** 1.5) * (0.3 + 1.4 * sat(0.5 + n3(x / 0.5, y / 0.5, Z0 / 0.5))); H.crack = sat((w - W.edge) / (0.03 + fp / 1.15)) * loose * smooth(-0.3, 0.45, fbm(x, y, 9 + Z0 * 0.9, 3, 5, 0.65, fp) + 0.25 * loose - 0.05); H.cage = 12 + 160 * rnd(W.id | 0, 8, 1); }
  // ropy flows advance toe by toe: each toe has its own age, most of them old
  if (A.toes && f.rough < 0.5 && ch < 0.5) { ropy(x, y, 0.3, id, P.dx, P.dy); const r = rnd(W.id | 0, 5, 6); H.age = Math.min(H.age, 12 * Math.exp(9.5 * (r / A.toes) ** 0.8) * Math.exp(1.0 * fbm(x, y, 3, 0.9, 6, 0.6, fp)) * (1 + 6 * smooth(0.3, 0.0, W.edge))); }
}
export interface LandScene { height(x: number, y: number, fp: number): number; /** Colour, light it sends out by its heat, share of a mirror's. */ stuff(x: number, y: number, z: number, nz: number, fp: number, al: number[], out: number[]): number; /** Light on the walls of the shaft from the melt below, or false. */ shaft(x: number, y: number, z: number, E: number[]): boolean }
/** `make` of the old picture maker, without its light: that is the engine's. */
export function landScene(A: LandArgs): LandScene {
  const height = (x: number, y: number, fp: number) => { read(A, x, y, fp); const f = P.id >= 0 ? A.flows[P.id]! : { rough: 0.25, age: 900, hot: 0 }; let h = P.h; if (A.pit) { const d = pitIn(A.pit, x, y); if (d > 0) { const w = smooth(0, 0.55, d); if (w >= 1) return P.h - A.pit.depth; const layer = 0.62, q = w * A.pit.depth / layer + 1.3 * n3(x / 2.6, y / 2.6, 2) + 0.35 * n3(x / 0.6, y / 0.6, w * 4); h -= smooth(0, 0.1, w) * (q - (0.3 + 0.25 * n3(Math.floor(q) * 3.7, 1.5, 0.5)) * (q - Math.floor(q)) - 1.3 * n3(x / 2.6, y / 2.6, 2)) * layer; } else h += 0.25 * Math.exp(d / 1.2) * smooth(-6, 0, d); } if (fp > 3) return h; const id = P.id < 0 ? 77 : P.id, thin = P.id < 0 ? 0.6 : Math.min(1, 0.25 + P.thick / 1.5), ch = f.hot ? smooth(0.10, 0.34, P.q) : 0; if (f.rough < 1) h += (1 - f.rough) * thin * (1 - ch) * ropy(x, y, fp, id, P.dx, P.dy); if (f.rough > 0) h += f.rough * thin * (1 - 0.85 * ch) * rubble(x, y, fp, id, 1); return h; };
  const stuff = (x: number, y: number, z: number, nz: number, fp: number, al: number[], o: number[]): number => {
    read(A, x, y, fp); const wall = A.pit ? pitIn(A.pit, x, y) > 0 : false, id = P.id < 0 ? 77 : P.id, zz = wall ? z * 3 : id, f = P.id >= 0 ? A.flows[P.id]! : { rough: 0.25, age: 900, hot: 0 }, old = sat(Math.log10(1 + f.age) / 3.3), k0 = 0.72 + 0.75 * sat(0.5 + fbm(x, y, zz, wall ? 1.5 : 5, 7, 0.62, fp)), rust = smooth(0.05, 0.5, fbm(x, y, id + 30, 24, 6, 0.58, fp) + 0.5 * f.rough * old - 0.08) * (0.25 + 0.75 * old), dust = smooth(0.15, 0.6, fbm(x, y, id + 60, 40, 5, 0.55, fp) + 0.35 * (nz - 0.7)) * old * 0.6;
    const pd = A.pit ? pitIn(A.pit, x, y) : -99, deep = pd > 0.5; let gloss = (1 - f.rough) * (1 - old) * (0.45 + 0.4 * n3(x / 1.7, y / 1.7, id)); [0, 1, 2].forEach(i => { let z = mix([0.046, 0.046, 0.047][i]!, [0.098, 0.088, 0.077][i]!, old); z = mix(z, A.red[i]!, rust * 0.8); z = mix(z, [0.20, 0.165, 0.12][i]!, dust); al[i] = z * k0; }); let hot = 0; if (pd > -5 && pd < 0.5) { const st = smooth(-5, -0.2, pd) * smooth(-0.1, 0.4, fbm(x, y, 12, 2.2, 6, 0.6, fp)); al[0] = mix(al[0]!, 0.42, st * 0.55); al[1] = mix(al[1]!, 0.36, st * 0.55); al[2] = mix(al[2]!, 0.17, st * 0.55); }
    if (deep) { const X = (x * A.pit!.dir[0]! + y * A.pit!.dir[1]!), Y = -x * A.pit!.dir[1]! + y * A.pit!.dir[0]!; const n = fbm(X / 3.2 + 0.5 * n3(X / 3, Y / 1.4, 5), Y, 2 + A.t, 1.5, 6, 0.6, fp); glow(A.glow, skinT(A.cool, Math.exp(1.1 + 5.5 * smooth(0.0, 0.6, n))), o); al.splice(0, 3, 0, 0, 0); return 0; }
    if (f.hot) { Z0 = z; live(A, f, x, y, fp, id); const T = skinT(A.cool, H.age); glow(A.glow, T, o, 1 - H.crack); if (H.crack > 0) glow(A.glow, skinT(A.cool, H.cage), o, H.crack); hot = smooth(700, 1000, T); if (T < 800) gloss = Math.max(gloss, 0.5 * (1 - f.rough)); for (let c = 0; c < 3; c++) al[c]! *= 1 - 0.3 * hot; }
    return gloss;
  };
  const shaft = (x: number, y: number, z: number, E: number[]): boolean => { const pd = A.pit ? pitIn(A.pit, x, y) : -99; if (pd <= 0) return false; read(A, x, y, 0.5); const g = Math.PI * 0.42 * (0.55 + 0.9 * sat(0.5 + n3(x, y, z * 2.2))) * Math.exp(-(z - P.h + A.pit!.depth) / (1.3 * A.pit!.r)); tmp.fill(0); glow(A.glow, skinT(A.cool, 7), tmp); for (let c = 0; c < 3; c++) E[c] = g * tmp[c]!; return true; };
  return { height, stuff, shaft };
}
/** Live flow as patches of light, blocks of b cells. */
export function flowLights(A: LandArgs, b = 10): Lights {
  const L = A.land, c = L.size / L.n, out: number[] = [], o = [0, 0, 0]; const all: { l: number; v: number[] }[] = []; for (let J = 0; J + b <= L.n; J += b) for (let I = 0; I + b <= L.n; I += b) { const s = [0, 0, 0]; let k = 0, X = 0, Y = 0, Z = 0, up = 0; for (let j = J; j < J + b; j += 2) for (let i = I; i < I + b; i += 2) { const q = j * L.n + i, w = L.id[q]!; if (w < 0 || !A.flows[w]!.hot) continue; const x = (i + 0.5) * c - L.size / 2, y = (j + 0.5) * c - L.size / 2; read(A, x, y, 1); if (P.id !== w) continue; Z0 = L.h[q]!; live(A, A.flows[w]!, x, y, 0.5, w); o.fill(0); glow(A.glow, skinT(A.cool, H.age), o, 1 - H.crack); if (H.crack > 0) glow(A.glow, skinT(A.cool, H.cage), o, H.crack); for (let e = 0; e < 3; e++) s[e]! += o[e]!; k++; up += H.chan; X += x; Y += y; Z += L.h[q]!; } if (!k) continue; const a = 4 * c * c; all.push({ l: s[0]!, v: [X / k, Y / k, Z / k + 0.4, 0, 0, up / k > 0.4 ? 1 : 0, s[0]! * a * (up / k > 0.4 ? 1 : 2), s[1]! * a * (up / k > 0.4 ? 1 : 2), s[2]! * a * (up / k > 0.4 ? 1 : 2), k * a] }); }
  all.sort((p, q) => q.l - p.l); for (const p of all.slice(0, 90)) out.push(...p.v); return Float32Array.from(out);
}
/** Fume over a line of vents, leaning with the wind. */
export interface Vent { x: number; y: number; z: number; r: number; k: number }
export function fume(a: { v: Vol; vents: Vent[]; t: number; wind: number[]; rise: number; gs: Grid[]; low: number; scale: number }, k0: number, k1: number): void {
  const { v } = a; for (let k = k0; k < k1; k++) for (let j = 0; j < v.ny; j++) for (let i = 0; i < v.nx; i++) { const x = v.x0 + (i + 0.5) * v.dx, y = v.y0 + (j + 0.5) * v.dx, z = v.z0 + (k + 0.5) * v.dz, g = ground(a.gs, x, y), o = (k * v.ny + j) * v.nx + i; if (z < g && a.scale === 1) { v.rho[o] = 0; continue; } let s = 0;
    const wx = 1 / (46 * a.scale), n0 = n3(x * wx, y * wx, (z - a.rise * a.t) * wx), n1 = n3(x * wx + 7, y * wx, (z - a.rise * a.t) * wx); for (const q of a.vents) { const h = z - q.z; if (h < 0) continue; const T = h / a.rise * (1 + h / 900), X = x - q.x - a.wind[0]! * T + 0.12 * h * n0, Y = y - q.y - a.wind[1]! * T + 0.12 * h * n1, r = q.r + 0.17 * h, e = (X * X + Y * Y) / (r * r); if (e < 5) s += q.k * Math.exp(-1.6 * e) * (q.r / r) ** 1.35; }
    if (s > 1e-6) { const t = a.rise * a.t, w = x - a.wind[0]! * (z / a.rise), w2 = y - a.wind[1]! * (z / a.rise), n = 1.1 * fbm(w, w2, z - t, 85 * a.scale, 7, 0.64, v.dx); s *= 2.0 * smooth(-0.75, 0.85, 1.15 * n + 0.45 * (0.55 - worley(w / 52 / a.scale, w2 / 52 / a.scale, (z - t) / 60 / a.scale, 3)) + 0.35 * Math.exp(-(z - g) / 60 / a.scale)) ** 1.5; } v.rho[o] = s + a.low * Math.exp(-(z - g) / 45) * (0.7 + 0.6 * n3(x / 160, y / 160, z / 60)); }
}
