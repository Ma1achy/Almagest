import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { steps } from '../../../../universe/time/clock';
import type { weatherAt } from './column';
import type { ClimateMean, WeatherWorld } from '../records';
import { activeStormsAt, type StormRecord } from './storms';

const BANDS = 18, MOMENTS = 24, PLACES = 6;
// source: golden ratio less one, the most even spread of hours over the days (Weyl)
const SPREAD = 0.6180339887498949;

type WeatherAt = typeof weatherAt;
interface Shares { readonly climate: ClimateMean; readonly bands: (number | undefined)[]; readonly storms: (readonly StormRecord[] | undefined)[] }
const kept = new WeakMap<WeatherWorld['sky'], Shares>();

const momentOf = (world: WeatherWorld, k: number) =>
  steps(world.sky.yearS * (k + 0.5) / MOMENTS + Math.abs(world.sky.spinS) * (k * SPREAD % 1));

// source: what falls unscaled along a circle of latitude in a year over the rain of the climate there
function bandExcess(world: WeatherWorld, shares: Shares, band: number, weather: WeatherAt): number {
  const sinLat = (band + 0.5) / BANDS * 2 - 1, cosLat = Math.sqrt(1 - sinLat * sinLat);
  let due = 0, fell = 0;
  for (let k = 0; k < MOMENTS; k++) {
    const moment = momentOf(world, k);
    let storms = shares.storms[k];
    if (!storms) {
      const active = activeStormsAt(world, shares.climate, moment);
      if (!active.ok) return 1;
      shares.storms[k] = storms = active.value;
    }
    for (let q = 0; q < PLACES; q++) {
      const lon = 2 * Math.PI * (q + k * SPREAD) / PLACES, dir: Vector3 = [cosLat * Math.cos(lon), cosLat * Math.sin(lon), sinLat];
      const climateSample = shares.climate.sampleAt(dir, moment);
      const now = weather(world, shares.climate, dir, 10, moment, { includeGusts: false, storms, climateSample, rainShare: 1 });
      if (!now.ok) return 1;
      due += climateSample.precipitationMYr / 8.766;
      fell += now.value.sky.precipitation.groundRateMmH;
    }
  }
  return due > 0 ? fell / due : 1;
}

export function rainShareAt(world: WeatherWorld, climate: ClimateMean, sinLat: number, weather: WeatherAt): number {
  let shares = kept.get(world.sky);
  if (shares?.climate !== climate) kept.set(world.sky, shares = { climate, bands: [], storms: [] });
  const own = shares!, at = Math.min(BANDS - 1, Math.max(0, (sinLat + 1) * BANDS / 2 - 0.5)), low = Math.min(BANDS - 2, Math.floor(at));
  const excess = (band: number) => own.bands[band] ??= bandExcess(world, own, band, weather);
  const here = excess(low) + (excess(low + 1) - excess(low)) * (at - low);
  return here > 0 ? 1 / here : 1;
}
