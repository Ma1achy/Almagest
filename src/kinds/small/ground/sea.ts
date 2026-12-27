/**
 * The sea from a hand's breadth down (sea.py of cloud/inner-zoom, line by line): sunlit water with a comb jelly, a copepod among what it eats, the pasture of diatoms, one diatom's glass and
 * the bacteria on it, a virus. The bacterium in ice is bacterium.ts; the water and its salt are brine.ts. um, the virus nm. Each old picture had a room of its own width with its own crumbs in it.
 */
import { Things, type LifeId } from '../cell/life';
import { cells, fbm, latticeNoise, soft, u01, vhash } from '../noise';
import { blur, clip, counts, gradient, percentiles } from '../numpy';
import { dirt, swims, type Dweller } from './pond';
import { View, type Picture, type Window } from '../view/scope';

const { sin, cos, sqrt, exp, abs, hypot, max, min, floor, atan2, PI } = Math, SEED = 31;
/** As numpy rounds: halves to the even number. */
const near = (x: number) => { const r = Math.round(x); return r - x === 0.5 && r % 2 ? r - 1 : r; };
const grey = (f: Float64Array, w: number, h: number): Picture => { const a = new Float64Array(3 * w * h); f.forEach((v, i) => { a[3 * i] = a[3 * i + 1] = a[3 * i + 2] = v; }); return { w, h, a }; };

const WATER = 110000, TALL = 0.75;
/** Clear green-blue water lit from above: the path of light through it sets the colour; specks and small beasts drift at all depths, sharp only near the plane of focus. */
export function openWater(p: Window): Picture {
  const { w, h } = p, px = p.field / w, F = WATER, a = new Float64Array(3 * w * h), light = new Float64Array(w * h), W = F / px;
  const u = (i: number) => ((i + 0.5 - w / 2) * px + p.cx) / F, v = (j: number) => ((h / 2 - j - 0.5) * px + p.cy) / F, bell = (x: number) => exp(-x * x);
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o++) {
    const X = u(i), Y = v(j), sun = light[o] = exp(-((X + 0.16) ** 2 / 0.05 + (Y - 0.52) ** 2 / 0.11)), ray = 1 + 0.55 * max(0, fbm(atan2(X + 0.16, 0.95 - Y) * 26, 0.5, 401, 3)) * exp(-(0.5 - Y) * 1.3);
    a[3 * o] = (0.012 + 0.10 * sun ** 1.4) * ray; a[3 * o + 1] = (0.105 + 0.50 * sun + 0.10 * Y) * ray; a[3 * o + 2] = (0.165 + 0.52 * sun + 0.12 * Y) * ray;
  }
  // Rows and columns of the picture between two places, in shares of the water's width.
  const cols = (x0: number, x1: number) => [max(0, Math.trunc((x0 * F - p.cx) / px + w / 2)), min(w, Math.trunc((x1 * F - p.cx) / px + w / 2) + 2)] as const, rows = (y0: number, y1: number) => [max(0, Math.trunc(h / 2 - (y1 * F - p.cy) / px)), min(h, Math.trunc(h / 2 - (y0 * F - p.cy) / px) + 2)] as const;
  for (let n = 0; n < 1500; n++) {
    const z = (u01(SEED, n, 3) - 0.5) * 2, sx = (u01(SEED, n, 1) - 0.5) * 1.06, sy = (u01(SEED, n, 2) - 0.5) * 1.06 * TALL, R = (60 + 520 * u01(SEED, n, 4) ** 7) / F, bl = abs(z) ** 1.3 * 0.012 + 0.6 / W, r = hypot(R, bl), [X0, X1] = cols(sx - 3 * r, sx + 3 * r), [Y0, Y1] = rows(sy - 3 * r, sy + 3 * r), flat = 1 + 0.8 * u01(SEED, n, 5), k = min(1, (R / r) ** 2 * 1.6);
    for (let j = Y0; j < Y1; j++) for (let i = X0; i < X1; i++) {
      const X = u(i) - sx, Y = v(j) - sy, q = hypot(X, Y * flat) + R * 0.35 * latticeNoise(X / R, Y / R, 402 + n), g = soft(R + bl, max(R - bl, 0), q) * k * (0.35 + 0.75 * light[j * w + i]!) * 0.75, o = 3 * (j * w + i);
      a[o]! += g * 0.72; a[o + 1]! += g * 0.82; a[o + 2]! += g * 0.74;
    }
  }
  const beasts = new View(p, 0.05, 1), th = new Things(beasts, 9);
  for (let i = 0; i < 9; i++) th.put('copepod', (u01(SEED, i, 11) - 0.5) * F * 0.9, (u01(SEED, i, 12) - 0.5) * F * 0.62, 6.28 * u01(SEED, i, 13), 1100 + 900 * u01(SEED, i, 14), 0, 40 + i);
  th.put('copepod', 0, 0, 0.35, 1450, 0, 1);
  const lum = blur(Float64Array.from(beasts.phase[0]!, (x, i) => (beasts.haze[0]?.[i] ?? 0) + 0.02 * x), w, h, 0.6);
  // A comb jelly, all but clear: bent light at its rim and eight rows of beating combs.
  const c = cos(-0.35), s = sin(-0.35);
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o++) {
    const sun = light[o]!, b = (1 - exp(-lum[o]! * 0.8)) * (0.35 + 0.6 * sun); a[3 * o]! += 0.9 * b; a[3 * o + 1]! += 0.72 * b; a[3 * o + 2]! += 0.6 * b;
    const jx = u(i) - 0.235, jy = v(j) + 0.10, X = jx * c + jy * s, Y = jy * c - jx * s;
    if (hypot(X, Y) < 0.13) {
      const wide = 0.058 * sqrt(clip(1 - (X / 0.105) ** 2, 0, 1)), inside = abs(X) < 0.105, glow = (inside ? bell((abs(Y) - wide) / 0.0025) * 0.35 : 0) + (abs(Y) < wide ? 0.05 + 0.10 * (abs(Y) / (wide + 1e-6)) ** 4 : 0) + exp(-((Y / 0.008) ** 2 + ((X + 0.01) / 0.055) ** 2)) * 0.12;
      if (abs(X) < 0.085) for (let k = 0; k < 5; k++) { const row = bell((Y - wide * sin((k - 2) * 0.62)) / 0.0017), beat = 0.5 + 0.5 * sin(X * 900 + 2 * sin(X * 40) + k), hue = X * 60 + k * 0.8, m = row * beat ** 2 * 0.5; a[3 * o]! += m * (0.5 + 0.5 * sin(hue)); a[3 * o + 1]! += m * (0.5 + 0.5 * sin(hue + 2.1)); a[3 * o + 2]! += m * (0.5 + 0.5 * sin(hue + 4.2)); }
      const g = glow * (0.5 + sun); a[3 * o]! += 0.55 * g; a[3 * o + 1]! += 0.8 * g; a[3 * o + 2]! += 0.85 * g;
    }
    for (let k = 0; k < 3; k++) a[3 * o + k] = clip(1 - exp(-a[3 * o + k]! * 1.5), 0, 1) ** (1 / 1.55);
  }
  return { w, h, a };
}

type Put = readonly [LifeId, number, number, number, number, number];
interface Room { field: number; na: number; deep: number; gain: number; whips: number; bits: number; rods: number; put: readonly Put[] }
const MANY = (['pennate', 'chain', 'centric', 'armoured'] as const).map((k, i) => [k, [90, 20, 70, 40][i]!] as const);
/** The diatom whose glass is next: at 1150, 650 of the grazer's picture, in the middle of the two after it. */
export const DIATOM = [1150, 650] as const;
const PASTURE: readonly Put[] = [['centric', 0, 0, 0, 92, 0], ['chain', -215, 95, 0.4, 21, 0], ['chain', 210, 150, -0.5, 17, 5], ['horned', 190, -110, 0.9, 150, 0], ['pennate', -90, -170, 0.5, 92, 0], ['pennate', 70, 190, 2.2, 78, -6], ['armoured', -130, -45, 1.8, 40, 0], ['armoured', 105, 60, 3.3, 34, 5], ['ciliate', -270, -120, 2.7, 95, 4], ['chain', 40, -215, 2.9, 14, -4]];
const ROOMS = {
  grazer: { field: 3100, na: 0.3, deep: 45, gain: 2.6, whips: 40, bits: 160, rods: 0, put: [['copepod', 60, -30, 0.42, 1480, 0], ['horned', 950, -650, 0.4, 160, 0], ['horned', -1150, 800, 2, 150, 6], ['centric', ...DIATOM, 0, 100, 0], ...Array.from({ length: 44 }, (_, i): Put => [MANY[i % 4]![0], (u01(3, i, 1) - 0.5) * 3000, (u01(3, i, 2) - 0.5) * 2300, 6.3 * u01(3, i, 5), MANY[i % 4]![1], (u01(3, i, 4) - 0.5) * 60])] },
  pasture: { field: 640, na: 0.5, deep: 16, gain: 2, whips: 60, bits: 120, rods: 500, put: PASTURE }, box: { field: 150, na: 0.95, deep: 10, gain: 1.5, whips: 5, bits: 50, rods: 420, put: PASTURE },
} satisfies Record<string, Room>;
export type RoomId = keyof typeof ROOMS;
/** All that lives in a room of the sea, in the old program's order, and the optics of its picture. */
export function seaLife(name: RoomId): { life: Dweller[]; view: { na: number; planes: number; deep: number; seed: number; gain: number; lift: number } } {
  const r: Room = ROOMS[name], F = r.field, life: Dweller[] = r.put.map(([k, x, y, a, s, z], i) => [k, x, y, a, s, z, i + 1]);
  for (const [kind, n, s, first] of [['whip', r.whips, 16, 100], ['rod', r.rods, 17, 500]] as const) for (let i = 0; i < n; i++) life.push([kind, (u01(s, i, 1) - 0.5) * F, (u01(s, i, 2) - 0.5) * F * 0.75, 6.28 * u01(s, i, 3), null, (u01(s, i, 4) - 0.5) * 2 * r.deep, first + i]);
  return { life, view: { na: r.na, planes: 5, deep: r.deep, seed: 13, gain: r.gain, lift: 1 } };
}
/** `still`: without those that swim. */
export function plankton(p: Window, name: RoomId, still = false): Picture {
  const r: Room = ROOMS[name], F = r.field, { life, view: V } = seaLife(name), v = new View(p, V.na, V.planes, V.deep), th = new Things(v, V.seed);
  for (const d of life) if (!still || !swims(d[0])) th.put(...d);
  dirt(v, 19, r.bits, F / 900, F / 90, { field: F, tall: F * TALL });
  return v.picture('dark', 520, r.gain);
}

/** The middle of the valve in the old picture of its glass, um. */
export const VALVE = [-27, -15] as const;
/** Height of a centric diatom's valve, um, and its order of pores: chambers 2 um apart, in each floor a sieve of pores .25 um wide .4 apart, in each of those a skin of 50 nm holes (SEARCH). */
export function glass(x: number, y: number, px: number): number {
  const X = x - VALVE[0], Y = y - VALVE[1], r = hypot(X, Y), th = atan2(Y, X), P = 2, q0 = X / P + 0.5 * fbm(X / 30, Y / 30, 417, 2), q1 = Y / P + 0.4 * fbm(Y / 30, (X + 50) / 30, 417, 2), { d1, d2, I, J, vx, vy } = cells(q0, q1, 411, 0.30, true);
  const bowl = soft(0.10, 0.34, (d2 - d1) * P * 0.5); let h = 1.5 * cos(r / 52 * 1.5) - 0.85 * bowl + 0.035 * fbm(x / 0.7, y / 0.7, 413, 5, px / 0.7) - (vhash(I, J, 419) < 0.035 ? 0.7 * bowl : 0);
  if (px < 0.12) {
    const u = vx * P, v = vy * P, net = (a: number, b: number, q: number) => { const row = near(b / (q * 0.866)), odd = 0.5 * (((row % 2) + 2) % 2); return [a - (near(a / q - odd) + odd) * q, b - row * q * 0.866] as const; }, [sx, sy] = net(u, v, 0.40), hole = hypot(u, v) < 0.86 ? soft(0.135, 0.105, hypot(sx, sy)) * bowl : 0;
    if (bowl > 0.6) h += 0.20 * (1 - hole) * soft(0.86, 0.80, hypot(u, v));
    if (px < 0.012) { const [ax, ay] = net(sx, sy, 0.10); h += 0.16 * hole * (1 - soft(0.029, 0.022, hypot(ax, ay))); }
  }
  h += -9 * soft(44.8, 47, r) + 0.5 * exp(-(((r - 44.3) / 0.5) ** 2));
  const at = (th - (floor(th / (2 * PI) * 90) + 0.5) * 2 * PI / 90) * 42.6, e = hypot(at, r - 42.6); return h + soft(0.42, 0.30, e) - 0.8 * soft(0.17, 0.12, e);
}
/** The bacterium on the glass that the ice shows: place, um, and turn. */
export const LODGER = [0.15, 0.1, 0.5] as const;
export function onGlass(p: Window, seed = 3): Picture {
  const { w, h } = p, px = p.field / w, z = new Float64Array(w * h), dome = (x: number, y: number) => 1.5 * cos(hypot(x + 27, y + 15) / 52 * 1.5);
  const rods = Array.from({ length: 34 }, (_, i) => { const r = (k: number) => u01(SEED, 21, i, k), bx = i ? (r(1) - 0.5) * 26 : LODGER[0], by = i ? (r(2) - 0.5) * 20 : LODGER[1], a = i ? 6.28 * r(3) : LODGER[2]; return { bx, by, c: cos(a), s: sin(a), L: i ? 0.10 + 0.30 * r(4) ** 1.5 : 0.33, R: i ? 0.13 + 0.09 * r(5) : 0.13, bend: i ? 0.5 * (r(6) - 0.2) : 0.38, top: dome(bx, by) }; });
  const threads = Array.from({ length: 9 }, (_, i) => { const a = 3.14 * u01(SEED, 22, i, 1); return { i, c: cos(a), s: sin(a), o: (u01(SEED, 22, i, 2) - 0.5) * 24, w: 0.012 + 0.022 * u01(SEED, 22, i, 3) }; });
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    const x = (i + 0.5 - w / 2) * px + p.cx, y = (h / 2 - j - 0.5) * px + p.cy; let v = glass(x, y, px);
    for (const b of rods) {
      const X = (x - b.bx) * b.c + (y - b.by) * b.s; if (abs(X) > 1) continue; const Y = (y - b.by) * b.c - (x - b.bx) * b.s - b.bend * X * X, d2 = max(abs(X) - b.L, 0) ** 2 + Y * Y;
      if (d2 < b.R * b.R) v = max(v, b.top + 0.10 + sqrt(b.R * b.R - d2) + 0.010 * fbm(X / 0.05, Y / 0.05, 431, 3, px / 0.05));
    }
    // Slime, dried to threads.
    for (const t of threads) {
      const l = x * t.c + y * t.s, c0 = x * t.s - y * t.c - t.o; if (abs(c0) > 2.4) continue; const c = c0 - 0.9 * fbm(l / 3.1, t.i, 460, 4), wide = t.w * (1 + 0.5 * latticeNoise(l / 0.5, t.i, 462));
      if (abs(c) < wide) v = max(v, dome(x, y) + 0.02 + sqrt(max(wide * wide - c * c, 0)));
    }
    z[k] = v;
  }
  return relief(z, w, h, px, 130, seed);
}
/** A height map under a scanning electron beam: tilt, thin edges, the detector's side, hollows that keep their electrons (scope.py, relief). */
export function relief(z: Float64Array, w: number, h: number, px: number, per = 120, seed = 1, side = 0.55, deep = 1): Picture {
  const [gy, gx] = gradient(z, w, h, px), occ = new Float64Array(w * h).fill(1), fine = blur(z, w, h, 1.6);
  for (const [r, k] of [[3, 0.5], [9, 0.7], [28, 0.8]] as const) blur(z, w, h, r).forEach((b, i) => { occ[i]! *= clip(1 - k * deep * max(b - z[i]!, 0) / (r * px * 1.3 + 1e-12), 0.12, 1); });
  const raw = z.map((v, i) => { const X = gx[i]!, Y = gy[i]!, c = 1 / sqrt(1 + X * X + Y * Y), t = min(1 / c, 3.4) - 1, lit = 0.5 + 0.5 * (-X * 0.75 + Y * 0.55 + 0.4) * c; return (0.30 + 0.30 * t + side * lit * 0.6 + 0.28 * min(max(v - fine[i]!, 0) / px, 1.2)) * occ[i]!; }), soft_ = blur(raw, w, h, 0.55), mid = percentiles(raw, [50])[0]!;
  const a = counts(soft_.map(v => v / mid), per, seed), [p10, p90] = percentiles(a, [10, 90]) as [number, number], s = max((p90 - p10) / 2.56, 0.05), out = new Float64Array(3 * w * h);
  a.forEach((v, i) => { const q = clip(0.42 + (v - 1) * min(0.19 / s, 1.6), 0, 1); out[3 * i] = out[3 * i + 1] = q; out[3 * i + 2] = 0.985 * q; }); return { w, h, a: out };
}

const TAIL = [[-31.5, 7.5, 3.2, 0.80], [-37.5, 5.2, 3.4, 0.72], [-43.5, 3, 3.6, 0.66]] as const, ARMS = [[21, -40], [17, -49], [24, -30]] as const;
/** One virus, stained with a heavy salt that fills what is not protein (bright on dark). Head of twenty faces, stub of a tail. nm. */
export function phage(p: Window, seed = 9): Picture {
  const { w, h } = p, px = p.field / w, g = new Float64Array(w * h), c = cos(-0.25), s = sin(-0.25), bell = (x: number) => exp(-x * x);
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o++) {
    const x = (i + 0.5 - w / 2) * px + p.cx, y = (h / 2 - j - 0.5) * px + p.cy, u = x * c + y * s, v = y * c - x * s - 8, U = abs(u), hx = max(U * 0.866 + abs(v) * 0.5, abs(v), 0); let f = soft(29.5, 27.5, hx) * (0.74 + 0.10 * bell((hx - 26) / 2.2));
    f *= 0.84 + 0.16 * soft(0.42, 0.2, cells(u / 6.4, v / 6.4, 451, 0.35, true).d1);
    // Each face of the shell takes the stain by its slope.
    f *= 1 + 0.16 * (U * 1.15 < 16 - abs(v + 2) ? 0.7 : v > U * 0.5 ? 1 : u < 0 ? 0.2 : -1);
    // A tail too short to bend, as on most viruses of the open sea.
    for (const [yy, w0, h0, b0] of TAIL) f = max(f, b0 * soft(w0 + 0.7, w0 - 0.7, U + 0.5 * abs(v - yy)) * soft(h0 + 0.6, h0 - 0.6, abs(v - yy)));
    for (const e of [-1, 1]) ARMS.forEach(([ex, ey], q) => { const dx = ex - 6, dy = ey + 35, t = clip(((e * u - 6) * dx + (v + 35) * dy) / (dx * dx + dy * dy), 0, 1), sag = 2.2 * sin(t * PI) * (q ? 1 : -1); f = max(f, (0.42 + 0.12 * t) * exp(-((hypot(e * u - 6 - t * dx, v + 35 - t * dy - sag) / 1.5) ** 2))); });
    f *= 1 + 0.16 * fbm(x / 5, y / 5, 456, 3);
    const pool = hx > 28 ? 1 - 0.50 * exp(-max(hx - 29, 0) / (9 + 5 * clip(fbm(x / 40, y / 40, 457, 2), -1, 1))) : 1;
    g[o] = max((0.36 + 0.10 * fbm(x / 50, y / 50, 453, 4)) * pool, f) + 0.05 * fbm(x / 2.2, y / 2.2, 455, 3, px / 2.2);
  }
  return grey(blur(counts(blur(g, w, h, 0.9 / px), 260 * min(1, px * px * 5), seed), w, h, 0.5 / px).map(v => clip(v * 1.02, 0, 1)), w, h);
}
