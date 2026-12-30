import { positivePower } from '../../../../core/math/det';
import { gradientNoise2D as g2 } from '../../terrain/lava-places/noise';
import { clamp, sat, smooth } from '../../terrain/noise';
import type { Course, CoursePlace } from './course';

export interface Banks {
  readonly bankM: number;
  readonly bar: number;
  readonly riffle: number;
  readonly steps: readonly [share: number, apartWidths: number];
  readonly green: number;
  readonly hillsM: number;
}

export interface Stretch {
  readonly course: Course;
  readonly lakes: readonly Course[];
  readonly banks: Banks;
  readonly seed: number;
  readonly gravityMS2: number;
  readonly landM: (x: number, y: number) => number;
  readonly plain: number;
  readonly reachM: number;
  readonly stageM: number;
}

export function fallM(s: Stretch, a: CoursePlace): number {
  const [share, apart] = s.banks.steps;
  if (share <= 0) return a.v.z;
  const long = apart * a.v.w;
  const t = a.s / long + 0.35 * g2(a.s / long * 0.7, 3, s.seed + 5) + 0.10 * g2(a.n / a.v.w * 2.2, a.s / long * 0.5, s.seed + 6);
  const f = t - Math.floor(t), drop = a.v.slope * long, steep = 0.14, q = (f - 1 + steep) / steep;
  const shape = f < 1 - steep ? 0 : q * q * (3 - 2 * q);
  return a.v.z + share * drop * (f - shape);
}

export function levelM(s: Stretch, x: number, y: number): number | undefined {
  const a = s.course.near(x, y, s.reachM);
  if (!a) return undefined;
  return s.stageM + fallM(s, a) - clamp(a.v.k * a.n * a.v.u * a.v.u / s.gravityMS2, -0.05, 0.05) * smooth(1.2, 0.5, Math.abs(a.n) / a.v.w);
}

const wobbleM = (s: Stretch, x: number, y: number, w: number): number =>
  w * (0.10 * g2(x / (1.1 * w), y / (1.1 * w), s.seed + 11) + 0.05 * g2(x / (0.35 * w), y / (0.35 * w), s.seed + 12) + 0.02 * g2(x / (0.12 * w), y / (0.12 * w), s.seed + 13));

export function groundM(s: Stretch, x: number, y: number): number {
  const a = s.course.near(x, y, s.reachM);
  if (!a) return s.landM(x, y);
  const v = a.v, { banks, seed } = s, w = v.w, n = a.n + wobbleM(s, x, y, w), water = fallM(s, a);
  const turn = clamp(v.k * w * 3, -1, 1), half = 0.5 * w, u = n / half, out = -turn * (u < 0 ? -1 : 1), bend = Math.max(out, -1) * banks.bar;
  let z: number;
  if (Math.abs(u) < 1) {
    const c = clamp(-turn * 0.45 * banks.bar, -0.6, 0.6), q = u > c ? (u - c) / (1 - c) : (c - u) / (1 + c);
    const section = 1 - positivePower(q, 2.2 + 2 * Math.max(bend, 0));
    const pool = 1 + banks.riffle * (g2(a.s / (3.1 * w), 0.5, seed + 21) * 1.6 + 0.8 * Math.abs(turn)) + 0.25 * g2(x / (0.5 * w), y / (0.5 * w), seed + 22);
    const scour = banks.steps[0] > 0 ? 1 + 1.2 * Math.max(fallM(s, { ...a, s: a.s - 0.35 * w }) - water, 0) / Math.max(v.d, 0.05) : 1;
    z = water - 1.45 * v.d * section * Math.max(pool, 0.18) * Math.min(scour, 2.5);
  } else {
    const e = Math.abs(n) - half;
    const bank = banks.bankM * (1 + 0.35 * g2(x / (2.4 * w), y / (2.4 * w), seed + 31));
    const cut = 1 - Math.exp(-e / (0.45 * bank + 0.02 * w));
    const t = e / (0.9 * w + 3 * bank), gentle = 0.72 * (1 - Math.exp(-1.6 * t)) + 0.28 * smooth(0.9, 1.5, t);
    const b = bank * (gentle + (cut - gentle) * smooth(-0.55, 0.35, bend + 0.35 * (1 - banks.bar)));
    const far = smooth(0.25, s.plain, e / w);
    const bumps = banks.hillsM * (0.6 * g2(x / 23, y / 23, seed + 41) + 0.3 * g2(x / 7, y / 7, seed + 42));
    z = water + b + bumps * smooth(0, 1.5 * w, e) + Math.max(s.landM(x, y) - water - b, -0.6 * b) * far;
  }
  z += 0.05 * Math.min(w, 6) * 0.12 * g2(x / 0.9, y / 0.9, seed + 51);
  for (const lake of s.lakes) {
    const b = lake.near(x, y, 3 * w);
    if (!b) continue;
    const q = Math.abs(b.n) / (0.5 * b.v.w), dish = b.v.z - 0.9 * v.d * (1 - q * q);
    z = Math.min(z, q < 1 ? dish : Math.max(dish, b.v.z) + (q - 1) * 0.7 * banks.bankM);
  }
  return z;
}

export function turf(s: Stretch, x: number, y: number): number {
  const a = s.course.near(x, y, 30 * s.course.p[0]!.w);
  if (!a) return s.banks.green;
  const { seed } = s, e = Math.abs(2 * a.n / a.v.w) - 1, up = groundM(s, x, y) - fallM(s, a);
  const lee = smooth(0.3, -0.3, -clamp(a.v.k * a.v.w * 3, -1, 1) * (a.n < 0 ? -1 : 1));
  return s.banks.green
    * smooth(0.25, 0.7, up / s.banks.bankM + 0.35 * g2(x / 1.9, y / 1.9, seed + 81) + 0.2 * g2(x / 0.4, y / 0.4, seed + 82))
    * smooth(0.02, 0.05 + 0.20 * lee, e + 0.12 * g2(x / (0.3 * a.v.w), y / (0.3 * a.v.w), seed + 83));
}

export function driftMS(s: Stretch, x: number, y: number): [number, number] {
  const a = s.course.near(x, y, s.reachM);
  if (!a) return [0, 0];
  const q = Math.abs(2 * a.n / a.v.w), speed = 1.25 * a.v.u * positivePower(Math.max(1 - q * q, 0.05), 0.45);
  return [a.tx * speed, a.ty * speed];
}

export function bedStones(s: Stretch, x: number, y: number): { keep: number; sizeShare: number } {
  const w = s.course.near(x, y, s.reachM)?.v.w;
  if (w === undefined) return { keep: 0, sizeShare: 1 };
  const a = s.course.near(x, y, 4 * w);
  if (!a) return { keep: 0, sizeShare: 1 };
  const { seed } = s, { bar } = s.banks, u = 2 * a.n / a.v.w;
  const out = -clamp(a.v.k * a.v.w * 3, -1, 1) * (u < 0 ? -1 : 1), e = Math.max(Math.abs(u) - 1, 0), o = smooth(-0.25, 0.45, out);
  const keep = smooth(1.5 + 0.5 * bar, 0.55, e * (1 + 0.4 * (1 - bar))) * (1 - o) + smooth(0.16, 0.02, e) * o;
  const patch = 0.75 + 0.7 * g2(x / (0.45 * w), y / (0.45 * w), seed + 61) + 0.35 * g2(x / (0.13 * w), y / (0.13 * w), seed + 62);
  return {
    keep: keep * Math.max(patch, 0) * smooth(1.35, 0.5, e + 0.5 * g2(x / (0.8 * w), y / (0.8 * w), seed + 65)),
    sizeShare: Math.pow(2, 0.9 * (1 - Math.min(e, 1.4)) - 0.5 + 0.9 * g2(x / w, y / w, seed + 63)),
  };
}

// source: cloud/rivers-lakes paint.rs: ground is wet within a band of 0.1 m over the water it stands by.
export const wetness = (overWaterM: number, bandM = 0.1): number => sat(smooth(bandM, 0, overWaterM));
