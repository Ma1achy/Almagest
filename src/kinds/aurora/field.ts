/**
 * The oval of any world from its own numbers (cloud/planet-aurora: field.py, wind.py): a field by the scaling of dynamos, its tilt, middle and higher poles by the seed; the star's wind at its distance; how far
 * the field holds that wind off; where the last closed lines come down; and how much falls there. Scaling laws throughout, as the old program had them.
 */
import { bellDraw, childOf, draw } from '../../core/chain';
import { coreFieldT, giantFieldT, ovalBand, ovalPowerW, poleCoefficients, reachRadii, stormDrive, windDensityCm3, windRadialNt, windSpeedKmS, windYouth } from '../../makers/field/scaling';
import type { V3 } from '../../core/light/sunlight';
import type { Globe } from './index';

const PROTON = 1.6726e-27, EARTH_KG = 5.972e24;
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
    B = coreFieldT(1.1e4, flux); const u = 5e-4 * (flux / 0.03) ** 0.4 * (w.daySeconds / 86400) ** 0.2; dipolar = u * w.daySeconds / (2 * Math.PI * core * w.radiusM) / 2e-6 < 20;
  } else { const L = 3.35e17 * (w.massKg / 1.898e27) ** 1.6 * (4.5 / Math.max(w.ageGyr, 0.1)) ** 1.2; B = giantFieldT(w.massKg, L, w.radiusM, w.make !== 'gas'); }
  const share = dipolar ? 0.55 : 0.25, tilt = dipolar ? Math.abs(bellDraw(s, 'field.tilt')) * 9 * Math.PI / 180 : Math.acos(1 - 2 * draw(s, 'field.tilt')), lon = 2 * Math.PI * draw(s, 'field.lon'), sign = draw(s, 'field.sign') < 0.5 ? -1 : 1;
  const { g, h, dipoleT } = poleCoefficients({ seed: s, coreT: B, coreShare: core, dipoleShare: share, tilt, lon, sign });
  return { g, h, surfaceT: dipoleT };
}
export function windAt(w: Magnet) {
  // source: planet-aurora wind.py, radial wind and spiral field at the planet
  const seed = childOf(w.seed, 'land', 3), young = windYouth(w.star.ageGyr);
  const d = w.star.au;
  const speedKmS = windSpeedKmS(d, draw(seed, 'wind.speed'));
  const densityCm3 = windDensityCm3(young, w.star.watts, d, speedKmS);
  const radialNt = windRadialNt(young, d);
  const fieldNt = Math.hypot(radialNt, radialNt * d * 430 / speedKmS);
  const pressurePa = PROTON * densityCm3 * 1e6 * (speedKmS * 1e3) ** 2;
  return { seed, speedKmS, densityCm3, fieldNt, pressurePa };
}

/** The oval, and the numbers of the light in it; null where the world has no field or its wind comes down to the ground. `at`: seconds, for the wind's gusts; `star`: the way to it on the ground's axes. */
export interface Own { g: number[]; h: number[]; seed: number; colat: number; width: number; flux: number; energy: number; noon: number; broad: number; stormS: number }
export function ovalOf(w: Magnet, star: V3): (Globe & { own: Own }) | null {
  const f = fieldOf(w); if (!f) return null;
  const { seed: s, speedKmS: v, densityCm3: n, fieldNt: field, pressurePa: wind } = windAt(w);
  const reach = reachRadii(f.surfaceT, wind); if (reach <= 1.05) return null;
  const drive = stormDrive(v, field), { open, outer, colat } = ovalBand(reach, drive);
  const power = ovalPowerW(reach, w.radiusM, n, v, drive), width = (outer - open) * (w.make === 'rock' ? 0.8 : 0.4), area = 2 * 2 * Math.PI * Math.sin(colat * Math.PI / 180) * w.radiusM ** 2 * width * Math.PI / 180;
  const flux = Math.min(900, 20 * 1e3 * power / area), g = 6.674e-11 * w.massKg / w.radiusM ** 2, low = 24.8 / g, tops = w.air === 'hydrogen' ? { z: [Math.max(20, 70 * low), 1330 * low] as const, peak: 250 * low, fades: [60 * low, 180 * low] as const } : w.air === 'air' ? { z: [80, 480] as const } : { z: [90, 300] as const };
  return { which: 5, radiusKm: w.radiusM / 1e3, star, cam: [0, 0, 0], look: [0, 0, 0], fov: 0, sends: w.air, ...tops, back: 0.3, thick: 0.14, own: { ...f, seed: w.seed % 1000, colat, width, flux, energy: Math.min(30, Math.max(3, 5 * (f.surfaceT / 3e-5) ** 0.3)), noon: w.make === 'rock' ? 0.12 : 0.5, broad: w.make === 'rock' ? 1 : 1.7, stormS: 300 + 1500 * draw(s, 'aurora.storm') } };
}
