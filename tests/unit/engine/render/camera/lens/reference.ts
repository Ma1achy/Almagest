import { lensOpening, irisPower } from '../../../../../../src/engine/render/camera/lens/opening';
import { focusedSensorZMm } from '../../../../../../src/engine/render/camera/lens/paraxial';
import type { LensPrescription } from '../../../../../../src/engine/render/camera/lens/prescription';
import { reversed } from '../../../../../../src/engine/render/camera/lens/reverse';
import { traceOpticalPath } from '../../../../../../src/engine/render/camera/lens/raytrace';
import { surfaceNormalAt, surfaceSagZ } from '../../../../../../src/engine/render/camera/lens/surface';

export interface Screen {
  readonly depthM: number;
  readonly light: (xMm: number, yMm: number) => number | undefined;
}

export async function reference(
  lens: LensPrescription, fNumber: number, focusM: number, width: number, height: number,
  pitchMm: number, scene: readonly Screen[], side: number,
) {
  return (await exposures(lens, fNumber, focusM, width, height, pitchMm, [scene], side))[0]!;
}

export async function exposures(
  lens: LensPrescription, fNumber: number, focusM: number, width: number, height: number,
  pitchMm: number, scenes: readonly (readonly Screen[])[], side: number,
) {
  const { paraxial, iris, spectrum } = lensOpening(lens, fNumber);
  const sensorZMm = focusedSensorZMm(lens.surfaces, paraxial, focusM);
  const rear = lens.surfaces.at(-1)!;
  const rearZMm = paraxial.surfaceZMm.at(-1)!;
  const rays = spectrum.map(sample => ({ ...sample, context: reversed(sample.context, paraxial.entrancePupilZMm) }));
  const outputs = scenes.map(scene => ({
    scene, queries: 0, rgb: new Float32Array(width * height * 3), passed: new Float32Array(width * height * 3),
  }));
  const stepMm = 2 * rear.semiDiameterMm / side;
  const samplesAcross = 2;
  for (let j = 0; j < side; j++) {
    await new Promise<void>(resolve => setImmediate(resolve));
    for (let i = 0; i < side; i++) {
      const x = (i + 0.5 - side / 2) * stepMm;
      const y = (j + 0.5 - side / 2) * stepMm;
      if (x * x + y * y > rear.semiDiameterMm ** 2) continue;
      // source: Cook, Porter and Carpenter, Distributed Ray Tracing, stratified pixel and aperture samples
      const z = rearZMm + surfaceSagZ(x * x + y * y, rear) - sensorZMm;
      const n = surfaceNormalAt(x, y, rear);
      for (let cell = 0; cell < samplesAcross ** 2; cell++) {
        const u = (cell % samplesAcross + 0.5) / samplesAcross;
        const v = (Math.floor(cell / samplesAcross) + 0.5) / samplesAcross;
        for (let py = 0; py < height; py++) {
          for (let px = 0; px < width; px++) {
            const sx = (px + u - width / 2) * pitchMm;
            const sy = (py + v - height / 2) * pitchMm;
            const dx = x - sx;
            const dy = y - sy;
            // source: radiometry, projected solid angle cos(sensor) cos(rear) dA / range²
            const projected = Math.abs(z * (dx * n.x + dy * n.y + z * n.z)) / n.z;
            const solidAngle = projected * stepMm ** 2 / (dx * dx + dy * dy + z * z) ** 2;
            for (const { context, rgbWeight } of rays) {
              const hit = traceOpticalPath(context, sx, sy, sensorZMm, dx, dy, z);
              const power = (hit.weight * irisPower(iris, hit.irisUMm, hit.irisVMm, 0));
              if (!power) continue;
              for (const output of outputs) {
                output.queries++;
                const { rgb, passed, scene } = output;
                let light = 0;
                for (const screen of scene) {
                  const travel = -1000 * screen.depthM / hit.dirZ;
                  const value = screen.light(hit.sensorXMm + travel * hit.dirX, hit.sensorYMm + travel * hit.dirY);
                  if (value !== undefined) {
                    light = value;
                    break;
                  }
                }
                for (let c = 0; c < 3; c++) {
                  const k = (py * width + px) * 3 + c;
                  const weight = solidAngle * power * rgbWeight[c]! / (samplesAcross ** 2);
                  passed[k]! += weight;
                  rgb[k]! += light * weight;
                }
              }
            }
          }
        }
      }
    }
  }
  return outputs;
}
