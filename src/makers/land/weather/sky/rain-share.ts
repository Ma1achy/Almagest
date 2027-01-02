import { BoundedMap } from '../../../../core/memory/cache';
import { succeeded, type Result } from '../../../../core/result';
import type { WeatherError } from '../faults';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { steps } from '../../../../universe/time/clock';
import type { weatherAt } from './column';
import type { ClimateMean, WeatherWorld } from '../records';
import { annualMeanMmH } from './precip';
import { activeStormsAt, type StormRecord } from './storms';

const BANDS = 18, MOMENTS = 24, PLACES = 6;
// source: golden ratio less one, the most even spread of hours over the days (Weyl)
const SPREAD = 0.6180339887498949;

type WeatherAt = typeof weatherAt;
interface BandRain { readonly due: number; readonly fell: number }
export interface RainTable { readonly of: string; readonly bands: readonly BandRain[] }
interface Shares { readonly climate: ClimateMean; bands: (BandRain | undefined)[]; isWhole?: true; readonly storms: (readonly StormRecord[] | undefined)[] }
const kept = new WeakMap<WeatherWorld['sky'], Shares>();
// source: world-fields/weather/rain-job.ts tells the table of a world; near.ts keeps four worlds a hand
const tables = new BoundedMap<string, RainTable>(4), names = new WeakMap<WeatherWorld['sky'], string>();
export const takeRain = (table: RainTable): void => { tables.set(table.of, table); };
// source: OURS, says of which world this sky is, so that a table made elsewhere is known for its own
export const nameRain = (sky: WeatherWorld['sky'], of: string): void => { names.set(sky, of); };

function sharesOf({ sky }: WeatherWorld, climate: ClimateMean): Shares {
  let shares = kept.get(sky);
  if (shares?.climate !== climate) kept.set(sky, shares = { climate, bands: [], storms: [] });
  if (!shares.isWhole) {
    const of = names.get(sky), table = of === undefined ? undefined : tables.get(of);
    if (table) { shares.bands = [...table.bands]; shares.isWhole = true; }
  }
  return shares;
}

const momentOf = (world: WeatherWorld, k: number) =>
  steps(world.sky.yearS * (k + 0.5) / MOMENTS + Math.abs(world.sky.spinS) * (k * SPREAD % 1));

// source: what falls unscaled along a circle of latitude in a year over the rain of the climate there
function bandRain(world: WeatherWorld, shares: Shares, band: number, weather: WeatherAt): Result<BandRain, WeatherError> {
  const known = shares.bands[band];
  if (known !== undefined) return succeeded(known);
  const sinLat = (band + 0.5) / BANDS * 2 - 1, cosLat = Math.sqrt(1 - sinLat * sinLat);
  let due = 0, fell = 0;
  for (let k = 0; k < MOMENTS; k++) {
    const moment = momentOf(world, k);
    let storms = shares.storms[k];
    if (!storms) {
      const active = activeStormsAt(world, shares.climate, moment);
      if (!active.ok) return active;
      shares.storms[k] = storms = active.value;
    }
    for (let q = 0; q < PLACES; q++) {
      const lon = 2 * Math.PI * (q + k * SPREAD) / PLACES, dir: Vector3 = [cosLat * Math.cos(lon), cosLat * Math.sin(lon), sinLat];
      const climateSample = shares.climate.sampleAt(dir, moment);
      const now = weather(world, shares.climate, dir, 10, moment, { includeGusts: false, storms, climateSample, rainShare: 1 });
      if (!now.ok) return now;
      due += annualMeanMmH(climateSample.precipitationMYr);
      fell += now.value.sky.precipitation.groundRateMmH;
    }
  }
  const rain = { due, fell };
  shares.bands[band] = rain;
  return succeeded(rain);
}

export function* rainSteps(world: WeatherWorld, climate: ClimateMean, weather: WeatherAt): Generator<void, Result<readonly BandRain[], WeatherError>> {
  const shares = sharesOf(world, climate), bands: BandRain[] = [];
  for (let band = 0; band < BANDS; band++) {
    const rain = bandRain(world, shares, band, weather);
    if (!rain.ok) return rain;
    bands.push(rain.value);
    yield;
  }
  return succeeded(bands);
}

// source: OURS, rain comes in few hours, so a band is judged together with half of each neighbour: the share is the inverse of a mean, and a mean of few samples makes it too great
function bandExcess(world: WeatherWorld, shares: Shares, band: number, weather: WeatherAt): Result<number, WeatherError> {
  let due = 0, fell = 0;
  for (let near = -1; near <= 1; near++) {
    const rain = bandRain(world, shares, Math.min(BANDS - 1, Math.max(0, band + near)), weather), weight = near ? 1 : 2;
    if (!rain.ok) return rain;
    due += weight * rain.value.due;
    fell += weight * rain.value.fell;
  }
  return succeeded(due > 0 ? fell / due : 1);
}

export function rainShareAt(world: WeatherWorld, climate: ClimateMean, sinLat: number, weather: WeatherAt): Result<number, WeatherError> {
  const shares = sharesOf(world, climate);
  const at = Math.min(BANDS - 1, Math.max(0, (sinLat + 1) * BANDS / 2 - 0.5));
  const low = Math.min(BANDS - 2, Math.floor(at));
  const left = bandExcess(world, shares, low, weather);
  if (!left.ok) return left;
  const right = bandExcess(world, shares, low + 1, weather);
  if (!right.ok) return right;
  const here = left.value + (right.value - left.value) * (at - low);
  return succeeded(here > 0 ? 1 / here : 1);
}
