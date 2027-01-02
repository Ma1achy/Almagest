import { expect, it } from 'vitest';
import { ARCSEC_PER_RADIAN, DEFAULT_VISIBLE_BANDS } from '../../../../../../src/engine/render/camera/capture/input';
import { focusedSensorZMm, traceParaxialLens } from '../../../../../../src/engine/render/camera/lens/paraxial';
import { fieldMapper } from '../../../../../../src/engine/render/camera/lens/ray-map';
import { lensOpening } from '../../../../../../src/engine/render/camera/lens/opening';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';
import { runDefocusNative } from '../wgsl-chain-run';

it.runIf(process.env.LENS_CHECK)('holds lamp power and limits movement by the outgoing cone through 24 focus settings', async () => {
  const lens = LENS_PRESCRIPTIONS['double-gauss-50']!;
  const fNumber = 1.8;
  const p = traceParaxialLens(lens.surfaces);
  const rays = fieldMapper(lensOpening(lens, fNumber), 1, 32)(0, 0);
  const slope = Math.max(...rays.flatMap(b => Array.from(b.slopeX, (x, i) => Math.hypot(x, b.slopeY[i]!))));
  const width = 81;
  const height = 65;
  const pitchMm = 0.10;
  const pixelScaleArcsec = pitchMm * ARCSEC_PER_RADIAN / lens.nominalFocalLengthMm;
  const input = new Float32Array(4 * width * height);
  input.set([1, 1, 1], 2 * (width * height - 1));
  const depth = new Float32Array(input.length).fill(1);
  let previous: { sensorZMm: number; rmsPx: number } | undefined;
  for (let i = 1; i <= 24; i++) {
    const focusDistanceM = 10 / i;
    const settings = { width, height, stride: width, focusDistanceM, fNumber, pixelScaleArcsec, bands: DEFAULT_VISIBLE_BANDS };
    const sources = [{ xPx: 40, yPx: 32, depthM: 1, fluxRgb: [1, 1, 1] as const }];
    const output = runDefocusNative(input, depth, { lens, settings, sources }, 2).image;
    const sensorZMm = focusedSensorZMm(lens.surfaces, p, focusDistanceM);
    let total = 0;
    let moment = 0;
    for (let k = 0; k < width * height; k++) {
      const x = k % width - (width - 1) / 2;
      const y = Math.floor(k / width) - (height - 1) / 2;
      const flux = output[k * 4 + 1]!;
      total += flux;
      moment += flux * (x * x + y * y);
    }
    const rmsPx = Math.sqrt(moment / total);
    const changePx = previous ? Math.abs(rmsPx - previous.rmsPx) : 0;
    const travelPx = previous ? Math.abs(sensorZMm - previous.sensorZMm) * slope / pitchMm : 0;
    console.log(JSON.stringify({ focusDistanceM, total, rmsPx, changePx, travelPx }));
    expect(Math.abs(total - 1)).toBeLessThan(0.01);
    expect(changePx).toBeLessThanOrEqual(travelPx + 0.5);
    previous = { sensorZMm, rmsPx };
    await new Promise<void>(resolve => setImmediate(resolve));
  }
});
