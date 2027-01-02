import { acos } from '../../../../../core/math/det';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import type { Shield } from '../../../planet-sites/land/inside';
import { byName } from '../../../../../core/random/chain';
import type { HeightForm } from '../gives';
import { SHIELD_GYR } from '../plate-relief';
import { add, clamp, dot, noise, scale, shown, smooth, unit } from '../../noise';

// source: ESTIMATE, so many tongues round a shield and along its slope, each half as wide as the one before, and how far they wind; on a shield of 230 km the widest are some 5 km wide and 40 km long
const ROUND = 24, DOWN = 5, TURNS = 4, THINNER = 0.75, WINDS = 0.14;
// source: ESTIMATE, lava that stiffens as it runs downhill leaves tongues some tens of metres high
export const TONGUE_M = 35;

// source: ESTIMATE, air that falls down a mountain is fastest on its lower flank, and some way beyond its foot
export interface OnShield { tongues: number; foot: number }
const NOWHERE: OnShield = { tongues: 0, foot: 0 };
export function shieldFlows(shields: readonly Shield[], radiusM: number, d: Vector3, texel: number, seed: number): OnShield {
  let tongues = 0, foot = 0;
  for (const [k, { at, radius }] of shields.entries()) {
    const t = acos(clamp(dot(d, at), -1, 1)) / radius;
    if (t > 1.7) continue;
    foot = Math.max(foot, smooth(0.35, 0.95, t) * smooth(1.7, 1.05, t));
    if (t > 1.15 || t < 0.05) continue;
    const q = scale(d, 5 / radius), bend: Vector3 = [noise(q[0], q[1], q[2], seed + 7), noise(q[1], q[2], q[0], seed + 8), noise(q[2], q[0], q[1], seed + 9)];
    const out = add(unit(add(d, scale(at, -dot(d, at)))), scale(bend, WINDS)), on = smooth(0.17, 0.26, t) * smooth(1.15, 0.9, t);
    for (let o = 0, round = ROUND, down = DOWN, much = on; o < TURNS; o++, round *= 2, down *= 1.7, much *= THINNER) {
      const wide = shown(Math.min(t / round, 1 / down) * radius * radiusM, texel);
      if (wide <= 0) break;
      tongues += wide * much * noise(out[0] * round + at[0] * down * t, out[1] * round + at[1] * down * t, out[2] * round + at[2] * down * t, seed + 31 * k + o);
    }
  }
  return foot || tongues ? { tongues, foot } : NOWHERE;
}

export const tongueForm = (heightChangeM: number, { seed, radiusM, inside: { shields }, elapsedGyr = 0 }: { readonly seed: number; readonly radiusM: number; readonly inside: { readonly shields: readonly Shield[] }; readonly elapsedGyr?: number }): HeightForm => ({
  id: 'lava tongue', why: 'Lava that ran down a shield volcano stiffened in tongues', seed: byName(seed, 'land', 'lava tongue'),
  parts: [{ name: 'lava flow', heightChangeM, widthM: 2 * Math.max(...shields.map(({ radius }) => radius)) * radiusM / ROUND, ageGyr: SHIELD_GYR + elapsedGyr }],
});
