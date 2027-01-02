import { cubic } from '../../surfaces/pages';
// source: cloud/planet-land-2 planet-surfaces/worlds.ts
import { acos, asin, atan2, exp, positivePower, pow } from '../../../../core/math/det';
import { CELLS } from '../../../../core/math/geometry/cube';
import type { Vector3 } from '../../../../core/math/vec';
import { byName } from '../../../../core/random/chain';
import type { Sheet } from '../../planet-sites/land/ground/relief';
import type { Inside } from '../../planet-sites/land/inside';
import { exposure } from '../craters-law';
import { add, clamp, dot, fbm, mix, noise, scale, smooth, unit } from '../noise';
import type { HeightForm } from './gives';

export const RELIEF_FIELDS = { h: 0, relief: 1, age: 2, sand: 3, rift: 4, low: 5 }, FIELDS = 6;
const SHIELD_CAP = pow(0.86, 0.85);

interface PlateRelief {
  readonly seed: number;
  readonly radiusM: number;
  readonly inside: Inside;
  readonly low: Vector3;
  readonly oldestGyr: number;
  readonly elapsedGyr?: number;
}

export const SHIELD_GYR = 0.6;
const FORMS = {
  swell: { id: 'uplift swell', name: 'uplift', ageGyr: 2.6, why: 'Broad uplift raised the crust' },
  shield: { id: 'shield volcano', name: 'shield and summit pit', ageGyr: SHIELD_GYR, why: 'Volcanism built a shield and cut a summit pit' },
  rift: { id: 'rift valley', name: 'extension', ageGyr: 0.7, why: 'Rifting lowered the crust' },
} as const;

type PlateForm = typeof FORMS[keyof typeof FORMS];
type Observe = (form: PlateForm, index: number, heightChangeM: number, widthM: number) => void;
interface PlateTrace { readonly index: number; readonly forms: HeightForm[] }

function measures(seed: number, elapsedGyr: number) {
  const parts = new Map<string, { form: PlateForm; heightChangeM: number; widthSumM2: number; weightM: number }>();
  return {
    at(weight: number): Observe {
      return (form, index, heightChangeM, widthM) => {
        const deltaM = weight * heightChangeM;
        if (deltaM === 0) return;
        const key = form.id + '/' + index;
        let sample = parts.get(key);
        if (!sample) parts.set(key, sample = { form, heightChangeM: 0, widthSumM2: 0, weightM: 0 });
        sample.heightChangeM += deltaM;
        sample.widthSumM2 += Math.abs(deltaM) * widthM;
        sample.weightM += Math.abs(deltaM);
      };
    },
    forms(): HeightForm[] {
      return [...parts.entries()].filter(([, part]) => part.heightChangeM !== 0)
        .map(([key, { form, heightChangeM, widthSumM2, weightM }]) => ({
          id: form.id, why: form.why, seed: byName(seed, 'land', key),
          parts: [{ name: form.name, heightChangeM, widthM: widthSumM2 / weightM, ageGyr: form.ageGyr + elapsedGyr }],
        }));
    },
  };
}

const warp = (d: Vector3, f: number, a: number, s: number): Vector3 => {
  const q = scale(d, f), o: Vector3 = [0, 0, 0];
  for (let i = 0, k = 1; i < 3; i++, k *= 2) {
    o[0] += noise(q[0] * k, q[1] * k, q[2] * k, s + i) / k;
    o[1] += noise(q[0] * k + 31, q[1] * k, q[2] * k, s + 7 + i) / k;
    o[2] += noise(q[0] * k, q[1] * k + 17, q[2] * k, s + 13 + i) / k;
  }
  return unit(add(d, scale(o, a)));
};

function macro(w: PlateRelief, d: Vector3, o: Float64Array, i: number, observe?: Observe): void {
  const s = w.seed, n = (f: number, seed: number) => noise(d[0] * f, d[1] * f, d[2] * f, s + seed);
  const small = Math.min(1, w.radiusM / 2.5e5);
  const low = smooth(0.03, 0.17, dot(warp(d, 2.2, 0.16, s), w.low) - 0.12);
  let h = (mix(1800, -3900, low) + mix(500, 180, low) * fbm(d, 0.7, 1, 0.8, 0.02, s + 5, 0.01)) * small;
  let age = exposure(mix(w.oldestGyr, w.oldestGyr - 0.6, low)), relief = mix(0.35, 0.05, low);
  // source: constant mean vertical displacement rate over the exposure age in the original plate recipe, up to its recorded relief.
  const growth = (form: PlateForm) => clamp(1 + (w.elapsedGyr ?? 0) / form.ageGyr, 0, 1);
  let bulge = 0;
  for (let k = 0; k < w.inside.swells.length; k++) {
    const v = w.inside.swells[k]!;
    const sw = acos(clamp(dot(d, v.at), -1, 1)) / v.wide, b = exp(-(sw * sw));
    const upliftM = v.high * b * small * growth(FORMS.swell);
    h += upliftM;
    bulge = Math.max(bulge, b * growth(FORMS.swell));
    if (observe && sw <= 1) observe(FORMS.swell, k, upliftM, 2 * v.wide * w.radiusM);
  }
  age = mix(age, exposure(Math.max(0, FORMS.swell.ageGyr + (w.elapsedGyr ?? 0))), smooth(0.25, 0.7, bulge)); relief *= 1 - 0.8 * smooth(0.2, 0.7, bulge);
  for (let k = 0; k < w.inside.shields.length; k++) {
    const v = w.inside.shields[k]!;
    if (!growth(FORMS.shield)) continue;
    const t = acos(clamp(dot(d, v.at), -1, 1)) / v.radius * (1 + 0.05 * n(20, 33));
    if (t > 1.25) continue;
    const oneMinusT = 1 - t, up = 0.5 * (oneMinusT + Math.sqrt(oneMinusT * oneMinusT + 0.006)) * smooth(1.25, 1.05, t), cone = v.height * positivePower(up, 0.85), pit = v.height * (0.13 * smooth(0.17, 0.13, t) + 0.04 * smooth(0.09, 0.07, t));
    const shieldM = (Math.min(cone, v.height * SHIELD_CAP) - pit) * small * growth(FORMS.shield);
    h += shieldM;
    if (observe) observe(FORMS.shield, k, shieldM, 2 * v.radius * w.radiusM);
    age = mix(age, exposure(Math.max(0, FORMS.shield.ageGyr + (w.elapsedGyr ?? 0))), smooth(1.2 + 0.15 * n(14, 34), 0.8, t)); relief *= smooth(0.9, 1.2, t);
  }
  let cut = 0; const r = w.inside.rift;
  if (r) {
    const along = atan2(dot(d, r.ahead), dot(d, r.from)), off = asin(clamp(dot(d, r.pole), -1, 1)) + 0.016 * n(9, 55) + 0.008 * n(23, 56);
    const half = r.wide * smooth(r.begins, r.begins + 0.25, along) * smooth(r.ends, r.closes, along) * (1 + 0.45 * noise(along * 9, 0.5, 0.5, s + 57));
    cut = half > 0.001 ? growth(FORMS.rift) * smooth(half + 0.0035, half - 0.0055, Math.abs(off) + 0.0032 * n(90, 65) + 0.0016 * Math.abs(n(260, 66))) : 0;
    const cutM = r.deep * cut * smooth(r.begins, r.begins + 0.3, along) * small;
    h -= cutM;
    if (observe) observe(FORMS.rift, 0, -cutM, 2 * half * w.radiusM);
    age = mix(age, exposure(Math.max(0, FORMS.rift.ageGyr + (w.elapsedGyr ?? 0))), cut);
    relief = Math.max(relief, 0.55 * smooth(0, 0.2, cut) * smooth(1, 0.7, cut));
  }
  o[i] = h; o[i + RELIEF_FIELDS.relief] = relief; o[i + RELIEF_FIELDS.age] = age; o[i + RELIEF_FIELDS.rift] = cut; o[i + RELIEF_FIELDS.low] = low;
  o[i + RELIEF_FIELDS.sand] = 0.9 * smooth(0.75, 1.9, 0.6 * n(9, 59) + 0.6 * n(34, 60) + 0.4 * n(110, 61) + 0.28 * n(330, 62) + 1.2 * cut);
}

const COARSE = 8;

function stencil(x: number, y: number) {
  const u = x / COARSE, v = y / COARSE, left = Math.floor(u), top = Math.floor(v);
  return { left: left - 1, top: top - 1, across: cubic(u - left), down: cubic(v - top) };
}

export function plateRelief(w: PlateRelief, out: Pick<Sheet, 'x0' | 'y0' | 'nx' | 'ny' | 'm'>, texel: number,
  at: (x: number, y: number) => Vector3, trace?: PlateTrace): void {
  const { x0, y0, nx, ny } = out, R = w.radiusM;
  const measured = trace && measures(w.seed, w.elapsedGyr ?? 0);
  if (texel * CELLS > R / 160) {
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const index = y * nx + x;
      macro(w, at(x0 + x, y0 + y), out.m, index * FIELDS, index === trace?.index ? measured?.at(1) : undefined);
    }
  } else {
    const gx = Math.floor(x0 / COARSE) - 1, gy = Math.floor(y0 / COARSE) - 1, kx = Math.floor((x0 + nx - 1) / COARSE) + 3 - gx, ky = Math.floor((y0 + ny - 1) / COARSE) + 3 - gy, g = new Float64Array(kx * ky * FIELDS);
    const target = trace && stencil(x0 + trace.index % nx, y0 + Math.floor(trace.index / nx));
    for (let y = 0; y < ky; y++) for (let x = 0; x < kx; x++) {
      const weight = target && (target.across[gx + x - target.left] ?? 0) * (target.down[gy + y - target.top] ?? 0);
      macro(w, at((gx + x) * COARSE, (gy + y) * COARSE), g, (y * kx + x) * FIELDS, weight ? measured?.at(weight) : undefined);
    }
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const X = (x0 + x) / COARSE, Y = (y0 + y) / COARSE, a = Math.floor(X), b = Math.floor(Y), wx = cubic(X - a), wy = cubic(Y - b), o = (y * nx + x) * FIELDS;
      for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) {
        const z = wx[p]! * wy[q]!, i = ((b - gy + q - 1) * kx + a - gx + p - 1) * FIELDS;
        for (let k = 0; k < FIELDS; k++) out.m[o + k]! += z * g[i + k]!;
      }
      for (const k of [RELIEF_FIELDS.relief, RELIEF_FIELDS.age, RELIEF_FIELDS.sand, RELIEF_FIELDS.rift]) out.m[o + k] = Math.max(out.m[o + k]!, 0);
    }
  }
  if (measured && trace) trace.forms.push(...measured.forms());
}
