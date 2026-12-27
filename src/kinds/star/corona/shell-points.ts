/**
 * An old nova's shell as threads, folded sheets and knots: a slightly long, very thin skin with a braided belt round its waist, two fainter rings, a tangle on each pole and torn patches between. Rule by rule from cloud/compact-look-4
 * (compact-look/web.py, `cells`, `ropes`, `nova_points`), with draws of its own. Most of its light is in threads and sheets; knots gather on the threads, many faint and few bright, some with tails bent by the wind they stand in. Lengths in radii of
 * the shell; all its light adds up to 1. Each point: place, half width at 1/e, light a volume in the red and in the green lines (threads.wgsl).
 */
import type { JobSource } from '../../../engine/jobs';
import type { V3 } from '../../../core/light/sunlight';
import { starNoise } from '../noise';
import { dice, wave } from './threads/lines';

/** Points along a thread, and numbers a point. */
export const ALONG = 24, SIX = 8;
export interface ShellAsk { seed: number; /** share of the study's number of threads, dots and knots */ density: number }
export interface ShellMade { /** ALONG points a curve */ threads: Float32Array<ArrayBuffer>; /** two points a dot */ dots: Float32Array<ArrayBuffer> }
type Dice = ReturnType<typeof dice>;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], go = (a: V3, k: number, b: V3): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b), ball = (d: Dice): V3 => unit([d.n(), d.n(), d.n()]);
/** Noise of spread 1 in octaves (base.h, `fbm`). */
export function noise(p: V3, f: number, seed: number, oct = 3, gain = .55): number { let x = p[0] * f, y = p[1] * f, z = p[2] * f, a = 1, t = 0, n = 0; for (let o = 0; o < oct; o++) { t += a * starNoise(x, y, z, seed + 101 * o); n += a * a; x = x * 2.03 + 17.1; y = y * 2.03 + 5.3; z = z * 2.03 + 9.7; a *= gain; } return t / Math.sqrt(n); }
const three = (p: V3, f: number, seed: number, oct = 3): V3 => [0, 13.7, 41.3].map((s, i) => noise([p[0] + s, p[1] + s, p[2] + s], f, seed + 40 * i, oct)) as V3;
/** Walls between n cells of uneven size on the unit sphere: from corner to corner, and which cells they part. A cell's walls are straight lines on the plane that touches the sphere at its middle, so each cell is a polygon cut by its neighbours. */
export function walls(n: number, d: Dice): { a: V3; b: V3; key: number }[] {
  const p = Array.from({ length: n }, () => ball(d)), out: { a: V3; b: V3; key: number }[] = [], cell = Math.sqrt(4 * Math.PI / n), size = Math.max(.12, cell), bins = new Map<string, number[]>(), bin = (v: V3) => v.map(x => Math.floor(x / size)) as V3; p.forEach((v, i) => { const k = bin(v).join(); (bins.get(k) ?? bins.set(k, []).get(k)!).push(i); });
  for (let i = 0; i < n; i++) {
    const c = p[i]!, e = unit(cross(Math.abs(c[2]) < .9 ? [0, 0, 1] : [1, 0, 0], c)), f = cross(c, e); let near: number[] = [];
    for (let r = 1; near.length < 24 && r < 20; r++) { near = []; const [x, y, z] = bin(c); for (let u = -r; u <= r; u++) for (let v = -r; v <= r; v++) for (let w = -r; w <= r; w++) for (const j of bins.get(`${x + u},${y + v},${z + w}`) ?? []) if (j !== i) near.push(j); }
    near = near.map(j => [j, dot(c, p[j]!)] as const).sort((a, b) => b[1] - a[1]).slice(0, 40).map(x => x[0]);
    let poly: { x: number; y: number; by: number }[] = [[-9, -9], [9, -9], [9, 9], [-9, 9]].map(([x, y]) => ({ x: x!, y: y!, by: -1 }));      // `by`: the neighbour behind the side that begins here
    for (const j of near) { const g = go(c, -1, p[j]!), A = dot(g, e), B = dot(g, f), C = dot(g, c), side = (q: { x: number; y: number }) => A * q.x + B * q.y + C, next: typeof poly = []; for (let k = 0; k < poly.length; k++) { const q = poly[k]!, r = poly[(k + 1) % poly.length]!, s = side(q), t = side(r); if (s >= 0) next.push(q); if (s >= 0 !== t >= 0) { const u = s / (s - t); next.push({ x: q.x + (r.x - q.x) * u, y: q.y + (r.y - q.y) * u, by: s >= 0 ? j : q.by }); } } poly = next; if (!poly.length) break; }
    poly.forEach((q, k) => { if (q.by <= i) return; const r = poly[(k + 1) % poly.length]!, on = (v: { x: number; y: number }) => unit(go(go(c, v.x, e), v.y, f)); if (Math.max(Math.abs(q.x), Math.abs(q.y), Math.abs(r.x), Math.abs(r.y)) < 8.9) out.push({ a: on(q), b: on(r), key: i * n + q.by }); });
  }
  return out;
}
class Room { data: Float32Array<ArrayBuffer>; n = 0; constructor(start: number) { this.data = new Float32Array(start); }
  add(p: V3, w: number, red: number, green: number) { if (this.n + SIX > this.data.length) { const d = new Float32Array(2 * this.data.length); d.set(this.data); this.data = d; } this.data.set([p[0], p[1], p[2], w, red, green, 0, 0], this.n); this.n += SIX; } }
/** Colours of the study: its red is H-alpha with [N II], its green [O III]. */
const AXIS = unit([.52, .3, .8]), LINK = [150, 1100, 6500] as const;
export function makeShell(a: ShellAsk): ShellMade {
  const d = dice(a.seed ^ 0x6e6f7661), S = a.seed % 4096, threads = new Room(1 << 20), dots = new Room(1 << 20); let sum = 0;
  const radius = (q: V3) => { const m = dot(q, AXIS); return 1 / Math.sqrt((1 - m * m) / .64 + m * m) * (1 - .05 * Math.exp(-((m / .16) ** 2))) * (1 + .02 * noise(q, 1.7, 1005, 2) + .014 * noise(q, 4.3, 1011, 3)); };
  const mask = (q: V3): [number, number, number] => {
    const m = dot(q, AXIS) + .016 * noise(q, 2.7, 1013, 2), belt = Math.exp(-((m / .048) ** 2)) * Math.max(.85 + .35 * noise(q, 3.3, 1015, 2), .35), ring = [-1, 1].reduce((s, k) => s + Math.exp(-(((m - k * .56) / .045) ** 2)), 0) * Math.max(.35 + .7 * noise(q, 2.4, 1016, 2), 0), cap = 1 / (1 + Math.exp(-(Math.abs(m) - .865) / .022)) * Math.max(.75 + .5 * noise(q, 4.1, 1017, 2), .1);
    return [4.8 * belt + .9 * ring + 1.15 * cap + .42 * Math.exp(1.15 * noise(q, 1.55, 1001 + S, 3) - .35), belt, cap];
  };
  const hue = (q: V3, belt: number, cap: number) => clamp(.2 + .42 * cap - .1 * belt + .16 * noise(q, 2.2, 1019, 3), .05, .75), warp = (q: V3): V3 => { const u = three(q, 2.3, 1021), v = three(q, 8, 1023); return unit([q[0] + .1 * u[0] + .026 * v[0], q[1] + .1 * u[1] + .026 * v[1], q[2] + .1 * u[2] + .026 * v[2]]); };
  // The study's light is a sum over points along each strand: L light a length of `step`, in a tube of half width w * sqrt 2 at 1/e.
  const line = (pts: { x: V3; w: number; light: number; h: number }[], length: number) => { let own = 0; for (const p of pts) { const w = p.w * Math.SQRT2, em = p.light / (Math.PI * w * w); threads.add(p.x, w, em * (1 - p.h), em * p.h); own += p.light; } sum += own / pts.length * length; };
  const speck = (x: V3, w0: number, light: number, h: number) => { const w = w0 * Math.SQRT2, l = .5 * w, em = light / (3.165 * w * w * l); dots.add(x, w, em * (1 - h), em * h); dots.add(go(x, l, unit(x)), w, em * (1 - h), em * h); sum += light; };
  const seeds: { e: V3; r: number; l: number }[] = [], heights = new Map<string, number>(), high = (v: V3) => { const k = v.map(x => Math.round(x * 1e5)).join(); return heights.get(k) ?? heights.set(k, 1 + .012 * d.n()).get(k)!; };
  LINK.forEach((n, i) => {
    const wide = [.03, .013, .005][i]!, strands = [6, 3, 1][i]!, width = [.0017, .0013, .001][i]!, keep = [.75, .6, .45][i]!, bright = [1, .42, .17][i]!, step = [.002, .0018, .0016][i]!, pieces = [4, 2, 1][i]!;
    for (const { a: A, b: B } of walls(n, d)) {
      if (d.u() >= keep * Math.min(1, a.density)) continue; const angle = Math.acos(clamp(dot(A, B), -1, 1)); if (angle < 1e-3) continue; const side = unit(cross(A, B)), own = wide * Math.exp(.5 * d.n()), eb = bright * Math.exp(.8 * d.n()), dA = high(A), dB = high(B), bow = .35 * angle * d.n(), key = 7.13 * d.u() * 40;
      for (let k = 0; k < strands; k++) {
        const M = pieces * (ALONG - 1) + 1, all: { x: V3; w: number; light: number; h: number }[] = []; let length = 0;
        for (let j = 0; j < M; j++) {
          const s = clamp(j / (M - 1), 1e-3, 1 - 1e-3), sa = Math.sin((1 - s) * angle) / Math.sin(angle), sb = Math.sin(s * angle) / Math.sin(angle), q0: V3 = [sa * A[0] + sb * B[0], sa * A[1] + sb * B[1], sa * A[2] + sb * B[2]], hump = Math.sin(Math.PI * s), w = own * Math.sqrt(hump), at: V3 = [q0[0] + key + 5.31 * k, q0[1] + .52 * key + 5.31 * k, q0[2] + .27 * key + 5.31 * k], o1 = noise(at, 4.5, 1040 + 30 * i + k, 3, .6) * w, o2 = noise([at[0] + 9.1, at[1] + 9.1, at[2] + 9.1], 4.5, 1100 + 30 * i + k, 3, .6) * w;
          const e = warp(unit(go(q0, o1 + bow * hump, side))), [m, belt, cap] = mask(e), h0 = dA * (1 - s) + dB * s + .8 * o2, r = radius(e) * (h0 + .4 * (h0 - 1) + .006 * noise(e, 21, 1061 + i, 2)), l = m * eb * Math.exp(.95 * noise(e, 13, 1071 + i, 5, .66) - .5) * (k ? .7 : 1.6), x: V3 = [e[0] * r, e[1] * r, e[2] * r]; if (j) length += Math.hypot(x[0] - all[j - 1]!.x[0], x[1] - all[j - 1]!.x[1], x[2] - all[j - 1]!.x[2]);
          all.push({ x, w: width * Math.exp(.35 * noise(e, 30, 1075, 2)), light: l / step, h: hue(e, belt, cap) }); if (j % 4 === 2) seeds.push({ e, r, l });
        }
        // The study lays its light evenly along the unwarped wall; the warp stretches it.
        const thin = angle / Math.max(length, 1e-6); for (const p of all) p.light *= thin; for (let c = 0; c < pieces; c++) line(all.slice(c * (ALONG - 1), c * (ALONG - 1) + ALONG), length / pieces);
      }
    }
  });
  const inThreads = sum, sheet: { x: V3; w: number; l: number; h: number }[] = []; let all = 0;
  // Sheets: a skin folded into bright creases. The study strews 700 000 fine dots; here a quarter of them, twice as wide.
  for (let k = 0; k < 175000 * a.density; k++) {
    const q = ball(d), t = three(q, 3.1, 1081, 2), e = unit([q[0] + .03 * t[0], q[1] + .03 * t[1], q[2] + .03 * t[2]]), [m, belt, cap] = mask(e), f = three(e, 2.6, 1083), fold = Math.exp(-Math.abs(noise([e[0] + .12 * f[0], e[1] + .12 * f[1], e[2] + .12 * f[2]], 5.2, 1085, 5, .62)) / .16), l = m * (.1 + fold) * Math.exp(.7 * noise(e, 17, 1087, 4) - .3), r = radius(e) * (1 + .01 * noise(e, 9, 1089) + .0035 * d.n());
    sheet.push({ x: [e[0] * r, e[1] * r, e[2] * r], w: .006 + .007 * d.u(), l, h: clamp(hue(e, belt, cap) * .8 + .15, 0, 1) }); all += l;
  }
  for (const s of sheet) speck(s.x, s.w, .55 * inThreads * s.l / all / 1.25, s.h);
  // Knots: ragged heads, each stretched its own way, and tails on some.
  const reach: number[] = []; let run = 0; for (const s of seeds) reach.push(run += s.l); const many = Math.round(5200 * Math.sqrt(a.density)), knots = Array.from({ length: many }, () => { const x = run * d.u(); let lo = 0, hi = reach.length - 1; while (lo < hi) { const m = lo + hi >> 1; if (reach[m]! < x) lo = m + 1; else hi = m; } const s = seeds[lo]!, b = Math.min(1 / Math.max(1 - d.u(), 1e-9), 500); return { e: s.e, r: s.r * (1 + .01 * d.n()), b, size: .0008 * b ** .3 * Math.exp(.35 * d.n()) }; }), K = 1.05 * inThreads / 1.25 / knots.reduce((s, k) => s + k.b, 0);
  for (const k of knots) {
    const [, belt, cap] = mask(k.e), h = clamp(hue(k.e, belt, cap) + .1 * d.n(), .03, .85), side = unit(cross(k.e, [d.n(), d.n(), d.n()])), s2 = cross(k.e, side), lumps = Math.trunc(clamp(9 * k.b ** .42, 9, 130)), sa = Math.exp(.45 * d.n()), sb = Math.exp(.45 * d.n());
    for (let i = 0; i < lumps; i++) { const f = Math.exp(.35 * d.n()), z = [0, 1, 2].map(() => clamp(d.n() * f, -2.6, 2.6)) as V3, ha = z[0] * sa, hb = z[1] * sb, k2 = Math.min(ha * ha + hb * hb, 5); let x = go(go(go([k.e[0] * k.r, k.e[1] * k.r, k.e[2] * k.r], ha * k.size, side), hb * k.size, s2), (.55 * z[2] + .35 * k2) * k.size, k.e); const t = three(x, 160, 1091, 2); x = [x[0] + .7 * k.size * t[0], x[1] + .7 * k.size * t[1], x[2] + .7 * k.size * t[2]]; speck(x, k.size * d.even(.22, .6), K * k.b / lumps * Math.exp(.7 * d.n()), h); }
    const tail = d.u() < .38 ? 0 : clamp(k.size * 14 * Math.exp(.75 * d.n()), 0, .16); if (tail < .004) continue;
    for (let j = 0; j < 3; j++) {
      const an = 2.1 * j + 6.28 * d.u(), wx = wave(d, 3), wy = wave(d, 3), pts = Array.from({ length: ALONG }, (_, i) => { const u = i / (ALONG - 1), sp = k.size * .6 * (1 - .5 * u), bend = tail * .16 * u; return { x: go(go(go([0, 0, 0], k.r + u * tail, k.e), Math.cos(an) * sp + bend * wx(u), side), Math.sin(an) * sp + bend * wy(u), s2), w: k.size * (.35 + .35 * u), light: K * k.b ** .85 / tail * Math.exp(-2.4 * u), h: clamp(h + .22 * u, 0, .9) }; }); line(pts, tail);
    }
  }
  const done = (r: Room) => { const o = r.data.slice(0, r.n); for (let i = 0; i < o.length; i += SIX) { o[i + 4]! /= sum; o[i + 5]! /= sum; } return o; };
  return { threads: done(threads), dots: done(dots) };
}
export const shellJobs: JobSource & { jobs: { points: { estimateMs: number; run(r: ShellAsk): ShellMade } } } = { id: 'nova-shell', jobs: { points: { estimateMs: 15000, run: makeShell } } };
