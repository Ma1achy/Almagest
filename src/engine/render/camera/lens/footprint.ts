import type { Millimetres } from '../../../../core/units';
import type { RayBand } from './ray-map';
import { computeWavePsf } from './wave';

export interface SensorPlane {
  readonly travelMm: Millimetres;
  readonly exitDistanceMm: Millimetres;
  readonly imageScaleMm: Millimetres;
  readonly pitchMm: Millimetres;
}

export interface Footprint {
  readonly gridSize: number;
  readonly xPx: Float32Array;
  readonly yPx: Float32Array;
  readonly power: Float32Array;
  readonly rgbWeight: readonly number[];
  readonly waveShare: number;
}

export function sensorFootprint(band: RayBand, plane: SensorPlane, clearanceMm?: Float32Array, geometric = false): Footprint {
  const { gridSize, windowMm, wavelengthNm, rgbWeight } = band;
  const { travelMm, exitDistanceMm, imageScaleMm, pitchMm } = plane;
  const count = gridSize * gridSize;
  const xPx = new Float32Array(count * 2);
  const yPx = new Float32Array(count * 2);
  const power = new Float32Array(count * 2);
  const amplitude = new Float32Array(count);
  const opdUm = new Float32Array(count);
  let pistonMm: number | undefined;
  let phaseStepUm = 0;
  let flux = 0;
  for (let i = 0; i < count; i++) {
    if (!band.power[i]) continue;
    const dx = band.slopeX[i]!;
    const dy = band.slopeY[i]!;
    const x = band.xMm[i]! + travelMm * dx;
    const y = band.yMm[i]! + travelMm * dy;
    xPx[i] = x / pitchMm;
    yPx[i] = y / pitchMm;
    power[i] = band.power[i]!;
    if (clearanceMm && clearanceMm[i]! < 0) continue;
    flux += power[i]!;
    amplitude[i] = Math.sqrt(power[i]!);
    // source: Born & Wolf, Principles of Optics, wave aberration relative to a sphere centred on the Gaussian image
    const toReferenceMm = Math.hypot(x - exitDistanceMm * dx, y - exitDistanceMm * dy, exitDistanceMm);
    const toExitMm = (travelMm - exitDistanceMm) * Math.hypot(dx, dy, 1);
    const pathMm = band.pathMm[i]! + toExitMm + Math.sign(exitDistanceMm) * toReferenceMm;
    pistonMm ??= pathMm;
    opdUm[i] = (pathMm - pistonMm) * 1000;
    if (i % gridSize && amplitude[i - 1]) phaseStepUm = Math.max(phaseStepUm, Math.abs(opdUm[i]! - opdUm[i - 1]!));
    if (i >= gridSize && amplitude[i - gridSize]) phaseStepUm = Math.max(phaseStepUm, Math.abs(opdUm[i]! - opdUm[i - gridSize]!));
  }
  // source: Nyquist sampling of exp(i 2π W/λ), taper between four and two samples per cycle
  const waveShare = flux && !geometric ? Math.max(0, Math.min(1, 2 - 4000 * phaseStepUm / wavelengthNm)) : 0;
  if (waveShare > 0) {
    const angularStepRad = wavelengthNm * 1e-6 / windowMm;
    const wave = computeWavePsf({ gridSize, windowMm, amplitude, opdUm }, {
      wavelengths: [{ wavelengthNm, rgbWeight: [1, 1, 1] }],
      outputSize: gridSize + 1, outputAngularStepRad: angularStepRad,
    });
    const stepPx = imageScaleMm * angularStepRad / pitchMm;
    for (let i = 0; i < count; i++) {
      const x = i % gridSize;
      const y = Math.floor(i / gridSize);
      xPx[count + i] = (x - gridSize / 2) * stepPx;
      yPx[count + i] = (y - gridSize / 2) * stepPx;
      power[count + i] = waveShare * flux * wave.rgb[3 * (y * wave.size + x)]!;
      power[i]! *= 1 - waveShare;
    }
  }
  return { gridSize, xPx, yPx, power, rgbWeight, waveShare };
}
