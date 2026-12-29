/**
 * Where a galaxy's canonical frame sits in the scene (BRICKS 5.6): the
 * affine map the sampler pulls world points back through (vt_gas_direct,
 * VtFillComp). Plain data, so it survives the catalogue worker's message.
 *
 * Rigid placements are exact. A tidal map gives its rigid core (the
 * progenitor's centre, orientation and scale): the frame its carried gas is
 * told in (carried.ts).
 */
import type { DeformationMap, Vec3 } from '../scene/deformation';

export interface VtPlace {
  /** canonical = rotation (row-major) * (world - centre) / scale */
  rotation: number[];
  scale: number;
  centre: [number, number, number];
  /** The map was tidal and is reduced to its rigid core. */
  tidal: boolean;
}

export const VT_IDENTITY: VtPlace = { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0], tidal: false };

export function vtPlace(map: DeformationMap | null): VtPlace {
  if (!map) return VT_IDENTITY;
  const given = (map as { place?: VtPlace }).place;
  if (given) return given;
  const m = map as unknown as { origin?: number[]; rot?: ArrayLike<number>; m?: {
    coreSim: number[]; frameCentre: number[]; frameScale: number; simPerCanonical: number; rot: ArrayLike<number> } };
  const T = (R: ArrayLike<number>) => [R[0]!, R[3]!, R[6]!, R[1]!, R[4]!, R[7]!, R[2]!, R[5]!, R[8]!];
  if (map.kind === 'rigid' && m.origin && m.rot) {
    return { rotation: T(m.rot), scale: map.scale, centre: [m.origin[0]!, m.origin[1]!, m.origin[2]!], tidal: false };
  }
  const t = m.m!;
  return { rotation: T(t.rot), scale: t.frameScale * t.simPerCanonical, tidal: true,
    centre: [0, 1, 2].map(k => (t.coreSim[k]! - t.frameCentre[k]!) * t.frameScale) as [number, number, number] };
}

export function vtLocal(place: Pick<VtPlace, 'rotation' | 'scale' | 'centre'>, x: number, y: number, z: number): Vec3 {
  const { rotation, scale, centre } = place;
  x -= centre[0];
  y -= centre[1];
  z -= centre[2];
  return [
    (rotation[0]! * x + rotation[1]! * y + rotation[2]! * z) / scale,
    (rotation[3]! * x + rotation[4]! * y + rotation[5]! * z) / scale,
    (rotation[6]! * x + rotation[7]! * y + rotation[8]! * z) / scale,
  ];
}

export function vtPose(place: VtPlace) {
  return { rotation: place.rotation, scale: place.scale, translation: vtLocal(place, 0, 0, 0) };
}
