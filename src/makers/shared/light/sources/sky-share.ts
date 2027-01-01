import { BoundedMap } from '../../../../core/memory/cache';
import { Air, SkyLight } from '../../../../core/physics/light/ball-air';
import type { SpectralBand } from '../../../../core/physics/light/spectrum/bands';
import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { AirWindowsRecord } from '../records';
import { airScaleM, airTakes } from '../adapters/air';
import { lightAnswer } from './answer';

// source: OURS, air is followed up to ten scale heights, where one part in 20000 of it is left
const TOP_SCALES = 10;
// source: planet-surfaces air.ts, ESTIMATE of the share that the ground of a dry world sends back into its sky
const GROUND_SENDS = 0.2;

// source: ball-air.ts dsMu, its table ends with the Sun 10.6 degrees down; from there the light goes on falling as it fell last
const LAST_DUSK = -0.18, DUSK_STEP = 0.04;

// source: OURS, the airs of a system of suns and worlds, for the eye's and the picture's bands
const airs = new BoundedMap<string, SkyLight>(16);

type Lost = Pick<Air, 'br' | 'bm' | 'am' | 'bo'>;
export interface AirLightAsk { readonly key: string; readonly radiusM: number; readonly scaleM: number; readonly g: number; readonly lost: Lost }

export const heldAirLight = (key: string) => airs.has(key);
export const letAirLightGo = () => { airs.clear(); };
export const takeAirLight = (key: string, made: Float64Array, bands: number) => { airs.set(key, new SkyLight(bands, made)); };

export function makeAirLight({ radiusM, scaleM, g, lost }: AirLightAsk): Float64Array {
  const kind = { top: TOP_SCALES * scaleM, ray: 0, hr: scaleM, mie: 0, hm: scaleM, mieSlope: 0, ssa: () => 1, g, ozone: 0, ground: GROUND_SENDS };
  return new Air(kind, radiusM, [...lost.bm].map(() => 1), lost).E;
}

export function airLightAsk(radiusM: number, column: AirWindowsRecord, bands: readonly SpectralBand[]): Answer<AirLightAsk> {
  const scaleM = airScaleM(column), n = bands.length;
  const lost = { br: new Float64Array(n), bm: new Float64Array(n), am: new Float64Array(n), bo: new Float64Array(n) };
  let g = 0;
  for (const [i, band] of bands.entries()) {
    const taken = lightAnswer(airTakes({ ...column, zenithCosine: 1 }, band));
    if (!taken.ok) return taken;
    const { letThrough, spread, reflected, asymmetryG } = taken.value, depth = -Math.log(Math.max(letThrough, 1e-30));
    lost.bm[i] = depth / scaleM;
    lost.am[i] = letThrough < 1 ? Math.min(1, (spread + reflected) / (1 - letThrough)) : 0;
    g = Math.max(g, asymmetryG ?? 0);
  }
  return succeeded({ key: JSON.stringify([radiusM, scaleM, g, [...lost.bm], [...lost.am]]), radiusM, scaleM, g, lost });
}

export function skyShares(radiusM: number, column: AirWindowsRecord, bands: readonly SpectralBand[]): Answer<(zenithCosine: number) => Float64Array> {
  const asked = airLightAsk(radiusM, column, bands), n = bands.length;
  if (!asked.ok) return asked;
  const ask = asked.value, air = airs.getOrMake(ask.key, () => new SkyLight(n, makeAirLight(ask)));
  const at = (zenithCosine: number) => { const share = new Float64Array(n); air.skyE(zenithCosine, share); return share; };
  const last = at(LAST_DUSK), before = at(LAST_DUSK + DUSK_STEP);
  return succeeded(zenithCosine => zenithCosine >= LAST_DUSK ? at(zenithCosine)
    : last.map((share, i) => share > 0 ? share * (share / before[i]!) ** ((LAST_DUSK - zenithCosine) / DUSK_STEP) : 0));
}
