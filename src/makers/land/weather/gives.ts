import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { WeatherSample } from './sky/column';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import type { StormRecord, StormTrackPoint } from './sky/storms';

export interface Weather {
  at(spot: Spot, use?: 'sustained'): Answer<WeatherSample>;
  windMS(spot: Spot): Answer<Vec3>;
  rainAt?(spot: Spot, moment: Moment): Answer<number>;
  readonly storms?: readonly StormRecord[];
  track?(storm: StormRecord, samples: number): Answer<readonly StormTrackPoint[]>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly weather: Face<Weather> }
}
