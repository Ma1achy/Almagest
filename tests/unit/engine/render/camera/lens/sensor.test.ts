import { picturePath } from '../../../../helpers/picture-path';
import { expect, it } from 'vitest';
import { ARCSEC_PER_RADIAN, DEFAULT_VISIBLE_BANDS } from '../../../../../../src/engine/render/camera/capture/input';
import { traceParaxialLens } from '../../../../../../src/engine/render/camera/lens/paraxial';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';
import { blit, drawText, makeCanvas, resizeBilinear, writePng } from '../../film/png';
import { runDefocusNative } from '../wgsl-chain-run';
import { lamps, lenses } from './bench';
import { exposures } from './reference';

const width = 49;
const height = 33;
const points = lamps.map(f => ({ x: f * (width - 1) / 2, y: f * (height - 1) / 2 }));
const center = (width * height - 1) / 2;
const input = new Float32Array(width * height * 4);
for (const { x, y } of points) input.set([1, 1, 1], 4 * (center + x + width * y));

for (const [id, focusDistanceM] of lenses) {
  const lens = LENS_PRESCRIPTIONS[id]!;
  const [wide, limit] = lens.fNumberRange;
  for (const fNumber of new Set([wide, Math.min(2 * wide, limit)])) {
    it.runIf(process.env.LENS_SENSOR)(`traces the whole sensor backwards through ${id} f/${fNumber}`, async () => {
      const pitchMm = lens.sensorWidthMm / (width - 1);
      const pixelScaleArcsec = pitchMm * ARCSEC_PER_RADIAN / lens.nominalFocalLengthMm;
      const p = traceParaxialLens(lens.surfaces);
      const settings = { width, height, stride: width, focusDistanceM, fNumber, pixelScaleArcsec, bands: DEFAULT_VISIBLE_BANDS };
      const scenes = [focusDistanceM * 0.6, focusDistanceM * 10].map(depthM => {
        const scale = -1000 * depthM * pitchMm / p.effectiveFocalLengthMm;
        return [{ depthM, light: (x: number, y: number) =>
          Number(points.some(point => Math.abs(point.x - x / scale) <= 0.5 && Math.abs(point.y - y / scale) <= 0.5)) }];
      });
      // source: projected stop diameter scales inversely with f-number
      const rearSamplesAcross = Math.round(12 * fNumber / wide);
      const sensor = await exposures(lens, fNumber, focusDistanceM, width, height, pitchMm, scenes, rearSamplesAcross);
      const sheet = makeCanvas(1050, 780);
      drawText(sheet, 'CHECK   ' + id.toUpperCase() + '   F' + fNumber + '    SENSOR RAYS             WGSL', 8, 8, 2);
      for (const [j, { rgb, passed, scene }] of sensor.entries()) {
        const depthM = scene[0]!.depthM;
        const sources = points.map(({ x, y }) => ({
          xPx: x + (width - 1) / 2, yPx: y + (height - 1) / 2, depthM, fluxRgb: [1, 1, 1] as const,
        }));
        const quick = runDefocusNative(input, new Float32Array(input.length).fill(depthM), { lens, settings, sources }, 2).image;
        const panels = [makeCanvas(width, height), makeCanvas(width, height)];
        const difference = points.map(() => 0);
        const energy = points.map(() => 0);
        let transmitted = 0;
        for (let i = 0; i < width * height; i++) {
          const x = i % width - (width - 1) / 2;
          const y = Math.floor(i / width) - (height - 1) / 2;
          const distances = points.map(point => (point.x - x) ** 2 + (point.y - y) ** 2);
          const n = distances.indexOf(Math.min(...distances));
          for (let c = 0; c < 3; c++) {
            const k = i * 3 + c;
            const visible = passed[k]!;
            const flux = quick[i * 4 + c]! * visible;
            energy[n]! += rgb[k]!;
            difference[n]! += Math.abs(flux - rgb[k]!);
            transmitted += visible;
          }
        }
        const errors = energy.map((power, i) => difference[i]! / power);
        console.log(JSON.stringify({ id, focusDistanceM, fNumber, depthM, rearSamplesAcross, errors, energy }));
        const y = 38 + 370 * j;
        drawText(sheet, depthM.toFixed(2) + 'M   L1 PERCENT   ' + errors.map(e => Math.round(e * 100)).join('   '), 8, y);
        for (const [column, panel] of panels.entries()) {
          for (let k = 0; k < rgb.length; k++) {
            const value = column === 0 ? rgb[k]! : quick[4 * Math.floor(k / 3) + k % 3]! * passed[k]!;
            panel.rgb[k] = Math.min(255, 255 * Math.sqrt(value * rgb.length / transmitted));
          }
          blit(sheet, resizeBilinear(panel, width * 10, height * 10), 10 + 525 * column, y + 24);
        }
        expect(errors.every(Number.isFinite)).toBe(true);
      }
      const path = picturePath('CHECK-sensor-' + id + '-' + fNumber + '.png');
      if (path) writePng(path, sheet);
    });
  }
}

it.runIf(process.env.LENS_REFINEMENT)('measures the rear quadrature error for the central mirror lamp at the original pitch', async () => {
  const lens = LENS_PRESCRIPTIONS['mirror-500']!;
  const pitchMm = lens.sensorWidthMm / (width - 1);
  const depthM = 140;
  const focusDistanceM = 14;
  const fNumber = 8;
  const scale = 1000 * depthM * pitchMm / traceParaxialLens(lens.surfaces).effectiveFocalLengthMm;
  const light = (x: number, y: number) => Number(Math.max(Math.abs(x), Math.abs(y)) <= scale / 2);
  const size = 9;
  const pixelScaleArcsec = pitchMm * ARCSEC_PER_RADIAN / lens.nominalFocalLengthMm;
  const settings = { width: size, height: size, stride: size, pixelScaleArcsec, fNumber, focusDistanceM, bands: DEFAULT_VISIBLE_BANDS };
  const plane = new Float32Array(size * size * 4);
  plane.set([1, 1, 1], (size * size - 1) * 2);
  const points = [{ xPx: 4, yPx: 4, depthM, fluxRgb: [1, 1, 1] as const }];
  const [point, square] = [points, []].map(sources =>
    runDefocusNative(plane, new Float32Array(plane.length).fill(depthM), { lens, settings, sources }, 2).image);
  let previous: Float32Array | undefined;
  for (const side of [12, 17, 24, 34, 48]) {
    const [image] = await exposures(lens, fNumber, focusDistanceM, size, size, pitchMm, [[{ depthM, light }]], side);
    const { rgb, passed } = image!;
    const energy = rgb.reduce((a, b) => a + b, 0);
    const error = (data: Float32Array) => rgb.reduce((sum, v, i) =>
      sum + Math.abs(v - data[4 * Math.floor(i / 3) + i % 3]! * passed[i]!), 0) / energy;
    const step = previous ? rgb.reduce((sum, v, i) => sum + Math.abs(v - previous![i]!), 0) / energy : undefined;
    console.log(JSON.stringify({ side, step, energy, point: error(point!), square: error(square!) }));
    expect(energy).toBeGreaterThan(0);
    expect(rgb.every(Number.isFinite)).toBe(true);
    previous = rgb;
    if (step !== undefined && step < 0.01) break;
  }
}, 300000);
