import { lightSpeedMS } from '../../../core/physics/constants';
import { onLine, type Bands } from '../../../core/physics/light/emission/bands';
import {
  integrateBandWatts,
  narrowLineShare,
  planckRadianceSiWPerM2SrHz,
} from '../../../core/physics/light/spectrum/bands';
import { succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { ASTROPHAGE_CELL, PHYSICS, driveLobePerSr } from '../../../makers/life/star-life/constants';
import type { ArcMade } from '../../../makers/life/star-life/flight/arc';
import {
  PETROVA_FILTER,
  type LineFilter,
} from '../../../makers/life/star-life/growth/filter';
import { POINTS } from '../../../makers/life/star-life/growth/strand';
import type { Vec3 } from '../../../makers/life/star-life/growth/surface-noise';
import type { Channels } from '../picture/bands';
import type { LightScene } from '../picture/contract';
import { orbitTurnRadAt, type PetrovaSystemRecord, type SystemCameraFrame } from './record';

const ARC_SAMPLES = 24;

export interface StarLifeLightSummary {
  readonly active: boolean;
  readonly emittersAdded: number;
  readonly linePowerW: number;
  readonly lineWeights: Vec3;
  readonly isPetrovaFilter: boolean;
}

// credit: Andy Weir, Project Hail Mary (narrow 25.984 um Petrova drive-line channel with blue/red off-band continuum channels).
export function petrovaBands(lineFilter: LineFilter = PETROVA_FILTER): Bands {
  const centreUm = lineFilter.at * 1e6;
  const offUm = lineFilter.offBandOffsetM * 1e6;
  const widthLn = lineFilter.wide / lineFilter.at;
  return {
    channels: [
      [[centreUm, 1]],
      [[Math.max(0.1, centreUm - offUm), 1]],
      [[centreUm + offUm, 1]],
    ],
    z: 0,
    widths: [widthLn, widthLn, widthLn],
  };
}

export function isPetrovaBand(bands: Bands, lineFilter: LineFilter = PETROVA_FILTER): boolean {
  const centreUm = lineFilter.at * 1e6;
  const maxWidthLn = Math.max(0.08, (lineFilter.wide / lineFilter.at) * 4);
  return onLine(bands, 0, centreUm, maxWidthLn) || onLine(bands, 1, centreUm, maxWidthLn) || onLine(bands, 2, centreUm, maxWidthLn);
}

export function petrovaBandWeights(channels: Channels, lineFilter: LineFilter = PETROVA_FILTER): Vec3 {
  const nuCenterHz = lightSpeedMS / lineFilter.at;
  const sigmaHz = nuCenterHz * ASTROPHAGE_CELL.driveLineWidthRatio;
  const weights: [number, number, number] = [0, 0, 0];
  for (const { band, weight, channel } of channels.windows) {
    weights[channel]! += weight * narrowLineShare(band, nuCenterHz, sigmaHz);
  }
  return weights;
}

export function thermalChannelRadiancesWm2Sr(channels: Channels, temperatureK: number): Vec3 {
  const out: [number, number, number] = [0, 0, 0];
  if (!(temperatureK > 0)) return out;
  for (const { band, weight, channel } of channels.windows) {
    const integrated = integrateBandWatts(band, nuHz => planckRadianceSiWPerM2SrHz(nuHz, temperatureK));
    out[channel]! += weight * integrated.watts;
  }
  return out;
}

function rotatePoint(p: Vec3, cosT: number, sinT: number): Vec3 {
  return [cosT * p[0] - sinT * p[1], sinT * p[0] + cosT * p[1], p[2]];
}

export function giveStarLifeLight(
  scene: LightScene,
  channels: Channels,
  record: PetrovaSystemRecord,
  camera: SystemCameraFrame,
  moment: Moment,
  arc?: ArcMade,
): Answer<StarLifeLightSummary> {
  const { face, star, quarry, lineFilter } = record;
  const petrovaFilter = isPetrovaBand(channels.bands, lineFilter);
  if (!face.suitability.imaginedEnabled || !(face.coverMean > 0)) {
    return succeeded({
      active: false,
      emittersAdded: 0,
      linePowerW: 0,
      lineWeights: [0, 0, 0],
      isPetrovaFilter: petrovaFilter,
    });
  }

  const lineWeights = petrovaBandWeights(channels, lineFilter);
  const lineWeightMax = Math.max(lineWeights[0], lineWeights[1], lineWeights[2]);
  const turn = orbitTurnRadAt(record, moment);
  const cosT = Math.cos(turn);
  const sinT = Math.sin(turn);
  const [right, up, ahead] = camera.rows;

  const toCamM = (worldM: Vec3): Vec3 => {
    const dx = worldM[0] - camera.eyeM[0];
    const dy = worldM[1] - camera.eyeM[1];
    const dz = worldM[2] - camera.eyeM[2];
    return [
      dx * right[0] + dy * right[1] + dz * right[2],
      -(dx * up[0] + dy * up[1] + dz * up[2]),
      dx * ahead[0] + dy * ahead[1] + dz * ahead[2],
    ];
  };

  let emittersAdded = 0;

  if (!lineFilter.lineOnly) {
    const shellRadiances = thermalChannelRadiancesWm2Sr(channels, ASTROPHAGE_CELL.shellTemperatureK);
    const starCam = toCamM([0, 0, 0]);
    const starDistM = Math.hypot(starCam[0], starCam[1], starCam[2]);
    if (starCam[2] > star.radiusM * 0.5 && starDistM > star.radiusM) {
      const solidAngleSr = Math.PI * (star.radiusM / starDistM) ** 2;
      const cover = Math.min(1, face.coverMean);
      const irradiance: Vec3 = [
        shellRadiances[0] * solidAngleSr * cover,
        shellRadiances[1] * solidAngleSr * cover,
        shellRadiances[2] * solidAngleSr * cover,
      ];
      if (irradiance[0] > 0 || irradiance[1] > 0 || irradiance[2] > 0) {
        const shellAddr = `${record.address}/star-life-shell`;
        scene.add({
          kind: 'point',
          address: shellAddr,
          emitterId: scene.emitterId(shellAddr),
          centreM: starCam,
          radiusM: star.radiusM,
          irradianceWm2: irradiance,
          transparent: true,
        });
        emittersAdded++;
      }
    }
  }

  const totalLinePowerW = Math.max(0, face.arc.petrovaPowerOutW + face.arc.petrovaPowerBackW);
  if (lineWeightMax > 0 && totalLinePowerW > 0) {
    const distM = quarry.orbitAu * PHYSICS.astronomicalUnitM;
    const worldAngle = quarry.orbitAngleAtEpochRad + turn;
    const planetM: Vec3 = [distM * Math.cos(worldAngle), distM * Math.sin(worldAngle), 0];
    const sampleCount = arc ? ARC_SAMPLES : 12;
    const powerPerSampleW = totalLinePowerW / sampleCount;

    for (let s = 0; s < sampleCount; s++) {
      const frac = (s + 0.5) / sampleCount;
      let posM: Vec3;
      let nextPosM: Vec3;
      if (arc) {
        const idx = Math.min(POINTS - 2, Math.floor(frac * (POINTS - 1)));
        const rawA: Vec3 = [arc.middle[3 * idx]!, arc.middle[3 * idx + 1]!, arc.middle[3 * idx + 2]!];
        const rawB: Vec3 = [arc.middle[3 * (idx + 1)]!, arc.middle[3 * (idx + 1) + 1]!, arc.middle[3 * (idx + 1) + 2]!];
        const rotA = rotatePoint(rawA, cosT, sinT);
        const rotB = rotatePoint(rawB, cosT, sinT);
        posM = [rotA[0] * star.radiusM, rotA[1] * star.radiusM, rotA[2] * star.radiusM];
        nextPosM = [rotB[0] * star.radiusM, rotB[1] * star.radiusM, rotB[2] * star.radiusM];
      } else {
        const r = star.radiusM + frac * (distM - star.radiusM);
        const archZ = 0.08 * distM * Math.sin(Math.PI * frac);
        posM = [r * Math.cos(worldAngle), r * Math.sin(worldAngle), archZ];
        const r2 = r + (distM - star.radiusM) / sampleCount;
        const archZ2 = 0.08 * distM * Math.sin(Math.PI * Math.min(1, frac + 1 / sampleCount));
        nextPosM = [r2 * Math.cos(worldAngle), r2 * Math.sin(worldAngle), archZ2];
      }

      const tx = nextPosM[0] - posM[0];
      const ty = nextPosM[1] - posM[1];
      const tz = nextPosM[2] - posM[2];
      const tLen = Math.hypot(tx, ty, tz) || 1;
      const driveSign = frac < 0.5 ? -1 : 1;
      const driveDir: Vec3 = [driveSign * tx / tLen, driveSign * ty / tLen, driveSign * tz / tLen];

      const toEyeX = camera.eyeM[0] - posM[0];
      const toEyeY = camera.eyeM[1] - posM[1];
      const toEyeZ = camera.eyeM[2] - posM[2];
      const distEyeM = Math.hypot(toEyeX, toEyeY, toEyeZ);
      if (!(distEyeM > 1)) continue;
      const cosine = (driveDir[0] * toEyeX + driveDir[1] * toEyeY + driveDir[2] * toEyeZ) / distEyeM;
      const intensityWPerSr = powerPerSampleW * driveLobePerSr(cosine);
      const fluxWm2 = intensityWPerSr / (distEyeM * distEyeM);

      const camPos = toCamM(posM);
      if (camPos[2] <= 0) continue;
      const segRadiusM = (0.05 + 2.3 * (4 * frac * (1 - frac)) ** 0.85) * star.radiusM;
      const segAddr = `${record.address}/petrova-arc/${s}`;
      scene.add({
        kind: 'point',
        address: segAddr,
        emitterId: scene.emitterId(segAddr),
        centreM: camPos,
        radiusM: segRadiusM,
        irradianceWm2: [fluxWm2 * lineWeights[0], fluxWm2 * lineWeights[1], fluxWm2 * lineWeights[2]],
        transparent: true,
      });
      emittersAdded++;
    }

    const midCam = toCamM([0.5 * planetM[0], 0.5 * planetM[1], 0]);
    const lampAddr = `${record.address}/petrova-lamp`;
    scene.addLamp({
      address: lampAddr,
      emitterId: scene.emitterId(lampAddr),
      positionM: midCam,
      powerW: [totalLinePowerW * lineWeights[0], totalLinePowerW * lineWeights[1], totalLinePowerW * lineWeights[2]],
    });
  }

  return succeeded({
    active: true,
    emittersAdded,
    linePowerW: lineWeightMax > 0 ? totalLinePowerW : 0,
    lineWeights,
    isPetrovaFilter: petrovaFilter,
  });
}
