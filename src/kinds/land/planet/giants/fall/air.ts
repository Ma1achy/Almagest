import type { GiantAir } from '../../../../../makers/land/weather/giant/mean';
import type { WeatherWorld } from '../../../../../makers/land/weather/records';

export const airOf = (world: WeatherWorld): GiantAir =>
  ({ seed: world.seed, gravityMS2: world.gravityMS2, warmthK: world.meanTemperatureK, molarKg: world.molarMassKg, locked: world.sky.locked });
