import { alongAxes } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
import { unit, type Vector3 } from '../../../../core/math/vec';
import { failed, succeeded } from '../../../../core/result';
import { visibleBands } from '../../../../engine/render/matter/surface/answers';
import type { Clouds, SkySeen } from '../../../../engine/render/volume/clouds/gives';
import type { VolumeBoundRecord } from '../../../../engine/render/volume/march/layout';
import { packSkyVolumeBound } from '../../../../engine/render/volume/clouds/pack';
import type { Waters } from '../../../../makers/land/waters/gives';
import type { Weather } from '../../../../makers/land/weather/gives';
import type { LightOf } from '../../../../makers/shared/light/gives';
import type { Answer } from '../../../../universe/address/faces';
import { SECOND, window, type Moment } from '../../../../universe/time/clock';
import { weatherCore } from '../core';
import { weatherGlobe } from './globe';
import { SkyMaker } from './maker';
import { skyPlan } from './plan';

// source: kinds/land/weather/rust/src/weather.rs, the last of the kept states stands at hour 48
const FIRST_HOUR = 48;
// source: OURS, the clock of the patterns starts again after thirty days
const PATTERN_HOURS = 720;
const LIGHT_CELL_M = 1000;
const MOST_STEPS = 4000;
const LEAST_EXTINCTION_PER_M = 0.14;

export interface SkyCauses {
  readonly weather: Weather;
  readonly waters: Waters;
  readonly light: Pick<LightOf, 'incident'>;
  readonly moment: Moment;
  readonly dayS: number;
  readonly gravityMS2: number;
  readonly toBall?: Vector3;
}

export function skyOf({ weather, waters, light, moment, dayS, gravityMS2, toBall }: SkyCauses): NonNullable<Clouds['sky']> {
  const fromBall = toBall?.map(x => 1 / x) as Vector3 | undefined;
  const truly = (direction: Vector3): Vector3 => fromBall ? unit(alongAxes(direction, fromBall)) : direction;
  let maker: Answer<SkyMaker> | undefined;
  const open = (): Answer<SkyMaker> => {
    const globe = weatherGlobe(weather, waters, truly);
    if (!globe.ok) return globe;
    const hours = FIRST_HOUR + PATTERN_HOURS * window(moment, BigInt(PATTERN_HOURS * 3600) * SECOND).share;
    return succeeded(new SkyMaker(weatherCore.own(), { globe: globe.value, hours, spinRadS: 2 * Math.PI / dayS, gravityMS2 }));
  };
  return (seen: SkySeen): Answer<VolumeBoundRecord | undefined> => {
    maker ??= open();
    if (!maker.ok) return maker;
    const beam = light.incident({ direction: truly(seen.up), cellM: LIGHT_CELL_M, heightM: 0 }, visibleBands);
    if (!beam.ok) return beam;
    const radiusM = maker.value.radiusM, sky = maker.value.make({ ...seen, sun: toBall ? unit(alongAxes([...beam.value.sun], toBall)) : beam.value.sun }, skyPlan(seen, radiusM / 1000));
    if (!sky.sheets.length) return failed({ kind: 'part-not-in-yet', what: 'a page of clouds' });
    const halfM = radiusM + 1000 * sky.topKm;
    return succeeded(packSkyVolumeBound({ sky, leastM: [-halfM, -halfM, -halfM], sizeM: [2 * halfM, 2 * halfM, 2 * halfM], up: seen.up,
      minStepM: 0, maxSteps: MOST_STEPS, maxExtinctionPerM: LEAST_EXTINCTION_PER_M, lamps: [] }));
  };
}
