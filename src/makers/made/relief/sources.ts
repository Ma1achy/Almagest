// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/planet-land/sources.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// What each kind of planet tells the land worker.
import { type V3, mix, noise, sat, smooth } from '../planet-surfaces/core.ts';
import { type World, earthHeight, mapAt, prepare, tect } from '../planet-surfaces/worlds.ts';
import { zonalT } from '../planet-surfaces/climate.ts';
import type { Source } from './surface.ts';
import { volcanoes } from './forms.ts';

/** Steepness the rivers of a full mountain belt reach, m^0.9, at Earth's gravity. OURS: gives 4 to 6 km over a 250 km wide belt. */
const BELT = 165;
export function earthSource(w: World): Source {
  prepare(w); const s = w.seed;
  return { w, R: w.R, seed: s, sea: true, gscale: 9.81 / w.g, lapse: 0.0065 * w.g / 9.81, cooling: 7, cones: volcanoes(w), at(d, o) {
    const e = earthHeight(w, d, true), old = noise(d[0] * 7, d[1] * 7, d[2] * 7, s + 95);
    o.along = tect.along + 8000 * noise(d[0] * w.R / 8e4, d[1] * w.R / 8e4, d[2] * w.R / 8e4, s + 96) + 3000 * noise(d[0] * w.R / 2.4e4, d[1] * w.R / 2.4e4, d[2] * w.R / 2.4e4, s + 97); o.base = e.h; const belt = e.belt * smooth(0, 0.12, e.inland + 0.02);
    o.ksn = (9 + 14 * sat(old + 0.4) + BELT * Math.max(0, belt - 0.03) ** 1.25) * 9.81 / w.g; o.strain = smooth(0.12, 0.5, belt) * tect.sure;
    const rain = mapAt(w.rain!, d) * Math.exp(0.22 * noise(d[0] * 9, d[1] * 9, d[2] * 9, s + 91)); o.run = 0.02 + rain * rain / (rain + 0.5); o.arid = smooth(0.6, 0.18, rain); o.T = zonalT(w.zonal!, d[2]) + 1.5 * noise(d[0] * 4, d[1] * 4, d[2] * 4, s + 90);
    o.crystal = sat(smooth(0.55, 0.95, belt) + smooth(0.6, 1.0, old + 0.2 * mix(-1, 1, o.arid)) * 0.8);
  } };
}
void (0 as unknown as V3);
