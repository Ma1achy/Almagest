import { Air } from '../../../../core/physics/light/ball-air';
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

/** What level ground gets from the whole sky, as a share of the light that comes in above the air, for a Sun at a cosine from the zenith. Below the horizon it is the light of dusk. */
export function skyShares(radiusM: number, column: AirWindowsRecord, bands: readonly SpectralBand[]): Answer<(zenithCosine: number) => Float64Array> {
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
  const kind = { top: TOP_SCALES * scaleM, ray: 0, hr: scaleM, mie: 0, hm: scaleM, mieSlope: 0, ssa: () => 1, g, ozone: 0, ground: GROUND_SENDS };
  const air = new Air(kind, radiusM, bands.map(() => 1), lost);
  const at = (zenithCosine: number) => { const share = new Float64Array(n); air.skyE(zenithCosine, share); return share; };
  const last = at(LAST_DUSK), before = at(LAST_DUSK + DUSK_STEP);
  return succeeded(zenithCosine => zenithCosine >= LAST_DUSK ? at(zenithCosine)
    : last.map((share, i) => share > 0 ? share * (share / before[i]!) ** ((LAST_DUSK - zenithCosine) / DUSK_STEP) : 0));
}
