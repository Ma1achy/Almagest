import { broken } from '../../../../core/result';
import type { DeformationMap, Vec3, Mat3 } from './deformation';
import type { TidalMapInputs } from './tides/sheet';

export interface VtPlace {
  rotation: number[];
  scale: number;
  centre: [number, number, number];
  tidal: boolean;
}

export const VT_IDENTITY: VtPlace = { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0], tidal: false };

export function vtPlace(map: DeformationMap | null): VtPlace {
  if (!map) return VT_IDENTITY;
  return map.place ?? broken('A deformation map used for placement needs a place');
}

function transpose(r: Mat3) {
  return [r[0]!, r[3]!, r[6]!, r[1]!, r[4]!, r[7]!, r[2]!, r[5]!, r[8]!];
}

export function rigidPlace(rot: Mat3, origin: Vec3, scale: number): VtPlace {
  return { rotation: transpose(rot), scale, centre: [...origin], tidal: false };
}

export function tidalPlace(t: TidalMapInputs): VtPlace {
  const offset = (k: 0 | 1 | 2) => (t.coreSim[k] - t.frameCentre[k]) * t.frameScale;
  return {
    rotation: transpose(t.rot),
    scale: t.frameScale * t.simPerCanonical,
    tidal: true,
    centre: [offset(0), offset(1), offset(2)],
  };
}

export function vtPose({ rotation, scale, centre }: VtPlace) {
  const translation = [0, 1, 2].map(j => -(rotation[3 * j]! * centre[0] + rotation[3 * j + 1]! * centre[1] + rotation[3 * j + 2]! * centre[2]) / scale);
  return { rotation, scale, translation: translation as [number, number, number] };
}
