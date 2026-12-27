import { kpcPerUnit } from '../../../core/math/dynamics-units';
import { galaxyInput, USE_GAS_FIELD } from '../physics/galaxy-model';
import { params } from '../physics/data/params';
import { coupledDisc } from '../physics/gas/profiles';
import { Halo, concentration, spin, spiralHaloMass, abundanceMatch } from '../physics/halo';
import { luminosityDistanceMpc } from '../../../universe/time/scene-cosmology';
import defaults from '../presets/procedural/defaults.json';
import { cameraEye, cameraFocalPx, type CameraState } from '../../../core/camera/state';
import { heatObs } from '../../../engine/camera/senses/heat';
import { nightObs } from '../../../engine/camera/senses/night/palette';
import type { ObsState, ProceduralGalaxyParams } from '../types';

export const ARCSEC_PER_RAD = 648000 / Math.PI;
export { SCENE_RD } from '../../../core/math/dynamics-units';

// Use the supplied dynamical scale when available. For legacy scenes infer
// the median late-type r-band R50 (Shen et al. 2003, eq. 15, Table 1,
// https://arxiv.org/abs/astro-ph/0301527). This is an exponential-disc
// equivalent size prior, including for spheroids without a measured radius.
export function galaxyScale(p: ProceduralGalaxyParams): number {
  if (p.kpcPerUnit !== undefined) {
    if (!(p.kpcPerUnit > 0 && Number.isFinite(p.kpcPerUnit))) throw new RangeError('Invalid kpcPerUnit');
    return p.kpcPerUnit;
  }
  // Unit test fixtures have no galaxy, so their coordinates are in kpc.
  if (!p.intrinsicLum1e6LsunR) return 1;
  if (USE_GAS_FIELD && !p.mergerActive && !p.collisionalRing && !p.polarRing && !p.ramPressure) {
    // Use the dynamical size without constructing a rotation table per pixel grid.
    const input = galaxyInput(p, true);
    const infer = input.haloPrior === 'spiral' ? spiralHaloMass : abundanceMatch;
    const mass = input.m200 ?? infer(input.stellarMass, input.seed);
    const halo = new Halo(mass, concentration(mass, input.seed));
    const rd = params.sizeSpin * spin(input.seed) * halo.virialRadius() / params.reOverRd;
    return kpcPerUnit(input.phases ? coupledDisc(rd, input.phases).rd : rd);
  }
  const mr = 4.65 - 2.5 * Math.log10(p.intrinsicLum1e6LsunR * 1e6);
  const r50 = 10 ** (-0.4 * .21 * mr - 1.31) * (1 + 10 ** (-.4 * (mr + 20.52))) ** (.53 - .21);
  return kpcPerUnit(r50 / 1.67834699001666); // (1+x) exp(-x) = 1/2
}

/** Is the eye in the galaxy, or far closer to it than the distance it is observed from? */
export function eyeNearby(p: ProceduralGalaxyParams, c: CameraState, o: ObsState): boolean {
  const eye = Math.hypot(...cameraEye(c));
  return eye < 8.4 || eye * galaxyScale(p) < 10 * o.distanceMpc / (1 + o.redshiftZ) ** 2;   // the disc's reach, or 1 % of the distance
}

/** The observation as this eye makes it: redshift belongs to a galaxy seen
 * from its cosmological distance. Light met inside one has none. Seen by warmth (engine/camera/senses/heat.ts), all is in that band. */
export const seenObs = (p: ProceduralGalaxyParams, c: CameraState, o: ObsState): ObsState =>
  nightObs(heatObs(o.redshiftZ && eyeNearby(p, c, o) ? { ...o, redshiftZ: 0 } : o));

// Hogg (1999), eqs. 18, 21 and 22. LUT flux is already at d_L. A ray
// samples (D_A / f_px)^2 of the source plane, in squared scene units.
export function renderGrid(p: ProceduralGalaxyParams, c: CameraState, o: ObsState) {
  const distance = o.distanceMpc * 1000 / (1 + o.redshiftZ) ** 2 / galaxyScale(p);
  const focal = cameraFocalPx(c,distance);
  const pixelScaleArcsec = ARCSEC_PER_RAD / focal;
  return { pixelScaleArcsec, solidAngleArcsec2: pixelScaleArcsec ** 2, sourceArea: (distance / focal) ** 2 };
}

// The existing display stretch is calibrated to surface brightness in the
// default field. Express that reference as an angular area once. A wider
// pixel collects more photons, but should not bleach a calibrated fly view.
// This conversion belongs after readout and never changes charge or taps.
const zRef = defaults.default_redshift_z;
const daRefKpc = 1000 * luminosityDistanceMpc(zRef) / (1 + zRef)**2;
export function displayAreaRatio(p: ProceduralGalaxyParams, c: CameraState, o: ObsState) {
  const reference = ARCSEC_PER_RAD * galaxyScale(p) / (daRefKpc * c.baseScale256);
  return reference**2 / renderGrid(p,c,o).solidAngleArcsec2;
}
