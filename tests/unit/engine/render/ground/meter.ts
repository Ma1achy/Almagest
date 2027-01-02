import { neutral, record } from '../../../../../src/engine/render/picture/camera';
import { Radiance } from '../../../../../src/engine/render/picture/target';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { expect } from 'vitest';

export function meterContact(data: Float32Array, width: number, height: number, fovDeg: number) {
  const focalPx = width / (2 * Math.tan(fovDeg * Math.PI / 360));
  const scene = new Radiance({ width, height, focalPx }, visibleBands);
  for (let i = 0; i < width * height; i++) scene.radianceWm2Sr.set(data.subarray(i * 12, i * 12 + 3), 3 * i);
  const screen = record(scene, neutral, { gain: 1 });
  if (!screen.ok) return expect.fail(JSON.stringify(screen.error));
  const { rgba, exposure } = screen.value;
  const clipped = rgba.reduce((sum, v, i) => sum + Number(i % 4 !== 3 && v === 255), 0);
  console.log({ referenceWm2Sr: exposure.referenceWm2Sr, clipped, channels: width * height * 3 });
  expect(exposure.referenceWm2Sr).toBeGreaterThan(0);
  expect(clipped).toBe(0);
  return rgba;
}
