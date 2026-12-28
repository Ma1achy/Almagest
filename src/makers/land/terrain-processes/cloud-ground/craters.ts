import { type Vector3, mix, noise, sat, shown, smooth } from '../planet-surfaces/core.ts';
import {
  REACH,
  ageOf,
  basins,
  exposure,
  gather,
  type Crater,
} from '../craters-law.ts';
import { craterAngle, lostCraterSlope } from '../craters-stamp.ts';

export {
  REACH,
  ageOf,
  basins,
  exposure,
  gather,
  lostCraterSlope,
  type Crater,
};

export interface Ground { h: number; n1: number; fresh: number; cover: number[] }

export function stamp(k: Crater, d: number, along: Vector3, texel: number, g: Ground, base: number): void {
  let r = d / k.R;
  if (r >= REACH) return;
  let w = shown(k.R * 2, texel) * (1 - smooth(0.92, 1.08, k.n1 / base));
  for (let i = 0; i < g.cover.length && w > 0; i += 2) if (g.cover[i + 1]! < k.n1) w *= 1 - g.cover[i]!;
  if (w <= 0) return;
  let a = 0;
  if (r < 1.5) {
    a = craterAngle(k, along);
    r /= 1 + (
      0.045 * Math.sin(3 * a + k.ph)
      + 0.03 * Math.sin(5 * a + 2.3 * k.ph)
      + 0.02 * Math.sin(9 * a + 1.7 * k.ph)
      + 0.012 * Math.sin(17 * a + 3.1 * k.ph)
    ) * (1 - smooth(1.1, 1.5, r));
  }
  const f = k.left, D = k.depth, H = k.rim;
  let z: number;
  if (r < 1) {
    const floor = 0.62 * k.complex, t = r <= floor ? 0 : (r - floor) / (1 - floor);
    z = H - D + D * (k.complex > 0 ? t * t * (3 - 2 * t) * 0.35 + t * t * 0.65 : t * t);
    if (k.complex > 0) {
      const pk = r < 0.4 ? Math.exp(-((r / 0.12) ** 2)) * (1 + 0.5 * Math.sin(3 * a + k.ph)) * 0.32 * k.complex : 0;
      const step = Math.sin(t * 19 + 2 * Math.sin(2 * a + k.ph) + 1.2 * Math.sin(7 * a + k.ph))
        * 0.022 * k.complex * smooth(0, 0.15, t) * (1 - smooth(0.8, 1, t));
      z += D * (pk + step);
    }
  } else z = H * (r ** -3 - REACH ** -3) / (1 - REACH ** -3);
  const s = (r / 0.8) ** 2;
  const old = -(1 - s) * Math.exp(-s) * D * (1 - 0.35 * k.complex);
  const worn = sat((1 - f) * 1.25);
  g.h += w * f * (z * (1 - worn) + old * worn);
  if (r < 1.6) {
    const c = (1 - smooth(1.0, 1.6, r)) * w;
    g.cover.push(c, k.n1);
    g.n1 = g.n1 + (Math.min(g.n1, k.n1) - g.n1) * c;
  }
  if (k.fresh > 0.02) {
    if (r >= 1.5) a = craterAngle(k, along);
    const ray = r < 1.1 ? 1 : 0.5 + 0.5 * noise(Math.cos(a) * 6, Math.sin(a) * 6, k.ph + r * 0.25, k.id | 0);
    g.fresh += w * k.fresh
      * (r < 1 ? 1 : (r < 1.1 ? 1 : mix(0.25, 1, smooth(0.35, 0.8, ray))) * r ** -2.2 * (1 - smooth(2.2, REACH, r)));
  }
}
