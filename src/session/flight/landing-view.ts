import { add, scale, type Vector3 } from '../../core/math/vec';
import { flightLens } from '../../engine/render/camera/flight/field-of-view';
import { facingRows } from '../../engine/render/camera/flight/orientation';
import { cameraFocalPx, type CameraState } from '../../engine/render/camera/flight/state';
import type { GroundView } from '../../kinds/land/planet/land/ground/ask';
import { eastNorthAt } from '../../makers/land/waters/compass';
import type { FlightOptions } from './options';
import { EYES } from '../../engine/render/camera/flight/over-ground';

export const oneWay = (up: Vector3, [bearingDeg, pitchDeg]: NonNullable<FlightOptions['aimDeg']>) => {
  const [east, north] = eastNorthAt(up);
  const bearing = bearingDeg * Math.PI / 180, pitch = pitchDeg * Math.PI / 180;
  const across = add(scale(north, Math.cos(bearing)), east, Math.sin(bearing));
  return facingRows(add(scale(across, Math.cos(pitch)), up, Math.sin(pitch)), up);
};

export const clearanceOver = ({ heightM, distanceM }: FlightOptions, sizeM: number) => heightM ?? distanceM ?? Math.max(EYES, sizeM);
export const lookOver = (up: Vector3, { aimDeg }: FlightOptions) => oneWay(up, aimDeg ?? [0, -90]);

export function landingView(up: Vector3, radiusM: number, sizeM: number, options: FlightOptions, camera: CameraState, plumb = up): GroundView {
  const lens = flightLens(camera, options.lensDeg);
  return { eye: scale(up, (radiusM + clearanceOver(options, sizeM)) / 1000), axes: lookOver(plumb, options), focalPx: cameraFocalPx(lens), widthPx: lens.width, heightPx: lens.height };
}
