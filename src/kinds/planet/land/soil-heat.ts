import { type Substance, sentBack, SUBSTANCES } from './spectra';
import type { Day } from '../../../engine/body/body-frame';
import type { Sphere } from '../../../engine/body/scene';
import { type Land, listOf } from './relief';
import { type Soil, sendsOf, ROCK, LOOSE, groundHeatSteps } from './heat';
import { livingHeat } from '../living/heat';

export const warmAs = (name: Substance, list: readonly Substance[]): Substance => name === 'shade' ? list[0]! : name;
const SENDS = new Map<string, Float64Array>();
export function* heatOf(day: Day, suns: readonly Sphere[], { planet, made }: Pick<Land, 'planet' | 'made'>): Generator<void, Float32Array> {
  const soils: Soil[] = [];
  const list = listOf({ planet, made });
  for (const name of list.map(n => warmAs(n, list))) {
    const emits = (T: number) => 1 - sentBack(name, T);
    let sends = SENDS.get(name);
    if (!sends) { SENDS.set(name, sends = sendsOf(emits)); yield; }
    soils.push({ inertia: SUBSTANCES[name].rock ? ROCK : LOOSE, takes: suns.map(x => 1 - sentBack(name, x.temperatureK)), emits, sends });
  }
  if (planet) return livingHeat(planet, day.spin, soils);
  return yield* groundHeatSteps(day.suns, day.spin, soils);
}
