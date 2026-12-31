import { BoundedMap } from '../../../../core/memory/cache';
import { skyFlux } from '../../../../core/physics/light/ball-air';
import { skyTable, type SkyAsk, type SkySoon, type SkyTable } from '../../../../core/physics/light/sky-table';
import type { SpectralBand } from '../../../../core/physics/light/spectrum/bands';
import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { AirWindowsRecord } from '../records';
import { airScaleM, airTakes } from '../adapters/air';
import { lightAnswer } from './answer';

// source: ball-air.ts dsMu, its table ends with the Sun 10.6 degrees down; from there the light goes on falling as it fell last
const LAST_DUSK = -0.18, DUSK_STEP = 0.04;

// source: OURS, the airs in sight at once and those just left
const held = new BoundedMap<string, SkyTable>(32);
function tableOf(ask: SkyAsk, soon?: SkySoon): SkyTable | 'coming' {
  const key = JSON.stringify(ask), known = held.get(key);
  if (known) return known;
  const made = soon ? soon(ask) : skyTable(ask);
  if (made !== 'coming') held.set(key, made);
  return made;
}

type SkyShare = (zenithCosine: number) => Float64Array;
export function skyShares(radiusM: number, column: AirWindowsRecord, bands: readonly SpectralBand[]): Answer<SkyShare>;
export function skyShares(radiusM: number, column: AirWindowsRecord, bands: readonly SpectralBand[], soon?: SkySoon): Answer<SkyShare> | 'coming';
export function skyShares(radiusM: number, column: AirWindowsRecord, bands: readonly SpectralBand[], soon?: SkySoon): Answer<SkyShare> | 'coming' {
  const scaleM = airScaleM(column), n = bands.length;
  const lossPerM: number[] = [], spreads: number[] = [];
  let g = 0;
  for (const band of bands) {
    const taken = lightAnswer(airTakes({ ...column, zenithCosine: 1 }, band));
    if (!taken.ok) return taken;
    const { letThrough, spread, reflected, asymmetryG } = taken.value, depth = -Math.log(Math.max(letThrough, 1e-30));
    lossPerM.push(depth / scaleM);
    spreads.push(letThrough < 1 ? Math.min(1, (spread + reflected) / (1 - letThrough)) : 0);
    g = Math.max(g, asymmetryG ?? 0);
  }
  const table = tableOf({ radiusM, scaleM, g, lossPerM, spreads }, soon);
  if (table === 'coming') return table;
  const at = (zenithCosine: number) => { const share = new Float64Array(n); skyFlux(table, zenithCosine, share); return share; };
  const last = at(LAST_DUSK), before = at(LAST_DUSK + DUSK_STEP);
  return succeeded(zenithCosine => zenithCosine >= LAST_DUSK ? at(zenithCosine)
    : last.map((share, i) => share > 0 ? share * (share / before[i]!) ** ((LAST_DUSK - zenithCosine) / DUSK_STEP) : 0));
}
