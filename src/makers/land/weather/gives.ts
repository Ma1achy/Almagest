import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { WeatherSample } from './sky/column';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface Weather { at(spot: Spot): Answer<WeatherSample>; windMS(spot: Spot): Answer<Vec3> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly weather: Face<Weather> }
}
