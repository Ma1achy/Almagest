import { each } from '../../../core/math/geometry/components';
import { add, cross, dot, len, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';

// source: ring-law.wgsl, the processor's side of the same law.
export const RUNGS = 33, LOW = .004, rung = (j: number) => LOW * (1 / LOW) ** (j / (RUNGS - 1)), rungOf = (mu: number) => Math.min(Math.max(Math.log(mu / LOW) / Math.log(1 / LOW), 0), 1) * (RUNGS - 1);
export const RING_ROW = 8;
export const RING_EDGE = 2048;
export const RING_MOONS = 4;
export const rungTexels = (across: number) => 4 * across;

export interface RingStones { readonly power: number; readonly surge: number }
export const stones = (c: number, law: RingStones, scaled: number) => { const a = Math.acos(Math.min(Math.max(c, -1), 1)); return scaled * (Math.PI - a) ** law.power * (1 + law.surge * Math.exp(-a / .008) + .25 * Math.exp(-a / .09)); };
export const dustLaw = (c: number) => [[.985, .10], [.93, .16], [.70, .36], [.15, .38]].reduce((o, [g, f]) => o + f! * (1 - g! * g!) / (1 + g! * g! + 2 * g! * c) ** 1.5, 0);

export interface RingRungs { readonly first: number; readonly each: number; readonly held: number }
export interface Moonlet { readonly centre: Vec3; readonly radius: number }

export interface RingSheet {
  readonly r0: number;
  readonly wide: number;
  readonly across: number;
  readonly radiusM: number;
  readonly tall: number;
  readonly haze: number;
  readonly dust: Vec3;
  readonly stonesScale: number;
  readonly stonesLaw: RingStones;
  readonly rungs: RingRungs;
  readonly looks: Float32Array;
  readonly means: Float32Array;
  readonly edge: Float32Array;
  readonly moons: readonly Moonlet[];
}

export interface RingPlace {
  readonly centreM: Vector3;
  readonly pole: Vector3;
  readonly sunDir: Vector3;
  readonly sunWidth: number;
  readonly irradianceWm2: Vec3;
}

export interface RingSeen {
  readonly distanceM: number;
  readonly radianceWm2Sr: Vec3;
  readonly passes: number;
}

function mean(table: Float32Array, first: number, across: number, a: number, b: number, width: number): number[] {
  const level = Math.floor(Math.min(Math.max(Math.floor(Math.log2(Math.max(b - a, 1))) - 1, 0), Math.log2(across)));
  const k = 2 ** -level, lo = a * k, hi = b * k, row = first + 2 * across - (2 * across >> level);
  const out = new Array<number>(RING_ROW).fill(0);
  for (let i = Math.floor(lo); i < hi && i < (across >> level); i++) {
    const part = Math.min(hi, i + 1) - Math.max(lo, i);
    for (let n = 0; n < RING_ROW; n++) out[n]! += part * table[(row + i) * RING_ROW + n]!;
  }
  return out.map(v => v / (width * k));
}

export function ringSpan(across: number, r0: number, wide: number, r: number, w: number) {
  const fine = across / wide, width = Math.max(w * fine, 1), mid = (r - r0) * fine;
  const a = Math.min(Math.max(mid - .5 * width, 0), across), b = Math.min(Math.max(mid + .5 * width, 0), across);
  return { a, b, share: (b - a) / width, width };
}

type Span = ReturnType<typeof ringSpan>;

function atRungs(sheet: RingSheet, span: Span, mu: number): number[] {
  const { first, each: step, held } = sheet.rungs;
  const u = Math.min(Math.max((Math.log(mu / LOW) / Math.log(1 / LOW) * (RUNGS - 1) - first) / step, 0), held - 1);
  const j = Math.min(Math.floor(u), held - 2);
  const low = rung(Math.min(first + j * step, RUNGS - 1)), high = rung(Math.min(first + (j + 1) * step, RUNGS - 1));
  const f = Math.min(Math.max((mu - low) / (high - low), 0), 1);
  const rows = 2 * sheet.across;
  const one = mean(sheet.looks, j * rows, sheet.across, span.a, span.b, span.width);
  const two = mean(sheet.looks, (j + 1) * rows, sheet.across, span.a, span.b, span.width);
  return one.map((v, n) => v * (1 - f) + two[n]! * f);
}

export function ringEclipse(edge: Float32Array, tall: number, haze: number, p: Vector3, s: Vector3, width: number): number {
  const q: Vector3 = [p[0], p[1], p[2] * tall], e_: Vector3 = [s[0], s[1], s[2] * tall];
  const d = -dot(q, e_) / dot(e_, e_);
  if (d <= 0) return 1;
  const e = len(add(q, scale(e_, d))) - 1, soft = width * d;
  if (e > 40 * haze + soft) return 1;
  if (e < -60 * haze - soft) return 0;
  let o = 0;
  for (let k = 0; k < 5; k++) {
    const u = -.8 + .4 * k, f = ((e + u * soft) / haze + 60) / 100 * (RING_EDGE - 1), part = Math.sqrt(1 - u * u) / 4.1716;
    if (f <= 0) continue;
    if (f >= RING_EDGE - 1) { o += part; continue; }
    const i = Math.floor(f);
    o += part * (edge[4 * i]! + (edge[4 * i + 1]! - edge[4 * i]!) * (f - i));
  }
  o = Math.min(o, 1);
  return soft <= 1 ? o : 1 - (1 - o) / (soft * soft);
}

export function moonShare(to: Vector3, radius: number, s: Vector3, width: number): number {
  const d = dot(to, s);
  if (d <= radius) return 1;
  const off = len(sub(to, scale(s, d))), p = d * width;
  if (off > radius + p) return 1;
  const t = Math.min(Math.max((radius + p - off) / (2 * Math.min(p, radius)), 0), 1);
  return 1 - Math.min(1, (radius / p) ** 2) * t * t * (3 - 2 * t);
}

/** Two directions in the ring's plane, so that z runs along the pole. */
export function ringAxes(pole: Vector3): [Vector3, Vector3] {
  const x = unit(cross(Math.abs(pole[0]) < .9 ? [1, 0, 0] : [0, 1, 0], pole));
  return [x, cross(pole, x)];
}

/** Where a ray from the eye crosses a ring and the light it takes on there, before what stands nearer. */
export function ringAlong(sheet: RingSheet, place: RingPlace, dir: Vector3, focalPx: number): RingSeen | undefined {
  const { centreM, pole, sunDir, sunWidth, irradianceWm2 } = place;
  const down = dot(dir, pole);
  if (Math.abs(down) < 1e-9) return;
  const distanceM = dot(centreM, pole) / down;
  if (!(distanceM > 0)) return;
  const at = scale(sub(scale(dir, distanceM), centreM), 1 / sheet.radiusM);
  const [ex, ey] = ringAxes(pole), inPlane: Vector3 = [dot(at, ex), dot(at, ey), 0], r = Math.hypot(inPlane[0], inPlane[1]);
  const v = scale(dir, -1), vr: Vector3 = [dot(v, ex), dot(v, ey), dot(v, pole)], s: Vector3 = [dot(sunDir, ex), dot(sunDir, ey), dot(sunDir, pole)];
  const mu = Math.min(Math.max(Math.abs(vr[2]), LOW), 1);
  const out = (inPlane[0] * vr[0] + inPlane[1] * vr[1]) / Math.max(r * Math.hypot(vr[0], vr[1]), 1e-9);
  const w = distanceM / (focalPx * sheet.radiusM) * Math.sqrt(Math.max((out / mu) ** 2 + 1 - out * out, 0));
  if (r + w < sheet.r0 || r - w > sheet.r0 + sheet.wide) return;
  const span = ringSpan(sheet.across, sheet.r0, sheet.wide, r, w);
  if (!(span.share > 0)) return;
  const rows = atRungs(sheet, span, mu);
  const passes = rows[0]! + 1 - span.share;
  const c = dot(v, sunDir), bright = stones(c, sheet.stonesLaw, sheet.stonesScale), dusty = dustLaw(c) * rows[4]!;
  let lit = ringEclipse(sheet.edge, sheet.tall, sheet.haze, inPlane, s, sunWidth);
  for (const moon of sheet.moons) {
    const to: Vector3 = [dot(moon.centre, ex) - inPlane[0], dot(moon.centre, ey) - inPlane[1], dot(moon.centre, pole)];
    lit *= moonShare(to, moon.radius, s, sunWidth);
  }
  const radianceWm2Sr: Vec3 = each(i => (rows[1 + i]! * bright + sheet.dust[i]! * dusty + rows[5 + i]!) * lit * irradianceWm2[i]! / Math.PI);
  return { distanceM, radianceWm2Sr, passes };
}

/** Share of the star's light that reaches a point of the planet (metres from the eye) through its own ring. */
export function ringOverGlobe(sheet: RingSheet, place: RingPlace, atM: Vector3): number {
  const { centreM, pole, sunDir } = place;
  const rel = scale(sub(atM, centreM), 1 / sheet.radiusM), down = dot(sunDir, pole);
  if (Math.abs(down) < 1e-6) return 1;
  const t = -dot(rel, pole) / down;
  if (!(t > 0)) return 1;
  const r = len(add(rel, scale(sunDir, t)));
  const span = ringSpan(sheet.across, sheet.r0, sheet.wide, r, 2 * sheet.wide / sheet.across);
  if (!(span.share > 0)) return 1;
  return mean(sheet.means, 0, sheet.across, span.a, span.b, span.width)[4]! + 1 - span.share;
}
