import { Table } from '../../../../core/memory/table';
import { irisPower, type LensOpening } from './opening';
import type { Detector } from './pupil-integral';
import { traceOpticalPath } from './raytrace';
import { reversed } from './reverse';

export const rayLayout = new Table('RAY', {
  line: ['infinityXPx', 'infinityYPx', 'xPxPerD', 'yPxPerD'],
  response: ['red', 'green', 'blue', 'weight'],
} as const);

// source: Cook, Porter & Carpenter 1984. Stratify the exit pupil, transport projected solid angle back to the scene.
export function sensorRays(opening: LensOpening, detector: Detector, fields: number, side: number, width: number, height: number) {
  const { paraxial, iris, spectrum } = opening;
  const { pitchMm, centerXPx, centerYPx, exitDistanceMm } = detector;
  const sensorZMm = paraxial.sensorZMm + detector.travelMm;
  const contexts = spectrum.map(s => reversed(s.context, paraxial.entrancePupilZMm));
  const radiusMm = iris.pupilRadiusMm * paraxial.stopToExitMag;
  const scalePx = paraxial.effectiveFocalLengthMm / pitchMm;
  const rays = side * side;
  const data = new Float32Array(4 * rayLayout.rows * fields * fields * rays);
  for (let node = 0; node < fields * fields; node++) {
    const px = (width - 1) * (node % fields) / (fields - 1) - centerXPx;
    const py = (height - 1) * Math.floor(node / fields) / (fields - 1) - centerYPx;
    for (let i = 0; i < rays; i++) {
      const column = i % side;
      const row = Math.floor(i / side);
      const band = i % spectrum.length;
      // source: Cook, Porter & Carpenter 1984. Assign the four detector quadrants once per 2×2 block of pupil samples.
      const sx = (px + (row % 2 - 0.5) / 2) * pitchMm;
      const sy = (py + (0.5 - column % 2) / 2) * pitchMm;
      const x = (2 * column + 1 - side) * radiusMm / side - sx;
      const y = (2 * row + 1 - side) * radiusMm / side - sy;
      const z = -exitDistanceMm;
      const sign = -Math.sign(z);
      const hit = traceOpticalPath(contexts[band]!, sx, sy, sensorZMm, x * sign, y * sign, z * sign);
      if (!hit.survived) continue;
      const cos2 = z * z / (x * x + y * y + z * z);
      const weight = hit.weight * irisPower(iris, hit.irisUMm, hit.irisVMm, 0) * cos2 * cos2;
      if (!weight) continue;
      const [red, green, blue] = spectrum[band]!.rgbWeight;
      // source: perspective projection of the outgoing straight ray at object vergence d, inverse metres.
      rayLayout.write({
        line: {
          infinityXPx: (scalePx * hit.dirX / hit.dirZ - px) * weight,
          infinityYPx: (scalePx * hit.dirY / hit.dirZ - py) * weight,
          xPxPerD: -scalePx * hit.sensorXMm * 1e-3 * weight,
          yPxPerD: -scalePx * hit.sensorYMm * 1e-3 * weight,
        },
        response: { red: red * weight, green: green * weight, blue: blue * weight, weight },
      }, data, (node * rays + i) * rayLayout.rows);
    }
  }
  return data;
}
