/** Reads the hidden mark: finds the tile's grid, straightens the picture onto it, folds all tiles into one and decodes. */
import { fft2 } from '../fft';
import { TILES } from './mark';
import { cleanAll, lean, power, search, sharpen, type Guess } from './find';
import { planes, resizePlanes, type Clean, type Planes } from './planes';
import { layout, PILOT_GAIN, PILOTS, shape, SPACE, TILE, RMIN, RMAX, type LayerName } from '../tile';
import { decodeLayer, type Layers } from '../words';

/** From tile coordinates (one tile = 1) to pixels: x = (a u + b v + c) / (g u + h v + 1), y = (d u + e v + f) / (same). */
export type Map8 = [number, number, number, number, number, number, number, number];
export interface Found extends Partial<Layers> { core: Uint8Array; map: Map8; /** Pixels of the picture given, along one tile. */ period: number; turn: number; mirror: boolean; /** Agreement of the pilots, in noise units. */ sure: number }

interface Block { u: number; v: number; re: Float32Array[]; im: Float32Array[] }
const place = (m: Map8, u: number, v: number): [number, number] => { const w = m[6] * u + m[7] * v + 1; return [(m[0] * u + m[1] * v + m[2]) / w, (m[3] * u + m[4] * v + m[5]) / w]; };
function inverse(m: Map8, x: number, y: number): [number, number] {
  const a = m[0] - x * m[6], b = m[1] - x * m[7], c = x - m[2], d = m[3] - y * m[6], e = m[4] - y * m[7], f = y - m[5], q = a * e - b * d;
  return [(c * e - b * f) / q, (a * f - c * d) / q];
}

/** The clean planes read off along the map tile by tile, and their waves. */
function blocks(p: Planes, parts: Clean[], m: Map8, most = Infinity, round?: [number, number]): Block[] {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, y] of [[0, 0], [p.w, 0], [0, p.h], [p.w, p.h]] as const) {
    const [u, v] = inverse(m, x, y); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const out: Block[] = [];
  if (!((u1 - u0) * (v1 - v0) < 1600)) return out;
  let list: [number, number][] = [];
  for (let v = Math.floor(v0); v < v1; v++) for (let u = Math.floor(u0); u < u1; u++) list.push([u, v]);
  if (list.length > most) {
    // Only the windows round the liveliest place, told by a few samples of each.
    if (round) list = list.sort((a, b) => Math.hypot(a[0] + .5 - round[0], a[1] + .5 - round[1]) - Math.hypot(b[0] + .5 - round[0], b[1] + .5 - round[1])).slice(0, most);
    else {
    const live = list.map(([u, v]) => { let s = 0; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const [x, y] = place(m, u + (i + .5) / 8, v + (j + .5) / 8); if (x >= 0 && y >= 0 && x < p.w && y < p.h) s += Math.min(4, Math.abs(parts[0]!.data[(y | 0) * p.w + (x | 0)]!)); } return s; });
    let U = 0, V = 0, T = 1e-9; list.forEach(([u, v], i) => { U += u * live[i]!; V += v * live[i]!; T += live[i]!; }); U /= T; V /= T;
    list = list.sort((a, b) => Math.hypot(a[0] - U, a[1] - V) - Math.hypot(b[0] - U, b[1] - V)).slice(0, most);
    }
  }
  for (const [u, v] of list) {
    const grids = parts.map(() => new Float32Array(TILE * TILE)); let n = 0;
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const uu = u + i / TILE, vv = v + j / TILE, w = m[6] * uu + m[7] * vv + 1;
      const x = (m[0] * uu + m[1] * vv + m[2]) / w - .5, y = (m[3] * uu + m[4] * vv + m[5]) / w - .5;
      if (!(x >= 0 && y >= 0 && x < p.w - 1 && y < p.h - 1)) continue;
      const a = x | 0, b = y | 0, fx = x - a, fy = y - b, o = b * p.w + a; n++;
      for (let k = 0; k < parts.length; k++) {
        const s = parts[k]!.data;
        grids[k]![j * TILE + i] = ((s[o]! * (1 - fx) + s[o + 1]! * fx) * (1 - fy) + (s[o + p.w]! * (1 - fx) + s[o + p.w + 1]! * fx) * fy);
      }
    }
    if (n < TILE * TILE * .04) continue;
    const re: Float32Array[] = [], im: Float32Array[] = [];
    for (let k = 0; k < parts.length; k += 2) {
      const r = grids[k]!, q = grids[k + 1] ?? new Float32Array(TILE * TILE); fft2(r, q, TILE, -1, TILE, RMAX);
      const a = new Float32Array(TILE * TILE), b = new Float32Array(a.length), c = new Float32Array(a.length), d = new Float32Array(a.length);
      for (let l = 0; l <= RMAX; l++) for (let kk = -RMAX; kk <= RMAX; kk++) {
        const s = l * TILE + (kk & TILE - 1), t = (-l & TILE - 1) * TILE + (-kk & TILE - 1);
        a[s] = (r[s]! + r[t]!) / 2; b[s] = (q[s]! - q[t]!) / 2; c[s] = (q[s]! + q[t]!) / 2; d[s] = (r[t]! - r[s]!) / 2;
      }
      re.push(a, c); im.push(b, d);
    }
    out.push({ u: u + .5, v: v + .5, re: re.slice(0, parts.length), im: im.slice(0, parts.length) });
  }
  return out;
}

const RINGS = 5, ringOf = (r: number) => Math.min(RINGS - 1, Math.max(0, (r - RMIN) / (RMAX - RMIN) * RINGS | 0));
/** Noise power of one wave of one window, by plane and ring, from the data waves. */
function noise(bs: Block[], planesN: number): Float64Array[] {
  const L = layout();
  return Array.from({ length: planesN }, (_, p) => {
    const s = new Float64Array(RINGS), n = new Float64Array(RINGS);
    for (let i = 0; i < L.dataK.length; i += 3) {
      const k = L.dataK[i]!, l = L.dataL[i]!, j = l * TILE + (k & TILE - 1), r = ringOf(Math.hypot(k, l));
      for (const b of bs) { s[r]! += b.re[p]![j]! ** 2 + b.im[p]![j]! ** 2; n[r]!++; }
    }
    return s.map((v, r) => v / n[r]!);
  });
}
/** The pilots of every window, all planes joined at their best weights, turned so that a perfect fit has phase 0. */
interface Pilots { k: Float64Array; l: Float64Array; u: Float64Array; v: Float64Array; re: Float64Array; im: Float64Array; n: number; /** Expected size of the sum when only noise is there. */ noise: number }
function pilots(bs: Block[], parts: Clean[]): Pilots {
  const L = layout(), no = noise(bs, parts.length), n = bs.length, re = new Float64Array(n * PILOTS), im = new Float64Array(n * PILOTS);
  let sum = 0;
  for (let z = 0; z < PILOTS; z++) {
    const k = L.pilotK[z]!, l = L.pilotL[z]!, j = l * TILE + (k & TILE - 1), R = Math.hypot(k, l), q = L.pilotQ[z]!, c = [1, 0, -1, 0][q]!, s = [0, 1, 0, -1][q]!;
    for (let p = 0; p < parts.length; p++) {
      const v = no[p]![ringOf(R)]!; if (!(v > 0)) continue;
      const g = parts[p]!.gain * shape(R) / v; 
      bs.forEach((b, i) => { const a = b.re[p]![j]!, d = b.im[p]![j]!; re[i * PILOTS + z]! += g * (a * c + d * s); im[i * PILOTS + z]! += g * (d * c - a * s); });
      sum += n * g * g * v;
    }
  }
  return { k: Float64Array.from(L.pilotK), l: Float64Array.from(L.pilotL), u: Float64Array.from(bs, b => b.u), v: Float64Array.from(bs, b => b.v), re, im, n, noise: Math.sqrt(sum) };
}
/** Sum over windows for each pilot after a small change of the map: u -> u + D (u, v). */
function gather(P: Pilots, D: readonly number[], re: Float64Array, im: Float64Array): number {
  let all = 0;
  for (let z = 0; z < PILOTS; z++) {
    const k = P.k[z]!, l = P.l[z]!, a = -2 * Math.PI * (k * D[0]! + l * D[2]!), b = -2 * Math.PI * (k * D[1]! + l * D[3]!);
    let x = 0, y = 0;
    for (let i = 0; i < P.n; i++) {
      const f = a * P.u[i]! + b * P.v[i]!, c = Math.cos(f), s = Math.sin(f), r = P.re[i * PILOTS + z]!, q = P.im[i * PILOTS + z]!;
      x += r * c - q * s; y += r * s + q * c;
    }
    re[z] = x; im[z] = y; all += x * x + y * y;
  }
  return all;
}
/** m after u is replaced by u + D u + t (a small change on the tile side). */
function changed(m: Map8, D: readonly number[], t: readonly number[], q: readonly number[] = [0, 0]): Map8 {
  // The picture's waves lie at u' = u + D u + t + u (q . u); the new map must take u' to where the old took u.
  const A = [[m[0], m[1], m[2]], [m[3], m[4], m[5]], [m[6], m[7], 1]];
  const B = [[1 + D[0]!, D[1]!, t[0]!], [D[2]!, 1 + D[3]!, t[1]!], [-q[0]!, -q[1]!, 1]];
  // Inverse of B by cofactors, then A B^-1.
  const c = (i: number, j: number) => { const r = [0, 1, 2].filter(x => x !== j), s = [0, 1, 2].filter(x => x !== i); return ((i + j) & 1 ? -1 : 1) * (B[r[0]!]![s[0]!]! * B[r[1]!]![s[1]!]! - B[r[0]!]![s[1]!]! * B[r[1]!]![s[0]!]!); };
  const out: number[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out.push(A[i]![0]! * c(0, j) + A[i]![1]! * c(1, j) + A[i]![2]! * c(2, j));
  return out.slice(0, 8).map(v => v / out[8]!) as Map8;
}

const mapOf = (p: Planes, g: Guess): Map8 => { const c = Math.cos(g.turn) * g.period, s = Math.sin(g.turn) * g.period, e = g.mirror ? -1 : 1; return [c * e, -s, p.w / 2, s * e, c, p.h / 2, 0, 0]; };
/** For a slanted picture: pieces of about three tiles, each with a spectrum of its own, best first. */
function pieces(p: Planes, parts: Clean[], g: Guess): Map8[] {
  const side = Math.min(1024, Math.round(g.period * 3)), w = Math.min(side, p.w), h = Math.min(side, p.h), n = side > 512 ? 1024 : 512, out: { m: Map8; s: number }[] = [];
  for (const [fx, fy] of [[.5, .5], [.25, .35], [.75, .65]] as const) {
    const x0 = Math.round((p.w - w) * fx), y0 = Math.round((p.h - h) * fy);
    const cut = (s: Float32Array) => { const o = new Float32Array(w * h); for (let y = 0; y < h; y++) o.set(s.subarray((y0 + y) * p.w + x0, (y0 + y) * p.w + x0 + w), y * w); return o; };
    const q: Planes = { w, h, y: p.y, c: p.c, a: null }, c = parts.map(k => ({ ...k, data: cut(k.data) })), S = power(q, c, n), [a, b, d, e] = lean(S, n, g);
    const m: Map8 = [a, b, x0 + w / 2, d, e, y0 + h / 2, 0, 0], f = fit(p, parts, m, 6);
    if (f) out.push({ m: f.map, s: f.sure });
  }
  return out.sort((a, b) => b.s - a.s).map(o => o.m);
}
interface Fit { map: Map8; sure: number }
/** From a guess good to about four thousandths to a map good to a small share of the shortest wave. */
function fit(p: Planes, parts: Clean[], from: Map8, most = 100): Fit | null {
  let map = from;
  const P = pilots(blocks(p, parts, map, most, most < 20 ? inverse(map, from[2], from[5]) : undefined), parts);
  if (!P.n) return null;
  let U = 0, V = 0; for (let i = 0; i < P.n; i++) { U += P.u[i]! / P.n; V += P.v[i]! / P.n; }
  const re = new Float64Array(PILOTS), im = new Float64Array(PILOTS);
  // Scale and turn first, on a grid as fine as the picture's extent asks, then all four freely.
  let far = .5; for (let i = 0; i < P.n; i++) { P.u[i]! -= U; P.v[i]! -= V; far = Math.max(far, Math.hypot(P.u[i]!, P.v[i]!)); }
  const step = .3 / (RMAX * .8 * far), reach = Math.ceil(.0045 / step);
  // Shift: all places in the tile at once; the picture may also stand on its head, which turns every wave into its mirror.
  const sheet = (sign: 1 | -1) => {
    const a = new Float32Array(TILE * TILE), b = new Float32Array(TILE * TILE);
    for (let z = 0; z < PILOTS; z++) {
      const L = layout(), q = L.pilotQ[z]!, j = P.l[z]! * TILE + (P.k[z]! & TILE - 1), turn = [1, 0, -1, 0][q]!, up = [0, 1, 0, -1][q]!;
      // Raw value again, then conjugate for the other sense, then against the pilot's own phase.
      let r = re[z]! * turn - im[z]! * up, i = re[z]! * up + im[z]! * turn; if (sign < 0) i = -i;
      a[j] = r * turn + i * up; b[j] = i * turn - r * up; r = 0;
    }
    fft2(a, b, TILE, -1);
    let at = 0; for (let i = 1; i < a.length; i++) if (a[i]! > a[at]!) at = i;
    return { v: a[at]!, x: at % TILE / TILE, y: (at / TILE | 0) / TILE };
  };
  const peak = (d: readonly number[]) => { gather(P, d, re, im); const a = sheet(1), b = sheet(-1); return b.v > a.v ? { ...b, flip: true } : { ...a, flip: false }; };
  const tries: { d: number[]; v: number }[] = [];
  for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) { const d = [i * step, -j * step, j * step, i * step]; tries.push({ d, v: i || j ? gather(P, d, re, im) : Infinity }); }
  // The best by power alone, then judged with their phases, which tell far more.
  tries.sort((a, b) => b.v - a.v);
  let D = [0, 0, 0, 0], S = peak(D);
  for (const t of tries.slice(1, 25)) { const v = peak(t.d); if (v.v > S.v) { S = v; D = t.d; } }
  for (let h = step * .6; h > step / 8; h /= 2) for (let a = 0; a < 4; a++) for (const w of [h, -h]) { const d = D.slice(); d[a]! += w; const v = peak(d); if (v.v > S.v) { S = v; D = d; break; } }
  const flip = S.flip;
  const wrap = (x: number) => x > .5 ? x - 1 : x;
  // up.x is the shift t with value exp(2 pi i f . t). On its head: u -> -u, so the shift is taken after the turn.
  map = changed(map, D, [-D[0]! * U - D[1]! * V, -D[2]! * U - D[3]! * V]);
  if (flip) map = [-map[0], -map[1], map[2], -map[3], -map[4], map[5], -map[6], -map[7]];
  map = changed(map, [0, 0, 0, 0], [wrap(S.x), wrap(S.y)]);
  return { map, sure: S.v / P.noise * Math.SQRT2 };
}
/** Gauss and Newton on all phases together: shift, scale, turn, shear and, when it helps, the lean of a photographed screen. */
function settle(p: Planes, parts: Clean[], f: Fit, rounds: number, lean: boolean, least = -Infinity, most = Infinity): Fit & { bs: Block[] } {
  let map = f.map, bs = blocks(p, parts, map, most), P = pilots(bs, parts);
  const value = () => { let s = 0; for (const x of P.re) s += x; return s / P.noise * Math.SQRT2; };
  let sure = value();
  if (sure < least) return { map, sure, bs };
  for (let round = 0; round < rounds; round++) {
    const N = lean ? 8 : 6, par = new Float64Array(N);
    for (let it = 0; it < 5; it++) {
      const H = Array.from({ length: N }, () => new Float64Array(N + 1)), J = new Float64Array(N);
      for (let i = 0; i < P.n; i++) {
        const u = P.u[i]!, v = P.v[i]!, bend = N > 6 ? par[6]! * u + par[7]! * v : 0, du = par[0]! * u + par[1]! * v + par[4]! + u * bend, dv = par[2]! * u + par[3]! * v + par[5]! + v * bend;
        for (let z = 0; z < PILOTS; z++) {
          const k = 2 * Math.PI * P.k[z]!, l = 2 * Math.PI * P.l[z]!, a = k * du + l * dv, c = Math.cos(a), s = Math.sin(a), r = P.re[i * PILOTS + z]!, q = P.im[i * PILOTS + z]!;
          const good = r * c + q * s, off = q * c - r * s;
          J[0] = k * u; J[1] = k * v; J[2] = l * u; J[3] = l * v; J[4] = k; J[5] = l; if (N > 6) { const w = k * u + l * v; J[6] = w * u; J[7] = w * v; }
          for (let x = 0; x < N; x++) { H[x]![N]! += off * J[x]!; for (let y = 0; y < N; y++) H[x]![y]! += good * J[x]! * J[y]!; }
        }
      }
      let top = 0; for (let x = 0; x < N; x++) top = Math.max(top, H[x]![x]!);
      if (!(top > 0)) break;
      for (let x = 0; x < N; x++) H[x]![x]! += Math.max(0, H[x]![x]!) * .05 + top * 1e-6;
      const d = solve(H); if (!d) break;
      let big = 0; for (let x = 0; x < N; x++) big = Math.max(big, Math.abs(d[x]!));
      const k = big > .02 ? .02 / big : 1; for (let x = 0; x < N; x++) par[x]! += k * d[x]!;
      if (big < 1e-5) break;
    }
    const next = changed(map, [par[0]!, par[1]!, par[2]!, par[3]!], [par[4]!, par[5]!], N > 6 ? [par[6]!, par[7]!] : undefined);
    const b2 = blocks(p, parts, next, most); if (!b2.length) break;
    const keep = P; P = pilots(b2, parts); const s2 = value();
    if (s2 > sure) { sure = s2; map = next; bs = b2; if (s2 < sure * 1.003 && round) break; } else { P = keep; break; }
  }
  return { map, sure, bs };
}
/** Follows a bent grid outwards from a small sure piece: more windows each time, all eight numbers of the map tried in turn. */
function follow(p: Planes, parts: Clean[], f: Fit): Fit {
  let map = f.map, sure = f.sure; const x0 = map[2], y0 = map[5];
  for (const most of [6, 9, 12, 16, 22, 30, 42, 60, 90]) {
    const P = pilots(blocks(p, parts, map, most, inverse(map, x0, y0)), parts), n = P.n; if (!n) break;
    let U = 0, V = 0, far = .7; for (let i = 0; i < n; i++) { U += P.u[i]! / n; V += P.v[i]! / n; }
    for (let i = 0; i < n; i++) far = Math.max(far, Math.hypot(P.u[i]! - U, P.v[i]! - V));
    const value = (q: Float64Array) => {
      let s = 0;
      for (let i = 0; i < n; i++) {
        const u = P.u[i]! - U, v = P.v[i]! - V, b = q[6]! * u + q[7]! * v, du = q[0]! * u + q[1]! * v + q[4]! + u * b, dv = q[2]! * u + q[3]! * v + q[5]! + v * b;
        for (let z = 0; z < PILOTS; z++) { const a = 2 * Math.PI * (P.k[z]! * du + P.l[z]! * dv); s += P.re[i * PILOTS + z]! * Math.cos(a) + P.im[i * PILOTS + z]! * Math.sin(a); }
      }
      return s;
    };
    const size = [1 / far, 1 / far, 1 / far, 1 / far, 1, 1, 1 / far / far, 1 / far / far], q = new Float64Array(8); let best = value(q);
    for (let h = .012; h > .0008; h /= 2) for (let again = true, k = 0; again && k < 12; k++) {
      again = false;
      for (let a = most > 12 ? 7 : 5; a >= 0; a--) for (const w of [h, -h]) { q[a]! += w * size[a]!; const v = value(q); if (v > best) { best = v; again = true; break; } q[a]! -= w * size[a]!; }
    }
    sure = best / P.noise * Math.SQRT2;
    // The same change about the tile's own zero.
    const home: Map8 = changed(map, [0, 0, 0, 0], [-U, -V]), bent = changed(home, [q[0]!, q[1]!, q[2]!, q[3]!], [q[4]!, q[5]!], [q[6]!, q[7]!]);
    map = changed(bent, [0, 0, 0, 0], [U, V]);
  }
  return { map, sure };
}
function solve(M: Float64Array[]): number[] | null {
  const n = M.length;
  for (let i = 0; i < n; i++) {
    let b = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j]![i]!) > Math.abs(M[b]![i]!)) b = j;
    if (Math.abs(M[b]![i]!) < 1e-12) return null;
    [M[i], M[b]] = [M[b]!, M[i]!];
    for (let j = 0; j < n; j++) if (j !== i) { const f = M[j]![i]! / M[i]![i]!; for (let k = i; k <= n; k++) M[j]![k]! -= f * M[i]![k]!; }
  }
  return M.map((r, i) => r[n]! / r[i]!);
}

/** Soft values of every data place from the folded tile. `known`: letters already sure, used as further pilots. */
function soft(bs: Block[], planesN: number): Float32Array {
  const L = layout(), out = new Float32Array(L.dataK.length * 2);
  for (let p = 0; p < planesN; p++) {
    const re = new Float64Array(TILE * TILE), im = new Float64Array(TILE * TILE);
    for (const b of bs) for (let l = 0; l <= RMAX; l++) for (let k = 0; k < TILE; k++) { const i = l * TILE + k; re[i]! += b.re[p]![i]!; im[i]! += b.im[p]![i]!; }
    const h = new Float64Array(RINGS), hn = new Float64Array(RINGS), s2 = new Float64Array(RINGS), n2 = new Float64Array(RINGS);
    for (let z = 0; z < PILOTS; z++) {
      const k = L.pilotK[z]!, l = L.pilotL[z]!, j = l * TILE + (k & TILE - 1), R = Math.hypot(k, l), q = L.pilotQ[z]!;
      const a = PILOT_GAIN * Math.SQRT2 * shape(R), v = q === 0 ? re[j]! : q === 1 ? im[j]! : q === 2 ? -re[j]! : -im[j]!;
      h[ringOf(R)]! += v * a; hn[ringOf(R)]! += a * a;
    }
    for (let i = 0; i < L.dataK.length; i++) { const k = L.dataK[i]!, l = L.dataL[i]!, j = l * TILE + (k & TILE - 1), r = ringOf(Math.hypot(k, l)); s2[r]! += re[j]! ** 2 + im[j]! ** 2; n2[r]! += 2; }
    const gain = h.map((v, r) => Math.max(0, hn[r]! ? v / hn[r]! : 0)), all = h.reduce((a, b) => a + b, 0) / hn.reduce((a, b) => a + b, 0);
    for (let r = 0; r < RINGS; r++) if (hn[r]! < 20) gain[r] = Math.max(0, all);
    for (let i = 0; i < out.length; i++) {
      const k = L.dataK[i >> 1]!, l = L.dataL[i >> 1]!, j = l * TILE + (k & TILE - 1), R = Math.hypot(k, l), r = ringOf(R), a = gain[r]! * shape(R), power = s2[r]! / n2[r]!;
      if (!(power > 0)) continue;
      const v = Math.max(power * .1, power - gain[r]! ** 2), y = i & 1 ? im[j]! : re[j]!, lim = a + 3 * Math.sqrt(v);
      out[i]! += 2 * a * Math.max(-lim, Math.min(lim, y)) / v;
    }
  }
  return out;
}
function letters(s: Float32Array, layer: LayerName): Float32Array {
  const places = layout()[layer], n = SPACE[layer].n, out = new Float32Array(n);
  places.forEach((p, i) => { out[i % n]! += s[p]!; });
  return out;
}

export interface ReadOptions { /** 0: quick, 1: thorough. */ effort?: 0 | 1; progress?: (share: number) => void; /** Filled for tests and the test page. */ trace?: { guesses: (Guess & { sure?: number })[]; ms: Record<string, number> } }

/** The hidden mark of a picture, or null. Never throws on odd input. */
export function readHidden(px: Uint8ClampedArray | Uint8Array, w: number, h: number, o: ReadOptions = {}): Found | null {
  if (w < 48 || h < 48 || px.length < w * h * 4) return null;
  const full = planes(px, w, h), geo = Math.sqrt(w * h), shrink = Math.min(1, 1100 / geo), p = shrink < 1 ? resizePlanes(full, shrink) : full;
  const stages: [n: number, from: number, to: number][] = [[1024, 150, 520], [512, 80, 165], [256, 45, 88]];
  if (o.effort) stages.push([1024, 80, 165], [512, 45, 88], [1024, 500, 1000]);
  let step = 0; const held: Guess[] = [];
  /** At a scale where a tile is about 180 pixels the waves are still whole and there is little to work through. */
  const ready = (period: number) => { const f = Math.min(1, 180 / period), q = f < 1 ? resizePlanes(p, f) : p, k = q.w / p.w; return { q, k, period: period * k, parts: cleanAll(q, period * k) }; };
  const decode = (r: ReturnType<typeof ready>, f: Fit, rounds: number, least: number, lean = false): Found | null => {
    // A screen photographed at a slant: hold on to a small piece, straighten it, and grow.
    if (lean) f = follow(r.q, r.parts, f);
    const good = settle(r.q, r.parts, f, rounds, lean, least * .7);
    if (good.sure < least) return null;
    const s = soft(good.bs, r.parts.length), c = letters(s, 'core'), core = decodeLayer(c, 'core', null, 8) ?? decodeLayer(c, 'core', null, 32);
    if (!core) return null;
    const view = decodeLayer(letters(s, 'view'), 'view', core, 32), edits = decodeLayer(letters(s, 'edits'), 'edits', core, 32), up = 1 / (r.k * shrink);
    const map = good.map.map((v, i) => i < 6 ? v * up : v) as Map8, area = map[0] * map[4] - map[1] * map[3];
    return { core, ...(view && { view }), ...(edits && { edits }), map, period: Math.sqrt(Math.abs(area)), turn: Math.atan2(-map[1], map[4]), mirror: area < 0, sure: good.sure };
  };
  const done: Guess[] = [];
  const tried = (list: Guess[]) => {
    for (const g of list) {
      if (done.some(d => d.mirror === g.mirror && Math.abs(d.period / g.period - 1) < .002 && Math.abs(Math.sin(d.turn - g.turn)) < .002)) continue;
      done.push(g);
      const r = ready(g.period), at = { ...g, period: r.period }, first = fit(r.q, r.parts, mapOf(r.q, at));
      if (o.trace) o.trace.guesses.push({ ...g, sure: first?.sure });
      const hit = first && first.sure > (o.effort ? 5 : 5.3) ? decode(r, first, 3, 4) : null;
      if (hit) return hit;
      // Clear peaks and yet no letters: the grid is bent.
      if (g.score > 9 || o.effort && g.score > 6) {
        const near: Map8[] = []; for (const n of [6, 10]) { const f = fit(r.q, r.parts, mapOf(r.q, at), n); if (f) near.push(f.map); }
        for (const m of [...pieces(r.q, r.parts, at), ...near]) { const bent = decode(r, { map: m, sure: 0 }, 3, 4, true); if (bent) return bent; }
      }
    }
    return null;
  };
  // Most pictures were only scaled and packed again: then size alone gives the grid, and far weaker marks can be read.
  if (geo > 200) for (const tiles of TILES) {
    const r = ready(geo * shrink / tiles), P = r.period, W = r.q.w, H = r.q.h, sx = W / p.w / r.k, sy = H / p.h / r.k;
    const whole: Map8[] = [[P * sx, 0, 0, 0, P * sy, 0, 0, 0], [-P * sx, 0, W, 0, P * sy, 0, 0, 0], [-P * sx, 0, W, 0, -P * sy, H, 0, 0], [0, -P * sx, W, P * sy, 0, 0, 0, 0], [0, P * sx, 0, -P * sy, 0, H, 0, 0]];
    for (const map of whole) { const hit = decode(r, { map, sure: 0 }, 1, 2.2); if (hit) return hit; }
  }
  for (const [n, from, to] of stages) {
    if (from > Math.max(p.w, p.h) * 1.3) continue;
    const mid = Math.sqrt(from * to), all = cleanAll(p, mid), parts = all[2] ? [all[2], all[0]!] : all, S = power(p, parts, n);
    const easy = tried(search(S, n, from, to, 1, true).filter(g => g.score > 7).map(g => sharpen(S, n, g)));
    if (easy) return easy;
    const list = search(S, n, from, to, 6).map(g => sharpen(S, n, g));
    const hit = tried(list.filter(g => g.score > 7.5)); if (hit) return hit;
    held.push(...list.filter(g => g.score <= 7.5 && g.score > 3.5));
    o.progress?.(++step / (stages.length + 1));
  }
  // The doubtful ones, best first.
  const hit = tried(held.sort((a, b) => b.score - a.score).slice(0, o.effort ? 16 : 6)); if (hit) return hit;
  return null;
}
export { place, fit, settle, blocks, pilots, soft, letters, follow, pieces };
