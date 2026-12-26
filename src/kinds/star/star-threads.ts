/**
 * The hot threads over a magnetic star: loops in bundles on its field lines, wide fans, long links between regions, the arcade after a flare. From cloud/stars-look-3 (stars-look/threads.py `bundles`, `fans`, `links`, `warm_loops`, `arcade`;
 * threads.h `line_points`; solar.h) rule by rule. The chance is ours, as the study drew from NumPy's generator, so a seed gives other loops of the same kind. Six numbers a point, as threads.wgsl reads them: place in radii, half width at 1/e, emission for
 * a length of 1, ln of the heat. Everything is a function of the star, its poles and the hour; work of seconds, done by the shared crew (corona.ts).
 */
import type { V3 } from '../../core/sunlight';

export interface Region { plus: V3; minus: V3; area: number; uid: number }
export interface ThreadAsk {
  seed: number; /** radius, Mm */ mm: number; /** hours */ hours: number; m: V3; rss: number; /** place and strength, four numbers each */ poles: number[]; peak: number;
  region: Region; /** regions near enough to be joined to it */ others: V3[]; /** `sun`: bundles, fans, links, in bursts; `steady`: the standing loops of a fast red dwarf; `flare`: its arcade too */ sort: 'sun' | 'steady';
  /** how many bundles, and threads in one */ bundles: number; per: number; storm: number; flare?: { at: V3; /** hours since */ age: number; size: number; strength: number };
}
export interface ThreadsMade { points: Float32Array }
/** Points along every thread, and numbers a point. */
export const POINTS = 96, NUMBERS = 8;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a: V3) => Math.sqrt(dot(a, a)), unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const go = (a: V3, k: number, b: V3): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const level = (m: V3): [V3, V3] => { const e = unit(cross(Math.abs(m[2]) < .9 ? [0, 0, 1] : [1, 0, 0], m)); return [e, cross(m, e)]; };
/** Even and normal numbers of one address. */
export function dice(seed: number) { let s = (Math.imul(seed, 0x9e3779b1) ^ 0x5bd1e995) >>> 0; const u = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; const n = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()); return { u, n, even: (a: number, b: number) => a + (b - a) * u(), log: (m: number, w: number) => m * Math.exp(w * n()) }; }
type Dice = ReturnType<typeof dice>;
/** A smooth random curve on 0 to 1, spread 1, with about k bends. */
export function wave(d: Dice, k: number) { const a: number[] = [], b: number[] = []; let all = 0; for (let j = 1; j <= k; j++) { a.push(d.n() / j ** .7); b.push(d.n() / j ** .7); all += j ** -1.4; } const s = 1 / Math.sqrt(all); return (x: number) => { let v = 0; for (let j = 1; j <= k; j++) v += a[j - 1]! * Math.cos(Math.PI * j * x) + b[j - 1]! * Math.sin(Math.PI * j * x); return v * s; }; }

interface Twist { k: V3; angle: number; wide: number; high: number }
/** The field, and lines in it. Twists turn the space about an axis by an angle that depends only on the distance from it and the height, so the field stays free of ends. */
export class Lines {
  private readonly q: Float64Array; private readonly twists: Twist[] = [];
  constructor(private readonly a: Pick<ThreadAsk, 'm' | 'rss' | 'poles' | 'region' | 'seed'>) {
    this.q = Float64Array.from(a.poles); const r = a.region, d = dice(a.seed ^ r.uid * 7919), p = unit(r.plus), n = unit(r.minus), sep = len(go(p, -1, n)), mid = unit(go(p, 1, n)), ax = unit(go(p, -1, n)), sd = cross(mid, ax), way = () => d.u() < .5 ? -1 : 1;
    this.twists.push({ k: mid, angle: way() * d.even(.5, 1.25), wide: .75 * sep, high: .35 * sep }); for (let i = 0; i < 2; i++) this.twists.push({ k: unit(go(go(mid, .5 * sep * d.n(), ax), .5 * sep * d.n(), sd)), angle: way() * d.even(.6, 1.6), wide: .28 * sep, high: .16 * sep });
  }
  field(x: number, y: number, z: number): V3 {
    const { m, rss } = this.a, r2 = x * x + y * y + z * z, r = Math.sqrt(r2), a = 3 * (x * m[0] + y * m[1] + z * m[2]) / (r2 * r2 * r), c = 1 / (r2 * r) - 1 / rss ** 3, q = this.q; let bx = x * a - m[0] * c, by = y * a - m[1] * c, bz = z * a - m[2] * c;
    for (let i = 0; i < q.length; i += 4) { const X = x - q[i]!, Y = y - q[i + 1]!, Z = z - q[i + 2]!, l = X * X + Y * Y + Z * Z, w = q[i + 3]! / (l * Math.sqrt(l)); bx += w * X; by += w * Y; bz += w * Z; } return [bx, by, bz];
  }
  up(n: V3): number { return dot(this.field(...n), n); }
  private turn(p: V3, sign: 1 | -1): V3 {
    const t = this.twists; for (let j = 0; j < t.length; j++) { const w = t[sign < 0 ? j : t.length - 1 - j]!, c = dot(p, w.k); if (c <= 0) continue; const rho2 = Math.max(dot(p, p) - c * c, 0); if (rho2 > 9 * w.wide ** 2) continue; const u = Math.max(c - 1, 0) / w.high, a = sign * w.angle * Math.exp(-rho2 / w.wide ** 2) * u / (1 + u * u); if (Math.abs(a) < 1e-4) continue; const cs = Math.cos(a), sn = Math.sin(a), k = cross(w.k, p), e = c * (1 - cs); p = [p[0] * cs + k[0] * sn + w.k[0] * e, p[1] * cs + k[1] * sn + w.k[1] * e, p[2] * cs + k[2] * sn + w.k[2] * e]; } return p;
  }
  /** `n` places evenly along the line through p, from the foot where the field comes out. */
  line(p: V3, n: number): { at: V3[]; length: number; open: boolean; from: number; to: number } {
    const start = this.turn(p, -1), sides: [V3[], V3[]] = [[], []], shut = [false, false];
    for (const g of [0, 1] as const) { let a = start; for (let k = 0; k < 1500; k++) { const r = len(a), h = r - 1; if (h <= 0 && k) { sides[g].push([a[0] / r, a[1] / r, a[2] / r]); shut[g] = true; break; } sides[g].push(a); if (r > this.a.rss) break; const ds = clamp(.1 * h + .001, .001, .03) * (g ? 1 : -1), b = unit(this.field(...a)), m = go(a, .5 * ds, b); a = go(a, ds, unit(this.field(...m))); } }
    let all = [...sides[0].reverse(), ...sides[1].slice(1)]; if (!shut[0] && shut[1]) all = all.reverse(); const first = unit(all[0]!), last = unit(all[all.length - 1]!), from = this.up(first), to = this.up(last); all = all.map(a => this.turn(a, 1)); const s = [0]; for (let i = 1; i < all.length; i++) s.push(s[i - 1]! + len(go(all[i]!, -1, all[i - 1]!)));
    const L = s[s.length - 1]!, at: V3[] = []; for (let i = 0, j = 0; i < n; i++) { const x = L * i / (n - 1); while (j + 2 < all.length && s[j + 1]! < x) j++; if (all.length < 2) { at.push(all[0]!); continue; } const t = clamp((x - s[j]!) / Math.max(s[j + 1]! - s[j]!, 1e-9), 0, 1), a = all[j]!, b = all[j + 1]!; at.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); } return { at, length: L, open: !(shut[0] && shut[1]), from, to };
  }
}
const M = POINTS, U = Array.from({ length: M }, (_, i) => i / (M - 1));
class Out { private data = new Float32Array(1 << 16); private n = 0;
  add(p: V3, w: number, em: number, T: number) { if (this.n + NUMBERS > this.data.length) { const d = new Float32Array(2 * this.data.length); d.set(this.data); this.data = d; } this.data.set([p[0], p[1], p[2], w, Math.max(em, 0), Math.log(Math.max(T, 1e4)), 0, 0], this.n); this.n += NUMBERS; }
  get done() { return this.data.slice(0, this.n); } }

/** Loops as bundles of thin threads. Feet are drawn from strong field outside the umbrae; the line decides where the other foot is. A bundle is heated in bursts, each thread a little earlier or later: it fills from the feet, cools through the bands, drains, and the coldest drop rain. */
function bundles(L: Lines, a: ThreadAsk, out: Out): void {
  const d = dice(a.seed ^ 77 ^ a.region.uid * 31), { mm, hours: t, storm } = a, p = unit(a.region.plus), q = unit(a.region.minus), mid = unit(go(p, 1, q)), sep = len(go(a.region.plus, -1, a.region.minus)), diff = unit(go(p, -1, q)), ax = unit(go(diff, -dot(diff, mid), mid)), b = cross(mid, ax), warm = .5, thin = .17;
  for (let n = 0, tries = 0; n < a.bundles && tries < 400 * a.bundles; tries++) {
    const f = unit(go(go(mid, sep * .55 * d.n(), ax), sep * .42 * d.n(), b)), z = Math.abs(L.up(f)); if (d.u() >= .5 * clamp((z - 40) / 300, 0, 1) * clamp((.62 * a.peak - z) / (.2 * a.peak), .04, 1)) continue; n++;
    const axis = L.line(go([0, 0, 0], 1.0004, f), M), lm0 = axis.length * mm, rad = d.log(1.25, .5) / mm, hot = d.u() > warm, period = d.log(3.2, .35) * (.6 + lm0 / 160), ph = d.u(), top = hot ? d.even(5e6, 1.1e7) : d.even(1e6, 2.4e6), amp0 = Math.exp(.75 * d.n()), tilt = clamp(.55 * d.n(), -1, 1), swell = d.even(.15, .9), [e, g] = level(f), many = clamp(Math.round(a.per + Math.sqrt(a.per) * d.n()), 6, 3 * a.per);
    if (lm0 <= 12) continue; const own: { at: V3[]; length: number }[] = [];
    for (let k = 0; k < many; k++) { const l = L.line(go([0, 0, 0], 1.0004, unit(go(go(f, rad * .62 * d.n(), e), rad * .62 * d.n(), g))), M); if (l.open !== axis.open || Math.abs(l.length / axis.length - 1) >= .45) continue; const A = axis.at, same = len(go(l.at[0]!, -1, A[0]!)) ** 2 + len(go(l.at[M - 1]!, -1, A[M - 1]!)) ** 2, other = len(go(l.at[0]!, -1, A[M - 1]!)) ** 2 + len(go(l.at[M - 1]!, -1, A[0]!)) ** 2; if (same > other) l.at.reverse(); own.push(l); }
    if (!own.length) continue; const rms = U.map((_, i) => Math.sqrt(own.reduce((s, l) => s + Math.min(len(go(l.at[i]!, -1, axis.at[i]!)), 6 * rad) ** 2, 0) / own.length) + 1e-9), frames = axis.at.map(x => level(unit(x)));
    for (const l of own) {
      const w1 = wave(d, 4), w2 = wave(d, 4), P = l.at.map((x, i) => { const u = U[i]!, hump = Math.sin(Math.PI * u), k = Math.min(1, rad * .88 * (1 + swell * hump) / rms[i]!), c = axis.at[i]!, y = go(c, k, go(x, -1, c)); return go(go(y, w1(u) * .16 * rad * hump, frames[i]![0]), w2(u) * .16 * rad * hump, frames[i]![1]); });
      if (P.some((x, i) => len(go(x, -1, axis.at[i]!)) >= 10.8 * rad)) continue;
      const lm = lm0, clock = t / period + ph + .055 * d.n(), k = Math.floor(clock), s0 = clock - k, age = s0 * period, tc = (.3 + .42 * lm / 100) * Math.exp(.12 * d.n()), T0 = hot ? top / (1 + age / tc) ** 1.9 : Math.max(top * (1 - .45 * s0), 5e5), late = clamp((s0 - .45) / .5, 0, 1), n2 = hot ? (T0 / top) ** .72 : .55 * (1 - .5 * s0), Hp = 1.7 * 47 * Math.max(T0, 4e5) / 1e6;
      const amp = amp0 * Math.exp(-.1 + .8 * d.n()) * storm * 26 / a.per, lb = d.even(14, 40), lt = d.even(14, 40), pb = d.u(), wb = wave(d, 9), fanT = 7.6e5 * Math.exp(.1 * d.n()), fanL = d.even(16, 60), wide = thin * Math.exp(.22 * d.n()) / mm, wet = late > .35 && hot && !axis.open && d.u() < .3, drop = 7.3 * d.even(0, 100);
      P.forEach((x, i) => {
        const u = U[i]!, half = Math.abs(u - .5) * 2, s = (1 - half) * lm / 2, h = Math.max(len(x) - 1, 0) * mm, blob = Math.exp(.32 * Math.sin(2 * Math.PI * (s / lb - t * 3600 * .07 / lt + pb)) + .25 * wb(u)), foot = clamp(h / 1.3, 0, 1) ** .7; let em: number, T: number;
        if (axis.open) { T = fanT; em = 7 * amp * Math.exp(-u * lm / fanL) * blob; }
        else { T = T0 * (.62 + .38 * (1 - half ** 3)); em = 9 * amp * n2 / (1 + Math.exp(clamp((s - 330 * age) / (.1 * lm + 2), -40, 40))) * Math.exp(-2.6 * late * (1 - half) ** 1.5) * (1 - .8 * late ** 3) * Math.exp(-2 * h / Hp) * Math.exp(tilt * (u - .5) * 2) * blob * (60 / clamp(lm, 48, 260)) ** .8; }
        // Rain: long beads down both legs, of gas at 70 000 K.
        if (wet && half > .12) { const v = ((s / 5.5 + t * 3600 * .085 / 5.5 + drop) % 6.2 + 6.2) % 6.2 - 3.1, bead = 3.5 * amp * Math.exp(-v * v / .5) / 2.2; if (bead > em) { em = bead; T = 7.1e4; } }
        out.add(x, wide * (1 + .25 * Math.sin(Math.PI * u)), em * foot, T);
      });
    }
  }
}
/** Wide soft fans at a region's edges: long lines, cool, bright at the foot and fading over 50 to 150 Mm. */
function fans(L: Lines, a: ThreadAsk, out: Out): void {
  const d = dice(a.seed ^ 81 ^ a.region.uid * 37), { mm } = a, mid = unit(go(unit(a.region.plus), 1, unit(a.region.minus))), sep = len(go(a.region.plus, -1, a.region.minus)), [e0, f0] = level(mid), want = Math.trunc(clamp(90 * sep / .1, 14, 130));
  for (let n = 0, k = 0; n < want && k < 6 * want; k++) {
    const r = unit(go(go(mid, .62 * sep * d.n(), e0), .55 * sep * d.n(), f0)), z = Math.abs(L.up(r)); if (z <= 60 || z >= 1500) continue; n++; if (L.line(go([0, 0, 0], 1.0004, r), 4).length * mm <= 70) continue;
    const [e, f] = level(r), size = d.log(2.6, .4) / mm, far = d.log(42, .45), T = d.log(8.2e5, .08), amp = 1.7 * Math.exp(-.3 + .7 * d.n());
    for (let j = 0; j < Math.max(3, Math.round(14 * a.per / 26)); j++) {
      const s0 = unit(go(go(r, size * .5 * d.n(), e), size * .5 * d.n(), f)), l = L.line(go([0, 0, 0], 1.0004, s0), 160), lm = l.length * mm; if (lm <= 60) continue; if (len(go(l.at[0]!, -1, s0)) > len(go(l.at[159]!, -1, s0))) l.at.reverse(); const reach = Math.min(3.2 * far, .97 * lm), w0 = Math.exp(.3 * d.n()), w1 = .3 * Math.exp(.3 * d.n()), own = Math.exp(.5 * d.n());
      for (const u of U) { const x = u ** 1.3 * reach, g = clamp(x / lm * 159, 0, 158.99), i = Math.floor(g), p = go(l.at[i]!, g - i, go(l.at[i + 1]!, -1, l.at[i]!)), h = Math.max(len(p) - 1, 0) * mm, w = (.3 + .012 * x) * w0; out.add(p, w / mm, 26 / a.per * amp * own * Math.exp(-x / far) * clamp(h / 1.3, 0, 1) ** .7 * (w1 / w) ** 1.2 * clamp((1 - x / reach) / .35, 0, 1), T); }
    }
  }
}
const threadsRound = (_d: Dice, at: readonly V3[]) => { const c = go(at[M - 1]!, -1, at[0]!), n = unit(cross(c, go(at[M >> 1]!, -1, at[0]!))); return at.map((_, i): [V3, V3] => [n, unit(cross(n, go(at[Math.min(i + 1, M - 1)]!, -1, at[Math.max(i - 1, 0)]!)))]); };
/** Long faint loops that join this region to its neighbours, over the equator too. */
function links(L: Lines, a: ThreadAsk, out: Out): void {
  if (!a.others.length) return; const d = dice(a.seed ^ 82 ^ a.region.uid * 41), { mm } = a, mid = unit(go(unit(a.region.plus), 1, unit(a.region.minus))), sep = len(go(a.region.plus, -1, a.region.minus)), [e, f] = level(mid);
  for (let k = 0, n = 0; k < 260 && n < 14; k++) {
    const l = L.line(go([0, 0, 0], 1.0004, unit(go(go(mid, .9 * sep * d.n(), e), .9 * sep * d.n(), f))), M); if (l.open || l.length <= .18) continue; const far = len(go(l.at[0]!, -1, mid)) > len(go(l.at[M - 1]!, -1, mid)) ? l.at[0]! : l.at[M - 1]!, own = len(go(far, -1, mid)), near = Math.min(...a.others.map(o => len(go(far, -1, unit(o))))); if (near > own || near > .16) continue; n++;
    const frames = threadsRound(d, l.at), R = d.log(3, .5) / mm, T0 = d.log(1.15e6, .22), amp = .2 * Math.exp(.8 * d.n());
    for (let j = 0; j < Math.max(5, Math.round(30 * a.per / 26)); j++) { const p = .5 * d.n(), q = .5 * d.n(), w1 = wave(d, 3), w2 = wave(d, 3), w3 = wave(d, 6), own2 = 26 / a.per * amp * Math.exp(-.2 + .6 * d.n()), wide = .34 * Math.exp(.3 * d.n()) / mm; l.at.forEach((x, i) => { const u = U[i]!, k2 = R * (.35 + 1.1 * Math.sin(Math.PI * u)), y = go(go(x, (p + .22 * w1(u)) * k2, frames[i]![0]), (q + .22 * w2(u)) * k2, frames[i]![1]), h = Math.max(len(y) - 1, 0) * mm, half = Math.abs(u - .5) * 2; out.add(y, wide, own2 * Math.exp(.35 * w3(u)) * Math.exp(-h / (47 * T0 / 1e6) / 1.6) * clamp(h / 2, 0, 1), T0 * (.6 + .4 * (1 - half ** 4))); }); }
  }
}
/** Steady loops of an active star: heat along each as a standing loop's, T = most (4 u (1 - u))^(2/7), at even pressure, so the top glows in the hottest band and the legs in cooler ones. */
function steady(L: Lines, a: ThreadAsk, out: Out): void {
  const d = dice(a.seed ^ 83 ^ a.region.uid * 43), mid = unit(go(unit(a.region.plus), 1, unit(a.region.minus))), sep = len(go(a.region.plus, -1, a.region.minus)), [e, f] = level(mid), want = Math.trunc(clamp(60 * sep / .35, 8, 120)), per = 16;
  for (let n = 0, k = 0; n < want && k < 8 * want; k++) {
    const r = unit(go(go(mid, .55 * sep * d.n(), e), .5 * sep * d.n(), f)), z = Math.abs(L.up(r)); if (z <= 80 || d.u() >= clamp(z / 900, .1, 1)) continue; const l = L.line(go([0, 0, 0], 1.0004, r), M); if (l.open || l.length <= .05 || l.length >= 2.2 || l.from * l.to >= 0) continue; n++;
    const frames = threadsRound(d, l.at), R = .02 * Math.sqrt(l.length / .5) * Math.exp(.4 * d.n()), hot0 = Math.exp(d.even(Math.log(2.2e6), Math.log(9e6))), press = Math.exp(.8 * d.n()) * (l.length / .4) ** -.8;
    for (let j = 0; j < per; j++) { const p = .55 * d.n(), q = .55 * d.n(), w1 = wave(d, 3), w2 = wave(d, 3), w3 = wave(d, 6), hot = hot0 * Math.exp(.12 * d.n()), own = press * Math.exp(-.2 + .6 * d.n()), wide = .055 * .02 * Math.exp(.3 * d.n());
      l.at.forEach((x, i) => { const u = U[i]!, hump = Math.sin(Math.PI * u), k2 = R * (.4 + .9 * hump); let y = go(go(x, (p + .18 * w1(u) * hump) * k2, frames[i]![0]), (q + .18 * w2(u) * hump) * k2, frames[i]![1]); const ry = len(y), h1 = Math.max(1, hump * ry + (1 - hump) * len(x)); y = [y[0] / ry * h1, y[1] / ry * h1, y[2] / ry * h1]; const T = Math.max(hot * clamp(4 * u * (1 - u), 2e-4, 1) ** (2 / 7), 2e4); out.add(y, wide, own * (3e6 / T) ** 2 * Math.exp(-(h1 - 1) / .55) * Math.exp(.25 * w3(u)), T); }); }
  }
}
/** Loops after a flare: lines close in order of length; each is filled from its feet, glows hot at the top, cools through the bands and rains out, clumped along the ribbon. */
function arcade(L: Lines, a: ThreadAsk, out: Out): void {
  const { at: c, age: dt, size, strength } = a.flare!, { mm } = a, d = dice(a.seed ^ 78), [e, f] = level(c), many = 5200, w1 = .04, dirs = Array.from({ length: 10 }, () => unit([d.n(), d.n(), d.n()])), ph = dirs.map(() => d.u() * 6.28), slow = (r: V3, from: number, l: number) => { let s = 0; for (let i = 0; i < 5; i++) s += Math.sin(dot(r, dirs[from + i]!) * mm / l * 2 + ph[i]!); return s / 1.6; };
  for (let n = 0, k = 0; n < many && k < 5 * many; k++) {
    const r = unit(go(go(c, .8 * size * d.n(), e), .8 * size * d.n(), f)); if (L.up(r) <= 60) continue; n++; const l = L.line(go([0, 0, 0], 1.0004, r), M), lm = l.length * mm; if (l.open || l.length >= 1.9 * size || lm <= 7 || l.to >= -40) continue;
    const w = slow(r, 0, 5.5), w2 = slow(r, 5, 1.7), x = clamp((l.length / size - .3) / 1.1, 0, .985), age = dt + .35 * Math.log(1 - x) * Math.exp(.1 * w + .06 * w2 + .04 * d.n()); if (age <= 0) continue;
    const tc = .17 * Math.sqrt(clamp(l.length / size, .15, 2)) * Math.exp(.22 * w2 + .1 * d.n()), T0 = 2e7 / (1 + age / tc) ** 1.75, late = clamp((age / tc - 4.2) / 3, 0, 1), amp = Math.exp(.55 * w + .55 * w2 - .3 + .55 * d.n()) * Math.exp(-dt / 5) * strength, fine = w1 * Math.exp(.3 * d.n()), more = (.17 / fine) ** 2 * 2600 / many * .8, drop = 5.7 * n;
    l.at.forEach((p, i) => { const u = U[i]!, half = Math.abs(u - .5) * 2, s = (1 - half) * lm / 2, h = Math.max(len(p) - 1, 0) * mm; let T = T0 * (.6 + .4 * (1 - half ** 4)), em = 70 * amp / (1 + Math.exp(clamp((s - 900 * age) / (.12 * lm), -40, 40))) * Math.exp(-2.2 * late * (1 - half)) * (1 - .9 * late) * (1 + 1.1 * Math.exp(-((half / .16) ** 2)) * Math.exp(-((age / tc - 1.8) ** 2) / 5)) * (T0 / 2e7 + .12) ** .35 * Math.exp(-h / (47 * Math.max(T0, 2e6) / 1e6));
      const young = Math.exp(-age / .045) * Math.exp(-s / 1.3) * amp * 53; if (young > em) { em = young; T = 7e5; } if (T0 < 2.6e5) { const v = ((s / 4 + a.hours * 3600 * .09 / 4 + drop) % 5 + 5) % 5 - 2.5, bead = 3 * amp * Math.exp(-v * v / .8) / 2.2; if (bead > em) { em = bead; T = 7.1e4; } } out.add(p, fine / mm, em * more, T); });
  }
}
export function makeThreads(a: ThreadAsk): ThreadsMade { const L = new Lines(a), out = new Out(); if (a.sort === 'steady') steady(L, a, out); else { bundles(L, a, out); fans(L, a, out); links(L, a, out); } if (a.flare) arcade(L, a, out); return { points: out.done }; }
