import type { Millimetres } from '../../../../core/units';
import { irisSignedDistanceMm } from './iris';
import { irisPower, type LensOpening } from './opening';
import { traceOpticalPath } from './raytrace';
import type { SpectralWeightSample } from './wave';

export interface RayBand extends SpectralWeightSample {
  readonly gridSize: number;
  readonly windowMm: Millimetres;
  readonly xMm: Float32Array;
  readonly yMm: Float32Array;
  readonly slopeX: Float32Array;
  readonly slopeY: Float32Array;
  readonly power: Float32Array;
  readonly pathMm: Float64Array;
}

interface UncutBand extends RayBand {
  readonly clearanceMm: Float32Array;
  readonly irisUMm: Float32Array;
  readonly irisVMm: Float32Array;
}

function pupilWindowMm({ iris, pupilRadiusMm }: LensOpening) {
  const corners = iris.blades.length ? 1 / Math.cos(Math.PI / iris.blades.length) : 1;
  return 2 * pupilRadiusMm * corners;
}

function traceField(
  opening: LensOpening, fieldX: number, fieldY: number, vergenceD: number, gridSize: number,
  windowMm = pupilWindowMm(opening), extendToCut = false,
): UncutBand[] {
  const { paraxial, spectrum } = opening;
  const count = gridSize * gridSize;
  const stepMm = windowMm / gridSize;
  const inverseMm = vergenceD * 1e-3;
  const chiefLength = Math.hypot(fieldX, fieldY, 1);
  return spectrum.map(({ context, wavelengthNm, rgbWeight }) => {
    const xMm = new Float32Array(count);
    const yMm = new Float32Array(count);
    const slopeX = new Float32Array(count);
    const slopeY = new Float32Array(count);
    const clearanceMm = new Float32Array(count).fill(-Infinity);
    const irisUMm = new Float32Array(count);
    const irisVMm = new Float32Array(count);
    const power = new Float32Array(count);
    const pathMm = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const x = (i % gridSize + 0.5 - gridSize / 2) * stepMm;
      const y = (Math.floor(i / gridSize) + 0.5 - gridSize / 2) * stepMm;
      const dx = fieldX + x * inverseMm;
      const dy = fieldY + y * inverseMm;
      const hit = traceOpticalPath(context, x, y, paraxial.entrancePupilZMm, dx, dy, 1, Infinity, undefined, extendToCut);
      if (!hit.survived) continue;
      clearanceMm[i] = hit.clearanceMm;
      irisUMm[i] = hit.irisUMm;
      irisVMm[i] = hit.irisVMm;
      const length = Math.hypot(dx, dy, 1);
      // source: projected solid angle of a planar pupil and the incident spherical path difference, rationalised at infinity
      power[i] = hit.weight / length ** 4;
      const extraMm = ((dx + fieldX) * x + (dy + fieldY) * y) / (length + chiefLength);
      pathMm[i] = hit.oplMm + extraMm;
      xMm[i] = hit.sensorXMm - fieldX * paraxial.effectiveFocalLengthMm;
      yMm[i] = hit.sensorYMm - fieldY * paraxial.effectiveFocalLengthMm;
      slopeX[i] = hit.dirX / hit.dirZ;
      slopeY[i] = hit.dirY / hit.dirZ;
    }
    return { clearanceMm, irisUMm, irisVMm, gridSize, windowMm, wavelengthNm, rgbWeight, xMm, yMm, slopeX, slopeY, power, pathMm };
  });
}

export function fieldMapper(opening: LensOpening, vergenceD: number, gridSize: number) {
  const quadrant = new Map<string, UncutBand[]>();
  return (fieldX: number, fieldY: number) => mapRays(opening, fieldX, fieldY, vergenceD, gridSize, quadrant);
}

function mapRays(
  opening: LensOpening, fieldX: number, fieldY: number, vergenceD: number, gridSize: number,
  quadrant: Map<string, UncutBand[]>,
): RayBand[] {
  const key = [Math.abs(fieldX), Math.abs(fieldY)].join('|');
  const rays = quadrant.get(key) ?? traceField(opening, Math.abs(fieldX), Math.abs(fieldY), vergenceD, gridSize);
  quadrant.set(key, rays);
  const sx = fieldX < 0 ? -1 : 1;
  const sy = fieldY < 0 ? -1 : 1;
  const count = gridSize ** 2;
  return rays.map(band => {
    const { windowMm, wavelengthNm, rgbWeight } = band;
    const cellMm = windowMm / gridSize / opening.paraxial.stopToEntranceMag;
    const xMm = new Float32Array(count);
    const yMm = new Float32Array(count);
    const slopeX = new Float32Array(count);
    const slopeY = new Float32Array(count);
    const power = new Float32Array(count);
    const pathMm = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      if (!band.power[i]) continue;
      const x = i % gridSize;
      const y = Math.floor(i / gridSize);
      const j = (sy < 0 ? gridSize - 1 - y : y) * gridSize + (sx < 0 ? gridSize - 1 - x : x);
      power[j] = band.power[i]! * irisPower(opening.iris, sx * band.irisUMm[i]!, sy * band.irisVMm[i]!, cellMm);
      xMm[j] = sx * band.xMm[i]!;
      yMm[j] = sy * band.yMm[i]!;
      slopeX[j] = sx * band.slopeX[i]!;
      slopeY[j] = sy * band.slopeY[i]!;
      pathMm[j] = band.pathMm[i]!;
    }
    return { gridSize, windowMm, wavelengthNm, rgbWeight, xMm, yMm, slopeX, slopeY, power, pathMm };
  });
}


export function pupilMesh(opening: LensOpening, fieldX: number, fieldY: number, vergenceD: number, side: number) {
  let windowMm = pupilWindowMm(opening) * side / (side - 2);
  for (;;) {
    const rays = traceField(opening, fieldX, fieldY, vergenceD, side, windowMm, true);
    let openEdge = false;
    for (const band of rays) {
      for (let i = 0; i < band.power.length; i++) {
        if (!band.power[i]) continue;
        const x = band.irisUMm[i]!;
        const y = band.irisVMm[i]!;
        const distanceMm = irisSignedDistanceMm(opening.iris, x, y);
        band.clearanceMm[i] = Math.min(band.clearanceMm[i]!, -distanceMm);
        if (band.clearanceMm[i]! < 0) continue;
        band.power[i]! *= irisPower(opening.iris, x, y, 0);
        if (i < side || i >= side * (side - 1) || i % side === 0 || i % side === side - 1) openEdge = true;
      }
    }
    if (!openEdge) return rays;
    windowMm *= Math.SQRT2;
  }
}
