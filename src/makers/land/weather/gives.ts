import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { AuroralOval } from '../../cosmos/magnetism/records';
import type { CandidateLightSource } from '../../shared/light/sources/records';
import type { WindSample } from './sky/wind';
import type { WeatherSample } from './sky/column';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import type { StormRecord, StormTrackPoint } from './sky/storms';

export interface WeatherLampContext {
  readonly seed?: number;
  readonly o2Share?: number;
  readonly co2Share?: number;
  readonly starFluxWm2?: number;
  readonly starTemperatureK?: number;
  readonly oval?: AuroralOval;
}

export interface Weather {
  at(spot: Spot, wind?: 'sustained', events?: 'lightning'): Answer<WeatherSample & { readonly densityKgM3?: number }>;
  windAt?(spot: Spot): Answer<WindSample>;
  windMS(spot: Spot): Answer<Vec3>;
  rainAt?(spot: Spot, moment: Moment): Answer<number>;
  dated?(spot: Spot, moment: Moment): Answer<WeatherSample>;
  lamps?(spot?: Spot, context?: WeatherLampContext): Answer<readonly CandidateLightSource[]>;
  readonly storms?: readonly StormRecord[];
  track?(storm: StormRecord, samples: number): Answer<readonly StormTrackPoint[]>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly weather: Face<Weather> }
}
