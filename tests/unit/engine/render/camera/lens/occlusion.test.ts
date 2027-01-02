import { picturePath } from '../../../../helpers/picture-path';
import { expect, it } from 'vitest';
import { ARCSEC_PER_RADIAN, DEFAULT_VISIBLE_BANDS } from '../../../../../../src/engine/render/camera/capture/input';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';
import shader from '../../../../../../src/engine/render/camera/shaders/bokeh.wgsl?raw';
import { blit, drawText, makeCanvas, resizeBilinear, writePng } from '../../film/png';
import { runDefocusNative } from '../wgsl-chain-run';
import { traceParaxialLens } from '../../../../../../src/engine/render/camera/lens/paraxial';
import { exposures, reference } from './reference';
import { screens } from './scene';

it('compares depth coverage and additive splats with light traced from the sensor', async () => {
  const lens = LENS_PRESCRIPTIONS['double-gauss-50']!;
  const width = 64;
  const height = 36;
  const focusDistanceM = 1.5;
  const pitchMm = 0.18;
  const pixelScaleArcsec = pitchMm * ARCSEC_PER_RADIAN / lens.nominalFocalLengthMm;
  const fNumber = 1.8;
  const settings = { width, height, stride: width, focusDistanceM, pixelScaleArcsec, fNumber,
    nearestDepthM: screens[0]!.depthM, bands: DEFAULT_VISIBLE_BANDS };
  const focalMm = traceParaxialLens(lens.surfaces).effectiveFocalLengthMm;
  const few = await reference(lens, fNumber, focusDistanceM, width, height, pitchMm, screens, 4);
  const sampled = screens.map(({ depthM, light }) => {
    const scale = -1000 * depthM * pitchMm / focalMm;
    const snap = (x: number, size: number) => (Math.floor(x / scale + size / 2) + 0.5 - size / 2) * scale;
    return { depthM, light: (x: number, y: number) => light(snap(x, width), snap(y, height)) };
  });
  const traces = await exposures(lens, fNumber, focusDistanceM, width, height, pitchMm, [screens, sampled], 12);
  const { rgb, passed } = traces[0]!;
  const quantized = new Float32Array(width * height * 4);
  const pinhole = new Float32Array(width * height * 4);
  const depths = new Float32Array(pinhole.length);
  const rear = new Float32Array(pinhole.length);
  const direct = new Float32Array(pinhole.length);
  const exact = new Float32Array(pinhole.length);
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++) exact[4 * i + c] = rgb[3 * i + c]! / passed[3 * i + c]!;
    for (let c = 0; c < 3; c++) quantized[4 * i + c] = traces[1]!.rgb[3 * i + c]! / passed[3 * i + c]!;
    for (let c = 0; c < 3; c++) direct[4 * i + c] = few.rgb[3 * i + c]! / few.passed[3 * i + c]!;
    for (const screen of screens) {
      const scale = -1000 * screen.depthM * pitchMm / focalMm;
      const x = (i % width + 0.5 - width / 2) * scale;
      const y = (Math.floor(i / width) + 0.5 - height / 2) * scale;
      const light = screen.light(x, y);
      if (light === undefined) continue;
      if (!depths[4 * i]) {
        pinhole.set([light, light, light], i * 4);
        depths[4 * i] = screen.depthM;
        continue;
      }
      rear.set([light, light, light, screen.depthM], i * 4);
      break;
    }
  }
  const additive = shader.replace('if (hit.rear) {', 'if (hit.rear || behind[hit.index].w > 0.0) {');
  expect(additive).not.toBe(shader);
  const render = (code: string) => runDefocusNative(pinhole, depths, { lens, settings, sources: [] }, 2, code, rear).image;
  const front = runDefocusNative(pinhole, depths, { lens, settings, sources: [] }, 2).image;
  const layered = render(shader);
  const sum = render(additive);
  const error = (image: Float32Array) => image.reduce((e, v, i) => e + (i % 4 === 3 ? 0 : Math.abs(v - exact[i]!)), 0)
    / exact.reduce((a, b) => a + b, 0);
  const x = Math.floor(width / 2 - 0.04 * focalMm / pitchMm);
  const y = Math.floor(height / 2 + 0.005 * focalMm / pitchMm);
  const lamp = (image: Float32Array) => {
    let green = 0;
    for (let j = y - 3; j <= y + 3; j++) {
      for (let i = x - 3; i <= x + 3; i++) green += image[(j * width + i) * 4 + 1]!;
    }
    return green;
  };
  if (process.env.LENS_CHECK) {
    const sheet = makeCanvas(1650, 710);
    const labels = ['SENSOR RAYS', 'PINHOLE', 'FEW RAYS', 'FRONT ONLY', 'LAYERED', 'FAULT  ALWAYS REAR'];
    for (const [index, data] of [exact, pinhole, direct, front, layered, sum].entries()) {
      const panel = makeCanvas(width, height);
      for (let i = 0; i < panel.rgb.length; i++) {
        const radiance = data[4 * Math.floor(i / 3) + i % 3]!;
        panel.rgb[i] = 255 * Math.sqrt(radiance / (1 + radiance));
      }
      const x = 14 + (index % 3) * 550;
      const y = 8 + Math.floor(index / 3) * 355;
      drawText(sheet, labels[index]!, x, y, 3);
      blit(sheet, resizeBilinear(panel, 512, 288), x, y + 32);
    }
    const path = picturePath('CHECK-occlusion.png');
    if (path) writePng(path, sheet);
    console.log({ front: error(front), layered: error(layered), additive: error(sum), direct: error(direct),
      quantized: error(quantized), queriesPerPixel: few.queries / (width * height),
      lamp: [exact, front, layered, direct, quantized].map(lamp) });
  }
  expect(Math.abs(lamp(layered) - lamp(exact))).toBeLessThan(Math.abs(lamp(front) - lamp(exact)));
  expect(error(layered)).toBeLessThan(error(sum));
  expect(error(layered)).toBeLessThan(error(front));
  // source: single detector centre per pupil sample, same glass and test screens, RGB L1 0.394247
  expect(error(layered)).toBeLessThan(0.394247);
}, 180000);
