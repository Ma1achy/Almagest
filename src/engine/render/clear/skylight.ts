import { add, scale, unit, type Vector3 } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { ClearScene, ClearSkyDomeBind, ClearSkyRecord } from './contract';
import { u32AsF32, type PushChunk } from './words';

export function sunFluxFromSky(sky: ClearSkyRecord): Vec3 {
  const solidAngle = Math.PI * Math.sin(sky.sunDiscRad) ** 2;
  return scale(sky.sunRadianceWm2Sr, solidAngle);
}

export function skyDomeSunCamDir(sd: ClearSkyDomeBind): Vector3 {
  const east = unit(sd.east);
  const north = unit(sd.north);
  const up = unit(sd.up);
  const s = sd.dome.sunDirUpZ;
  return unit(add(add(scale(east, s[0]), north, s[1]), up, s[2]));
}

export function writeDome(scene: ClearScene, nextVec4: () => number, pushFloat4Chunk: PushChunk) {
  let skyDomeOff = 0;
  if (scene.skyDome) {
    const sd = scene.skyDome;
    const d = sd.dome;
    const east = unit(sd.east);
    const north = unit(sd.north);
    const up = unit(sd.up);
    const sunCam = skyDomeSunCamDir(sd);
    skyDomeOff = nextVec4();
    const hdr = new Float32Array(10 * 4);
    hdr[0] = u32AsF32(d.width); hdr[1] = u32AsF32(d.height); hdr[2] = d.sunDiscRad; hdr[3] = sd.eyeHeightM;
    hdr[4] = east[0]; hdr[5] = east[1]; hdr[6] = east[2]; hdr[7] = sd.enableVeil === false ? 0 : 1;
    hdr[8] = north[0]; hdr[9] = north[1]; hdr[10] = north[2]; hdr[11] = 0;
    hdr[12] = up[0]; hdr[13] = up[1]; hdr[14] = up[2]; hdr[15] = 0;
    hdr[16] = sunCam[0]; hdr[17] = sunCam[1]; hdr[18] = sunCam[2]; hdr[19] = 0;
    hdr[20] = d.sunIrradianceRgb[0]!; hdr[21] = d.sunIrradianceRgb[1]!; hdr[22] = d.sunIrradianceRgb[2]!; hdr[23] = 0;
    hdr[24] = d.rayleighRgbPerM[0]!; hdr[25] = d.rayleighRgbPerM[1]!; hdr[26] = d.rayleighRgbPerM[2]!; hdr[27] = d.rayleighScaleM;
    hdr.set(d.mieRgbPerM, 36); hdr[39] = d.mieScaleM;
    hdr[28] = d.skyAmbientRgb[0]!; hdr[29] = d.skyAmbientRgb[1]!; hdr[30] = d.skyAmbientRgb[2]!; hdr[31] = 0;
    hdr[32] = sd.horizonFloorWm2Sr[0]!; hdr[33] = sd.horizonFloorWm2Sr[1]!; hdr[34] = sd.horizonFloorWm2Sr[2]!; hdr[35] = 0;
    pushFloat4Chunk(hdr);
    pushFloat4Chunk(d.dataRgba);
  }

  return skyDomeOff;
}
