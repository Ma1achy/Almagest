/**
 * The oval of any world from its own numbers (cloud/planet-aurora: field.py, wind.py): a field by the scaling of dynamos, its tilt, middle and higher poles by the seed; the star's wind at its distance; how far
 * the field holds that wind off; where the last closed lines come down; and how much falls there. Scaling laws throughout, as the old program had them.
 */
import { bellDraw, childOf, draw } from '../../core/chain';
import type { V3 } from '../../core/sunlight';
import type { Globe } from './index';

const MU0 = 4e-7 * Math.PI, PROTON = 1.6726e-27, SUN_W = 3.828e26, SUN_KG = 1.989e30, SUN_M = 6.957e8, EARTH_KG = 5.972e24;
/** What is asked of a world: SI units, age in Gyr; `rock` 0: a ball of gas, or of ice and gas (`thin`: its field is made in a thin shell). */
export interface Magnet { seed: number; massKg: number; radiusM: number; daySeconds: number; ageGyr: number; make: 'rock' | 'gas' | 'thin'; star: { watts: number; au: number; ageGyr: number }; air: 'air' | 'hydrogen' | 'carbon dioxide' }
// source: field.py, residual rocky core heat used by the dynamo
export const coreHeatWm2 = (w: Magnet) => 0.03 * (w.massKg / EARTH_KG) ** 0.5 * (4.5 / Math.max(w.ageGyr, 0.3)) ** 1.2 - 0.012;

/** Coefficients of the field at the surface, nT, by degree and order: g and h of 1,0 1,1 2,0 … 3,3; null: none. */
export function fieldOf(w: Magnet): { g: number[]; h: number[]; surfaceT: number } | null {
  const s = childOf(w.seed, 'land', 2), core = w.make === 'rock' ? 0.55 : w.make === 'gas' ? 0.85 : 0.7; let B = 0, dipolar = w.make !== 'thin';
  if (w.make === 'rock') {
    // Heat left for the core's stirring: small worlds have lost it (Mars), young and heavy ones have more.
    const flux = coreHeatWm2(w); if (flux <= 0) return null;
    B = Math.sqrt(2 * MU0 * 0.63 * Math.cbrt(1.1e4) * flux ** (2 / 3)) / 3.5; const u = 5e-4 * (flux / 0.03) ** 0.4 * (w.daySeconds / 86400) ** 0.2; dipolar = u * w.daySeconds / (2 * Math.PI * core * w.radiusM) / 2e-6 < 20;
  } else { const L = 3.35e17 * (w.massKg / 1.898e27) ** 1.6 * (4.5 / Math.max(w.ageGyr, 0.1)) ** 1.2; B = 0.48 * (w.massKg / SUN_KG * (L / SUN_W) ** 2 / (w.radiusM / SUN_M) ** 7) ** (1 / 6) * (w.make === 'gas' ? 1 : 0.3); }
  const share = dipolar ? 0.55 : 0.25, tilt = dipolar ? Math.abs(bellDraw(s, 'field.tilt')) * 9 * Math.PI / 180 : Math.acos(1 - 2 * draw(s, 'field.tilt')), lon = 2 * Math.PI * draw(s, 'field.lon'), sign = draw(s, 'field.sign') < 0.5 ? -1 : 1, g: number[] = [], h: number[] = []; let size = 0;
  for (let n = 1; n <= 3; n++) {
    const rms = B * (n === 1 ? share : Math.sqrt(1 - share * share) * 0.75 ** (n - 2) / 1.6) * core ** (n + 2), v = n === 1 ? [Math.cos(tilt) * sign, Math.sin(tilt) * Math.cos(lon) * sign, Math.sin(tilt) * Math.sin(lon) * sign] : Array.from({ length: 2 * n + 1 }, (_, i) => bellDraw(s, `field.${n}`, i)), l = Math.hypot(...v), k = rms / Math.sqrt(n + 1) * 1e9 / l;
    for (let m = 0; m <= n; m++) { g.push(k * (m ? v[2 * m - 1]! : v[0]!)); h.push(m ? k * v[2 * m]! : 0); } if (n === 1) size = k * 1e-9;
  }
  return { g, h, surfaceT: size };
}
export function windAt(w: Magnet) {
  // source: planet-aurora wind.py, radial wind and spiral field at the planet
  const seed = childOf(w.seed, 'land', 3), young = Math.min((4.6 / Math.max(w.star.ageGyr, 0.1)) ** 1.5, 60);
  const d = w.star.au;
  const speedKmS = 430 * Math.sqrt(Math.max(Math.log(Math.max(215 * d, 3) / 2), 0.3) / Math.log(107))
    * (1 + 0.2 * (2 * draw(seed, 'wind.speed') - 1));
  const densityCm3 = 6.5 * young * w.star.watts / SUN_W / d ** 2 * 430 / speedKmS;
  const radialNt = 3.5 * young ** 0.4 / d ** 2;
  const fieldNt = Math.hypot(radialNt, radialNt * d * 430 / speedKmS);
  const pressurePa = PROTON * densityCm3 * 1e6 * (speedKmS * 1e3) ** 2;
  return { seed, speedKmS, densityCm3, fieldNt, pressurePa };
}

/** The oval, and the numbers of the light in it; null where the world has no field or its wind comes down to the ground. `at`: seconds, for the wind's gusts; `star`: the way to it on the ground's axes. */
export interface Own { g: number[]; h: number[]; seed: number; colat: number; width: number; flux: number; energy: number; noon: number; broad: number; stormS: number }
export function ovalOf(w: Magnet, star: V3): (Globe & { own: Own }) | null {
  const f = fieldOf(w); if (!f) return null;
  const { seed: s, speedKmS: v, densityCm3: n, fieldNt: field, pressurePa: wind } = windAt(w);
  const reach = (1.44 * 2 * f.surfaceT) ** (1 / 3) / (2 * MU0 * wind) ** (1 / 6); if (reach <= 1.05) return null;
  const drive = (v / 400) ** (4 / 3) * (field / 5) ** (2 / 3), storm = 9 * (1 - Math.exp(-0.28 * drive ** 0.85)), open = Math.asin(Math.min(1, Math.sqrt(1.02 / reach) * (0.92 + 0.035 * storm))) * 180 / Math.PI, outer = Math.min(90, open + 6 + 0.55 * storm);
  const power = 0.0033 * Math.PI * (1.5 * reach * w.radiusM) ** 2 * 0.5 * PROTON * n * 1e6 * (v * 1e3) ** 3 * drive ** 0.9, colat = Math.min(80, 0.55 * open + 0.45 * outer), width = (outer - open) * (w.make === 'rock' ? 0.8 : 0.4), area = 2 * 2 * Math.PI * Math.sin(colat * Math.PI / 180) * w.radiusM ** 2 * width * Math.PI / 180;
  const flux = Math.min(900, 20 * 1e3 * power / area), g = 6.674e-11 * w.massKg / w.radiusM ** 2, low = 24.8 / g, tops = w.air === 'hydrogen' ? { z: [Math.max(20, 70 * low), 1330 * low] as const, peak: 250 * low, fades: [60 * low, 180 * low] as const } : w.air === 'air' ? { z: [80, 480] as const } : { z: [90, 300] as const };
  return { which: 5, radiusKm: w.radiusM / 1e3, star, cam: [0, 0, 0], look: [0, 0, 0], fov: 0, sends: w.air, ...tops, back: 0.3, thick: 0.14, own: { ...f, seed: w.seed % 1000, colat, width, flux, energy: Math.min(30, Math.max(3, 5 * (f.surfaceT / 3e-5) ** 0.3)), noon: w.make === 'rock' ? 0.12 : 0.5, broad: w.make === 'rock' ? 1 : 1.7, stormS: 300 + 1500 * draw(s, 'aurora.storm') } };
}
