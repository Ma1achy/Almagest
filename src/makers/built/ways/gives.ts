import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { FoundWay } from './routes/search';
import type { Answer } from '../../../universe/address/faces';
import type { GroundSample, WayLayer } from './ground-sample';
import type { WeatherSample } from '../../land/weather/sky/column';

export type WayTerrain = Pick<GroundSample, 'minHeightM' | 'maxHeightM' | 'slopeTan' | 'stepM' | 'grip' | 'loose' | 'treeCover' | 'treeHeightM' | 'building' | 'fear' | 'roadUse'>;
export interface WayGroundPlace { readonly wayTerrain: WayTerrain }
export type WayWeatherSample = WeatherSample & { readonly densityKgM3: number };
export interface WayBetween {
  readonly from: Vec3;
  readonly to: Vec3;
  readonly mover: string;
  readonly layer?: WayLayer;
  readonly heightM?: number;
}
export interface Ways { between(asked: WayBetween): Promise<Answer<FoundWay>> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly ways: Face<Ways> }
}
