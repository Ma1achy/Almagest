import { alongAxes } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
import { unit, type Vector3 } from '../../../../core/math/vec';
import { failed, succeeded } from '../../../../core/result';
import { visibleBands } from '../../../../engine/render/matter/surface/answers';
import type { Clouds, SkyAirStrip, SkyAssembly, SkySeen } from '../../../../engine/render/volume/clouds/gives';
import type { VolumeBoundRecord } from '../../../../engine/render/volume/march/layout';
import { packSkyVolumeBound } from '../../../../engine/render/volume/clouds/pack';
import type { Waters } from '../../../../makers/land/waters/gives';
import type { Weather } from '../../../../makers/land/weather/gives';
import type { LightOf } from '../../../../makers/shared/light/gives';
import type { Answer } from '../../../../universe/address/faces';
import { SECOND, window, type Moment } from '../../../../universe/time/clock';
import { airStrip, joinAir, weatherGlobe } from './globe';
import { heldLayer, withLayer } from './layer';
import { SkyMaker, type SkyWorld } from './maker';
import { boundOf, prepareSky } from './prepare';
import { skyPlan } from './plan';

// source: kinds/land/weather/rust/src/weather.rs, the last of the kept states stands at hour 48
const FIRST_HOUR = 48;
// source: OURS, the clock of the patterns starts again after thirty days
const PATTERN_HOURS = 720;
const LIGHT_CELL_M = 1000;

export interface SkyCauses {
  readonly weather: Weather;
  readonly waters: Waters;
  readonly light: Pick<LightOf, 'incident' | 'sunAt'>;
  readonly moment: Moment;
  readonly dayS: number;
  readonly gravityMS2: number;
  readonly toBall?: Vector3;
}

export function skyOf({ weather, waters, light, moment, dayS, gravityMS2, toBall }: SkyCauses): Required<Pick<Clouds, 'sky' | 'skyAir' | 'skyReady' | 'skyInputs'>> {
  const fromBall = toBall?.map(x => 1 / x) as Vector3 | undefined;
  const truly = (direction: Vector3): Vector3 => fromBall ? unit(alongAxes(direction, fromBall)) : direction;
  const hours = FIRST_HOUR + PATTERN_HOURS * window(moment, BigInt(PATTERN_HOURS * 3600) * SECOND).share;
  const climate = { hours, spinRadS: 2 * Math.PI / dayS, gravityMS2 };
  let world: SkyWorld | undefined;
  function sunOver(up: Vector3): Answer<Vector3> {
    const direction = truly(up);
    if (light.sunAt) return light.sunAt({ direction, heightM: 0 }) as Answer<Vector3>;
    const beam = light.incident({ direction, cellM: LIGHT_CELL_M, heightM: 0 }, visibleBands);
    return beam.ok ? succeeded([...beam.value.sun]) : beam;
  }
  function* open(sketch: boolean, air?: readonly SkyAirStrip[]): Generator<void, Answer<SkyWorld>> {
    const globe = air ? succeeded(joinAir(air, 'steady')) : yield* weatherGlobe(weather, waters, truly, sketch ? 'sketch' : 'full');
    if (!globe.ok) return globe;
    return succeeded({ globe: globe.value, ...climate });
  }
  function* skyAir(strip: number) {
    const air = yield* airStrip(weather, waters, strip, truly);
    return air.ok ? succeeded({ ...air.value, ...climate }) : air;
  }
  function* causes(seen: SkySeen, air?: readonly SkyAirStrip[]) {
    const sketch = seen.sharp === 0 && !air;
    const made = !sketch && world ? succeeded(world) : yield* open(sketch, air);
    if (!made.ok) return made;
    const opened = made.value;
    if (!sketch) world = opened;
    const star = sunOver(seen.up);
    if (!star.ok) return star;
    const { radiusM } = opened.globe, sun = toBall ? unit(alongAxes([...star.value], toBall)) : star.value;
    const plan = skyPlan(seen, radiusM / 1000);
    return succeeded({ opened, plan, sun });
  }
  function* skyInputs(seen: SkySeen, air?: readonly SkyAirStrip[]) {
    const made = yield* causes(seen, air);
    if (!made.ok) return made;
    const { opened, plan, sun } = made.value;
    return yield* withLayer(layer => prepareSky(layer, opened, { ...seen, sun }, plan), plan);
  }
  function* sky(seen: SkySeen, air?: readonly SkyAirStrip[], assembly?: SkyAssembly): Generator<void, Answer<VolumeBoundRecord | undefined>> {
    const made = yield* causes(seen, air);
    if (!made.ok) return made;
    const { opened, plan, sun } = made.value;
    const laid = yield* withLayer(layer => new SkyMaker(layer, opened).make({ ...seen, sun }, plan, assembly), plan);
    if (!laid.sheets.length) return failed({ kind: 'part-not-in-yet', what: 'a page of clouds' });
    return succeeded(packSkyVolumeBound(boundOf(laid)));
  }
  function* skyReady(): Generator<void, Answer<void>> {
    heldLayer();
    yield;
    const light = sunOver([1, 0, 0]);
    return light.ok ? succeeded(undefined) : light;
  }
  return { sky, skyReady, skyAir, skyInputs };
}
