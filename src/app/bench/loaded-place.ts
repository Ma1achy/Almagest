import type { CameraState } from '../../core/camera';
import type { StarAt } from '../../names/where';
import type { GalaxyRecord } from '../../universe/interface';
import type { UniversePlace } from './places';

export interface LoadedPlace {
  place: UniversePlace;
  star?: StarAt;
  record: GalaxyRecord;
  start: CameraState;
  to: CameraState;
  cut: CameraState;

  at(t: number): CameraState;
}
