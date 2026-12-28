import { cameraEye, cameraFocalPx, type CameraState } from './flight/state';
import { luminosityDistanceMpc } from '../../../universe/time/scene-cosmology';
import { ARCSEC_PER_RAD, galaxyScale } from '../../../makers/cosmos/galaxy/scene/units';
import defaults from '../../../makers/cosmos/galaxy/presets/procedural/defaults.json';
import type { ProceduralGalaxyParams } from '../../../makers/cosmos/galaxy/types';
import type { ObsState } from '../../../makers/cosmos/galaxy/obs';

export function eyeNearby(p: ProceduralGalaxyParams, c: CameraState, o: ObsState): boolean {
  const eye = Math.hypot(...cameraEye(c));
  return eye < 8.4 || eye * galaxyScale(p) < 10 * o.distanceMpc / (1 + o.redshiftZ) ** 2;
}

// source: Hogg (1999), eqs. 18, 21 and 22. LUT flux is already at d_L. A ray
// samples (D_A / f_px)^2 of the source plane, in squared scene units.
export function renderGrid(p: ProceduralGalaxyParams, c: CameraState, o: ObsState) {
  const distance = o.distanceMpc * 1000 / (1 + o.redshiftZ) ** 2 / galaxyScale(p);
  const focal = cameraFocalPx(c,distance);
  const pixelScaleArcsec = ARCSEC_PER_RAD / focal;
  return { pixelScaleArcsec, solidAngleArcsec2: pixelScaleArcsec ** 2, sourceArea: (distance / focal) ** 2 };
}

const zRef = defaults.default_redshift_z;
const daRefKpc = 1000 * luminosityDistanceMpc(zRef) / (1 + zRef)**2;
export function displayAreaRatio(p: ProceduralGalaxyParams, c: CameraState, o: ObsState) {
  const reference = ARCSEC_PER_RAD * galaxyScale(p) / (daRefKpc * c.baseScale256);
  return reference**2 / renderGrid(p,c,o).solidAngleArcsec2;
}
