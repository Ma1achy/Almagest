import { ARCSEC_PER_RAD, galaxyScale } from '../../../../makers/cosmos/galaxy/scene/units';
import { renderGrid } from '../grid';
import { stellarProfile } from '../../../../makers/cosmos/galaxy/physics/stellar/profile';
import { cameraEye, cameraRotationMatrix, type CameraState } from '../flight/state';
import type { ProceduralGalaxyParams } from '../../../../makers/cosmos/galaxy/types';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import { computeCameraPixelScaleArcsec } from '../optics';
import type { PhysicalCameraConfig } from '../../../run/config/camera';

import { photonBudget } from './budget';
import { nmgyOfMagnitude } from '../../../../universe/units';
export {skyComponents,extragalactic} from './budget';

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
  return column * p.intrinsicLum1e6LsunR * 1e6 / (1000*galaxyScale(p))**2 * nmgyOfMagnitude(4.65 + 21.572);
}

// source: ACS F555W AB zeropoint 25.704
export function idealCamera(cam: PhysicalCameraConfig, obs: ObsState, pixelArcsec: number, focalMm?: number): PhysicalCameraConfig {
  const focalPx = ARCSEC_PER_RAD / pixelArcsec;
  const pupil = 10 * .78e-6 * focalPx;
  return {
    ...cam,
    stackCount: obs.stackCount ?? cam.stackCount,
    skyMagArcsec2: obs.skyMagArcsec2 ?? cam.skyMagArcsec2,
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
  const ground = cam.seeingFwhmArcsec > 0;
  const ir = ['h2rg','h4rg_10','hgcdte','insb','si_as'].includes(cam.detectorType);
  const flux = ['retina','mcp','bolometer'].includes(cam.detectorType) ? 0 : ground ? .025 : ir ? 4 : 1;
  out[12] = flux * (cam.pixelSizeUm * 1e-4) ** 2;
  out[15] = cam.detectorType === 'si_as' ? 3 : ir ? 2 : ground ? 1 : 0;
  out[19] = cam.detectorType === 'mcp' || cam.detectorType === 'ideal' ? 0 : cam.fullWellElectrons;
  out[23] = cam.readNoiseElectrons;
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

export function exposureSeed(c: CameraState, cam: PhysicalCameraConfig, bands: readonly number[]) {
  let seed = 2166136261;
  const mix = (value: number) => { seed = Math.imul(seed ^ Math.round(value), 16777619); };
  for (const ch of cam.presetId) mix(ch.charCodeAt(0));
  for (const angle of [c.inclDeg,c.azDeg,c.paDeg]) mix(angle / 5);
  for (const x of (c.mode === 'fly' ? [...c.flyPos ?? [], ...c.flyQuat ?? []] : c.panGal)) mix(x * 10);
  for (const x of [c.mode === 'fly' ? c.fovYDeg ?? 55 : c.zoom,cam.exposureTimeSec,cam.apertureDiameterM,cam.focalLengthM]) mix(Math.log2(x)*4);
  for (const wavelength of bands) mix(wavelength*1000);
  return seed >>> 0;
}
