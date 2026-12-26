import { ARCSEC_PER_RAD, galaxyScale, renderGrid, SCENE_RD } from '../../../makers/galaxy/scene/units';
import { cameraEye, cameraRotationMatrix, type CameraState } from '../../../core/camera';
import type { ObsState, ProceduralGalaxyParams } from '../../../makers/galaxy/types';
import { computeCameraPixelScaleArcsec, type PhysicalCameraConfig } from '../camera-optics';

import {ab,photonBudget} from './budget';
export {skyComponents,extragalactic} from './budget';

// Smooth foreground prior shared by the missing near column and
// pre-transport point-source detectability, in inverse scene volume.
export function stellarProfile(p: ProceduralGalaxyParams) {
  const h = Math.max(.01, p.thick), q = Math.max(.1, p.bulgeFlat);
  const s = Math.max(.06, p.bulgeSize) / Math.sqrt(2 * Math.LN2);
  const discVolume = 4*Math.PI*h*SCENE_RD**2, bulgeVolume = (2*Math.PI)**1.5 * q*s**3;
  return (x: number, y: number, z: number, radius = Math.hypot(x,y)) => {
    const disc = Math.exp(-radius/SCENE_RD - Math.abs(z)/h) / discVolume;
    const bulge = Math.exp(-.5*(x*x+y*y+(z/q)**2)/s**2) / bulgeVolume;
    return (1-p.bulge)*disc + p.bulge*bulge;
  };
}

// Only replace the missing foreground between the entrance pupil and the near
// clip. Beyond it, the optical buffer already contains the actual stellar field.
// Approximate the procedural disc and bulge by a double exponential and a
// flattened Gaussian. M_sun,r ≈ 4.65 AB as in the source flux LUT.
export function localForeground(p: ProceduralGalaxyParams, camera: CameraState) {
  if (p.subjectMode === 'star' || p.subjectMode === 'artefact') return 0;
  const r = cameraRotationMatrix(camera), eye = cameraEye(camera);
  const dz = (camera.nearClip ?? .012) / 8;
  const density = stellarProfile(p);
  let column = 0;
  for (let i = 0; i < 8; i++) {
    const d = (i + .5) * dz;
    const x = eye[0] - d * r[6]!, y = eye[1] - d * r[7]!, z = eye[2] - d * r[8]!;
    column += dz * density(x,y,z);
  }
  return column * p.intrinsicLum1e6LsunR * 1e6 / (1000*galaxyScale(p))**2 * ab(4.65 + 21.572);
}

// Auto uses up to a 2.4 m pupil. With fractional bandwidth .22,
// 54.7987 * pi * 1.2² * .22 * .35 = 19.09 e-/s/nMgy, matching
// the registered ACS F555W AB zeropoint 25.704. The counter remains
// ideal. Other programs retain the grid-tracking virtual pupil and
// the unprogrammed reference exposure still integrates 4096 x 300 s.
// An explicit shutter setting specifies the actual total per exposure.
export function idealCamera(cam: PhysicalCameraConfig, obs: ObsState, pixelArcsec: number, focalMm?: number): PhysicalCameraConfig {
  const focalPx = ARCSEC_PER_RAD / pixelArcsec;
  // A fixed telescope cannot feed an arbitrarily wide field onto
  // the same chip. Limit Auto to the virtual lens at wide angles.
  const pupil = 10 * .78e-6 * focalPx;
  return {
    ...cam,
    stackCount: obs.stackCount ?? cam.stackCount,
    skyMagArcsec2: obs.skyMagArcsec2 ?? cam.skyMagArcsec2,
    // Resampling a virtual sensor changes its sample pitch at fixed focal length.
    focalLengthM: focalMm ? focalMm/1000 : focalPx * cam.pixelSizeUm * 1e-6,
    pixelSizeUm: focalMm ? focalMm*1000/focalPx : cam.pixelSizeUm,
    qeBands: obs.exposureProgram ? [.35,.35,.35] : cam.qeBands,
    apertureDiameterM: obs.apertureDiameterM ?? (obs.exposureProgram ? Math.min(2.4, pupil) : pupil),
    exposureTimeSec: obs.exposureTimeSec ?? (obs.exposureProgram ? 1 : 4096) * cam.exposureTimeSec,
  };
}

export function detectorUniforms(out: Float32Array, cam: PhysicalCameraConfig, obs: ObsState,
  camera: CameraState, params: ProceduralGalaxyParams, bands: readonly number[], frame: number) {
  const scale = computeCameraPixelScaleArcsec(cam);
  const n = Math.max(1, Math.round(cam.stackCount));
  photonBudget(out,cam,obs,camera,bands,localForeground(params,camera));
  // Effective particles/cm²/s after shielding and selection. See docs/cosmic-rays.md.
  const ground = cam.seeingFwhmArcsec > 0;
  const ir = ['h2rg','h4rg_10','hgcdte','insb','si_as'].includes(cam.detectorType);
  const flux = ['retina','mcp','bolometer'].includes(cam.detectorType) ? 0 : ground ? .025 : ir ? 4 : 1;
  out[12] = flux * (cam.pixelSizeUm * 1e-4) ** 2;
  out[15] = cam.detectorType === 'si_as' ? 3 : ir ? 2 : ground ? 1 : 0;
  // Zero well selects Poisson event counting, bypassing charge storage and ADC.
  out[19] = cam.detectorType === 'mcp' || cam.detectorType === 'ideal' ? 0 : cam.fullWellElectrons;
  out[23] = cam.readNoiseElectrons;
  // pixel_flux returns a mean. Convert it to integrated native flux once.
  out[4] = Number(!!cam.virtualCamera);
  const pitch = out[4] ? 1 : scale / (renderGrid(params, camera, obs).pixelScaleArcsec * (cam.finder ?? 1));
  out.set([pitch, pitch ** 2, cam.gainEPerAdu, n], 24);
  new Uint32Array(out.buffer, out.byteOffset)[32] = frame;
  // Gunn et al. (2006) §4.3 and Fig. 17. Relative throughput after
  // central calibration. Interpolate in squared field angle to the
  // 3.02-degree full field. No additional roll-off across stitched tiles.
  const v = cam.vignetting;
  out[47] = v ? (v.edge - v.centre) / (1 - v.centre) : 0;
  out[51] = v ? (scale / (v.radiusDeg * 3600)) ** 2 : 0;
  out[55] = cam.chargeShiftPerElectron?.[0] ?? 0;
  out[59] = cam.chargeShiftPerElectron?.[1] ?? 0;
  out[33] = cam.darkCurrentEPerSec * cam.exposureTimeSec;
}

// The shader mixes this with the scene seed, pixel, filter and sub-exposure.
// Quantise pointing and log scale to keep nearby views on common random
// numbers through small motions. Meter adaptation changes the dose in place.
export function exposureSeed(c: CameraState, cam: PhysicalCameraConfig, bands: readonly number[]) {
  let seed = 2166136261;
  const mix = (value: number) => { seed = Math.imul(seed ^ Math.round(value), 16777619); };
  for (const ch of cam.presetId) mix(ch.charCodeAt(0));
  for (const angle of [c.inclDeg,c.azDeg,c.paDeg]) mix(angle / 5);
  for (const x of (c.mode === 'fly' ? [...c.flyPos ?? [], ...c.flyQuat ?? []] : c.panGal)) mix(x * 10);
  // `zoom` belongs to the orbit: an eye that flies keeps an old one, and a view opened from a picture has none.
  for (const x of [c.mode === 'fly' ? c.fovYDeg ?? 55 : c.zoom,cam.exposureTimeSec,cam.apertureDiameterM,cam.focalLengthM]) mix(Math.log2(x)*4);
  for (const wavelength of bands) mix(wavelength*1000);
  return seed >>> 0;
}
