/**
 * The Taumoeba, grown from a record, line by line from the first pass (hunter.py): soft arms run together into one body, a cup that closes on prey, bubbles in which shells dissolve, grains of metal. The shape is a field of rounded
 * cones joined smoothly and turned to triangles; the flesh leaves a gap round what it holds. Lengths in cells' radii. tests/unit/star-life-cell.test.ts holds it to the old program.
 */
import { Generator } from '../../small/numpy';
import { cross, dot, fbm, ico, turnOf, unit, type Mesh, type V3 } from './shell';
import type { Copy, Stuff, Turn } from './rooms';
import kept from './hunters.json';

export type HunterId = keyof typeof kept.hunters;
export type HunterRecord = Record<'seed' | 'size' | 'arms' | 'reach' | 'stout' | 'wander' | 'web' | 'crumple' | 'metal' | 'cloud' | 'grains', number>;
export const hunter = (id: HunterId = 'taumoeba'): HunterRecord => ({ ...kept.hunters[id] });
export interface Held { at: V3; r: number }
/** What the cup closes round; how far, 0 to 1. */
export interface Cup extends Held { close: number }
const { sin, abs, max, min, sqrt, floor, ceil, PI } = Math;
const smin = (a: number, b: number, k: number) => { const h = min(1, max(0, .5 + .5 * (b - a) / k)); return b + (a - b) * h - k * h * (1 - h); };
const plain = (p: Float32Array, t: Uint32Array): Mesh => { const w = new Float32Array(p.length / 3 * 4); for (let i = 2; i < w.length; i += 4) w[i] = 1; return { p, w, t }; };

/** Triangles of f = 0 on an even grid: one place in each mixed box, one quad through each crossed edge. The last axis runs first in `f`. */
export function nets(f: Float32Array, dim: readonly [number, number, number], lo: V3, step: number): Mesh {
  const [X, Y, Z] = dim, at = (i: number, j: number, k: number) => (i * Y + j) * Z + k, name = new Int32Array(f.length).fill(-1), p: number[] = [], t: number[] = [], strides = [Y * Z, Z, 1];
  for (let i = 0; i < X - 1; i++) for (let j = 0; j < Y - 1; j++) for (let k = 0; k < Z - 1; k++) {
    const o = at(i, j, k); let inside = 0; for (let q = 0; q < 8; q++) inside += Number(f[o + (q >> 2) * Y * Z + (q >> 1 & 1) * Z + (q & 1)]! < 0); if (!inside || inside === 8) continue;
    const v = [0, 1, 2, 3, 4, 5, 6, 7].map(q => f[o + (q >> 2) * Y * Z + (q >> 1 & 1) * Z + (q & 1)]!), s = [0, 0, 0]; let n = 0;
    for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) { const b = a | bit; if (b === a || v[a]! < 0 === v[b]! < 0) continue; const u = v[a]! / (v[a]! - v[b]!); s[0]! += (a >> 2) + (bit === 4 ? u : 0); s[1]! += (a >> 1 & 1) + (bit === 2 ? u : 0); s[2]! += (a & 1) + (bit === 1 ? u : 0); n++; }
    name[o] = p.length / 3; p.push((i + s[0]! / n) * step + lo[0], (j + s[1]! / n) * step + lo[1], (k + s[2]! / n) * step + lo[2]);
  }
  for (let ax = 0; ax < 3; ax++) {
    const b = (ax + 1) % 3, c = (ax + 2) % 3, sa = strides[ax]!, sb = strides[b]!, sc = strides[c]!, from = [1, 1, 1], to = dim.map(d => d - 1); from[ax] = 0;
    for (let i = from[0]!; i < to[0]!; i++) for (let j = from[1]!; j < to[1]!; j++) for (let k = from[2]!; k < to[2]!; k++) {
      const o = at(i, j, k), first = f[o]! < 0; if (first === f[o + sa]! < 0) continue;
      const q = [name[o]!, name[o - sb]!, name[o - sb - sc]!, name[o - sc]!]; if (!first) q.reverse(); t.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!);
    }
  }
  return plain(Float32Array.from(p), Uint32Array.from(t));
}
/** An arm: places on its middle line, and how thick it is there. */
export interface Arm { p: V3[]; r: number[] }
const PLACES = 14;
export function arms(r: HunterRecord, cup: readonly Cup[], seedling = 0): Arm[] {
  const g = new Generator([Math.trunc(r.seed), seedling]), S = r.size, m = Math.round(r.arms), dirs = [...cup.map(c => unit(c.at)), ...Array.from({ length: 60 }, () => unit([g.gauss(), g.gauss(), g.gauss() * .75]))], keep: V3[] = [];
  for (const d of dirs) if (keep.length < m && keep.every(k => dot(d, k) < .72)) keep.push(d);
  const uni = (a: number, b: number) => a + (b - a) * g.random();
  return keep.map((d, i) => {
    let L = S * (.55 + r.reach * uni(.55, 1.15)), w = 1; const a = unit(cross(d, [.3, .2, 1])), b = cross(d, a); if (i < cup.length) { L = Math.hypot(...cup[i]!.at) - cup[i]!.r * .6; w = .3; }
    const f1 = uni(2, 5), n1 = g.gauss(), f2 = uni(2, 5), n2 = g.gauss(), f3 = uni(7, 12), s3 = uni(0, 6), us = Array.from({ length: PLACES }, (_, k) => k / (PLACES - 1));
    return { p: us.map(u => { const bend = r.wander * w * L * .35 * sin(PI * u * (w === 1 ? .5 : 1)); return [0, 1, 2].map(k => d[k]! * L * u + bend * (a[k]! * sin(u * f1) * n1 + b[k]! * sin(u * f2) * n2)) as V3; }), r: us.map(u => S * r.stout * (1.15 - .75 * u ** .7) * (1 + .22 * sin(u * f3 + s3)) * (w === 1 ? 1 : 1.1)) };
  });
}
const BLOCK = 8;
/** `prey`: wholly inside; `cup`: being wrapped; `n`: places along the longest side. */
export function flesh(r: HunterRecord, prey: readonly Held[], cup: readonly Cup[], curves: readonly Arm[], n = 150): Mesh {
  const S = r.size, seed = Math.trunc(r.seed), K = r.web * S * .30, far = S * (1.1 + r.reach * 1.15) + .8, lo: V3 = [-far, -far, -far], hi: V3 = [far, far, far];
  for (const c of [...cup, ...prey]) for (let k = 0; k < 3; k++) { lo[k] = min(lo[k]!, c.at[k]! - c.r - 1.2); hi[k] = max(hi[k]!, c.at[k]! + c.r + 1.2); }
  const step = max(...hi.map((x, k) => x - lo[k]!)) / n, dim = hi.map((x, k) => ceil((x - lo[k]!) / step) + 1) as [number, number, number], [X, Y, Z] = dim; let f = new Float32Array(X * Y * Z);
  const bones = curves.map(c => Float64Array.from(c.p.slice(1).flatMap((b, i) => { const a = c.p[i]!, e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; return [...a, ...e, 1 / dot(e, e), c.r[i]!, c.r[i + 1]! - c.r[i]!]; })));
  const arm = (B: Float64Array, x: number, y: number, z: number) => { let a = 9e9; for (let i = 0; i < B.length; i += 9) { const qx = x - B[i]!, qy = y - B[i + 1]!, qz = z - B[i + 2]!, ex = B[i + 3]!, ey = B[i + 4]!, ez = B[i + 5]!, t = min(1, max(0, (qx * ex + qy * ey + qz * ez) * B[i + 6]!)), dx = qx - t * ex, dy = qy - t * ey, dz = qz - t * ez, d = sqrt(dx * dx + dy * dy + dz * dz) - (B[i + 7]! + B[i + 8]! * t); a = smin(a, d, .12); } return a; };
  const ways = cup.map(c => unit(c.at)), field = (x: number, y: number, z: number) => {
    let v = sqrt(x * x + y * y + 1.18 * 1.18 * z * z) - S * .50; for (const B of bones) v = smin(v, arm(B, x, y, z), K);
    for (const c of prey) v = smin(v, sqrt((x - c.at[0]) ** 2 + (y - c.at[1]) ** 2 + (z - c.at[2]) ** 2) - c.r * 1.32, .5 * K);
    cup.forEach((c, i) => {
      // A lip that runs round the prey, thin at its edge.
      const q: V3 = [x - c.at[0], y - c.at[1], z - c.at[2]], l = sqrt(dot(q, q)), ang = Math.acos(min(1, max(-1, -dot(q, ways[i]!) / max(l, 1e-6)))) / PI, u = unit(q), edge = c.close + .07 * fbm(u[0], u[1], u[2], 1.7, seed + 5, 3), th = c.r * (.10 + .30 * min(1, max(0, 1 - ang / max(edge, .05))) ** .8);
      v = max(smin(v, max(abs(l - c.r * 1.10 - th * .9) - th, (ang - edge) * PI * l * .8), .28 * c.r), -(l - c.r * 1.075));
    });
    return v;
  };
  // Far from the skin only the side counts: there a block is told by its middle.
  const wide = BLOCK * step * .87 * 1.3 + .3 + 1.2 * r.crumple * S, fine = .02 + .23 * min(1, r.crumple * 7) ** 3;
  for (let i0 = 0; i0 < X; i0 += BLOCK) for (let j0 = 0; j0 < Y; j0 += BLOCK) for (let k0 = 0; k0 < Z; k0 += BLOCK) {
    const mid = field(lo[0] + step * (i0 + BLOCK / 2), lo[1] + step * (j0 + BLOCK / 2), lo[2] + step * (k0 + BLOCK / 2)), plainly = abs(mid) > wide;
    for (let i = i0; i < min(X, i0 + BLOCK); i++) for (let j = j0; j < min(Y, j0 + BLOCK); j++) for (let k = k0; k < min(Z, k0 + BLOCK); k++) {
      const x = lo[0] + step * i, y = lo[1] + step * j, z = lo[2] + step * k; f[(i * Y + j) * Z + k] = plainly ? mid : field(x, y, z) + r.crumple * S * (.55 * fbm(x, y, z, 1.5 / S, seed + 20, 2) + fine * fbm(x, y, z, 2.2, seed + 23, 2));
    }
  }
  for (const [s, size] of [[Y * Z, X], [Z, Y], [1, Z]] as const) { const o = new Float32Array(f.length); for (let i = 0; i < f.length; i++) { const c = floor(i / s) % size, a = c ? i - s : i + s * (size - 1), b = c < size - 1 ? i + s : i - s * (size - 1); o[i] = .25 * f[a]! + .5 * f[i]! + .25 * f[b]!; } f = o; }
  return nets(f, dim, lo, step);
}
export interface Placed { copies: Copy[]; kinds: Mesh[]; stuffs: Partial<Stuff>[] }
const FLESH = 1, SKIN = 2, DROP = 3;
/** One hunter with all that is in it. `sick`: 0 well, 1 killed by nitrogen: it loses water, is smaller, cloudy and wrinkled, its bubbles gone. `kinds`, `stuffs`: how many there are already. `shells`: kind and stuff of what dissolves in it. */
export function placed(r: HunterRecord, at: V3, turn: Turn, o: { prey?: readonly Held[]; cup?: readonly Cup[]; sick?: number; n?: number; seedling?: number; shells?: readonly (readonly [number, number])[]; kinds: number; stuffs: number }): Placed {
  const { prey = [], cup = [], sick = 0, n = 150, seedling = 0, shells = [] } = o, g = new Generator([Math.trunc(r.seed), 5, seedling]), q: HunterRecord = { ...r, crumple: r.crumple + .13 * sick, reach: r.reach * (1 - .75 * sick), size: r.size * (1 - .22 * sick), stout: r.stout * (1 + .2 * sick) }, cur = arms(q, cup, seedling), me = r.metal, S = q.size;
  const loss = [.012, .030, .075].map(x => x * (.5 + 1.6 * me) * (1 + 1.5 * sick)) as V3, ball = ico(4), grain = new Float32Array(ball.v.length); for (let i = 0; i < grain.length; i += 3) { const k = 1 + .10 * fbm(ball.v[i]!, ball.v[i + 1]!, ball.v[i + 2]!, 1.5, 3, 2); for (let j = 0; j < 3; j++) grain[i + j] = ball.v[i + j]! * k; }
  const kinds = [flesh(q, prey, cup, cur, n), plain(grain, ball.t)], body = o.kinds, gr = o.kinds + 1, fl = o.stuffs, dark = fl + 1, pale = fl + 2, nuc = fl + 3, vac = fl + 4;
  const stuffs: Partial<Stuff>[] = [{ type: FLESH, ior: 1.05, sig: r.cloud * (1 + 14 * sick), g: .88 - .25 * sick, alb: [.995, .985 - .02 * sick, .95 - .08 * sick], abs: loss }, { type: SKIN, R0: .08, rough: .35, alb: [.20, .085, .035] }, { type: SKIN, R0: .04, rough: .5, alb: [.78, .70, .52], through: .6 }, { type: DROP, ior: 1.03, sig: 1.1, g: .8, alb: [.99, .97, .92], abs: [.05, .07, .10] }, { type: DROP, ior: .965, abs: [.02, .03, .06] }];
  const W = (p: V3) => [0, 1, 2].map(k => at[k]! + p[0] * turn[0][k]! + p[1] * turn[1][k]! + p[2] * turn[2][k]!) as V3, EVEN: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], copies: Copy[] = [{ at, r: 1, turn, kind: body, stuff: fl }, { at: W([-.10 * S, .06 * S, .05]), r: .24 * S, turn: EVEN, kind: gr, stuff: nuc }];
  for (let i = 0; i < Math.trunc(r.grains); i++) {
    const a = cur[g.integer(cur.length)]!, j = Math.trunc(min(12, g.random() ** 1.3 * 13)), d = unit([g.gauss(), g.gauss(), g.gauss()]), k = a.r[j]! * .72 * g.random() ** .5, c = a.p[j]!.map((x, m) => x + d[m]! * k) as V3;
    if ([...prey, ...cup].some(h => Math.hypot(c[0] - h.at[0], c[1] - h.at[1], c[2] - h.at[2]) < h.r * 1.45)) continue;
    const size = Math.exp(-2.5 + .35 * g.gauss()); copies.push({ at: W(c), r: size, turn: turnOf(i), kind: gr, stuff: g.random() < me ? dark : pale });
  }
  if (sick < .5) for (let i = 0; i < 9; i++) { const a = cur[i % cur.length]!, j = 2 + g.integer(7), p = a.p[j]!.map(x => x + g.gauss() * a.r[j]! * .15) as V3; copies.push({ at: W(p), r: a.r[j]! * (.25 + .25 * g.random()), turn: EVEN, kind: gr, stuff: vac }); }
  shells.forEach(([kind, stuff], i) => { const h = prey[i]; if (h) copies.push({ at: W(h.at), r: h.r * 1.17, turn: EVEN, kind: gr, stuff: vac }, { at: W(h.at), r: h.r * .98, turn: turnOf(kind + 3), kind, stuff }); });
  return { copies, kinds, stuffs };
}
