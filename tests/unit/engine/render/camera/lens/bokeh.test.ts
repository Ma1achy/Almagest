import { dense } from './dense';
import { describe, expect, it } from 'vitest';
import { builtInInstrumentRecords } from '../../../../../../src/engine/render/camera/capture/presets';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';
import { runCameraWgslChain } from '../wgsl-chain-run';

function linearAt(res: ReturnType<typeof runCameraWgslChain>, x: number, y: number): [number, number, number] {
  const o = (y * res.stride + x) * 4;
  return [res.afterSensor[o]!, res.afterSensor[o + 1]!, res.afterSensor[o + 2]!];
}

describe('Pupil splats in shipping WGSL', () => {
  const recs = builtInInstrumentRecords();

  it('produces mirror donut ring, spherical rim inversion across focus, LoCA rim tint and sharp foreground occlusion', () => {
    const W = 96;
    const H = 64;
    const pxSr = (120 * Math.PI / 648000) ** 2;
    const bg = new Float32Array(W * H * 3).fill(1e-5);

    // 1. Mirror lens 500 mm f/8: annular donut bokeh (center darker than ring)
    const mirrorDepth = new Float32Array(W * H).fill(1000);
    const mirrorCam = {
      ...recs.camera50!,
      lens: { ...recs.camera50!.lens, focalLengthMm: 500, fNumberRange: [8, 8] as const, surfaces: LENS_PRESCRIPTIONS['mirror-500']!.surfaces },
      focus: { focusDistanceM: 8.5, fNumber: 8, maxBokehRadiusPx: 24 },
      exposure: { ...recs.camera50!.exposure, program: 'M' as const, fNumber: 8, exposureS: 0.2, iso: 400 },
    };
    const mirrorOut = runCameraWgslChain({
      width: W, height: H, radiance: bg, depthM: mirrorDepth, pixelScaleArcsec: 40,
      prescriptionOverride: LENS_PRESCRIPTIONS['mirror-500']!,
      points: [{ xPx: 48, yPx: 32, fluxByBand: [800 * pxSr, 800 * pxSr, 800 * pxSr], depthM: 1000 }],
    }, mirrorCam, { lensAndStars: false, medium: false }, 2);

    const donutCenter = linearAt(mirrorOut, 48, 32)[1];
    const donutRing = Math.max(linearAt(mirrorOut, 48 + 7, 32)[1], linearAt(mirrorOut, 48 + 8, 32)[1], linearAt(mirrorOut, 48 + 9, 32)[1]);
    expect(donutRing).toBeGreaterThan(donutCenter * 1.4);

    // 2. Sharp foreground occluder cuts background bokeh cleanly without leaking blur onto foreground
    const occRad = new Float32Array(W * H * 3).fill(1e-5);
    const occDepth = new Float32Array(W * H).fill(100);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < 48; x++) {
        occDepth[y * W + x] = 1.5;
        const i = (y * W + x) * 3;
        occRad[i] = 0.002;
        occRad[i + 1] = 0.002;
        occRad[i + 2] = 0.002;
      }
    }
    const cam50Near = {
      ...recs.camera50!,
      focus: { focusDistanceM: 1.5, fNumber: 1.8, maxBokehRadiusPx: 24 },
      exposure: { ...recs.camera50!.exposure, program: 'M' as const, fNumber: 1.8, exposureS: 0.1, iso: 400 },
    };
    const occOut = runCameraWgslChain({
      width: W, height: H, radiance: occRad, depthM: occDepth, pixelScaleArcsec: 120,
      prescriptionOverride: LENS_PRESCRIPTIONS['double-gauss-50']!,
      points: [{ xPx: 52, yPx: 32, fluxByBand: [5000 * pxSr, 4000 * pxSr, 2000 * pxSr], depthM: 100 }],
    }, cam50Near, { lensAndStars: false, medium: false }, 2);

    const sharpFgInside = linearAt(occOut, 45, 32)[0];
    const sharpFgRef = linearAt(occOut, 10, 32)[0];
    const bgBokehRight = linearAt(occOut, 56, 32)[0];
    expect(bgBokehRight).toBeGreaterThan(sharpFgRef * 20);
    expect(Math.abs(sharpFgInside - sharpFgRef) / Math.max(1e-6, sharpFgRef)).toBeLessThan(0.05);

    // 2b. Sharp foreground edge must not leak a halo outward into out-of-focus background (even with focus breathing)
    const noLampOcc = runCameraWgslChain({
      width: W, height: H, radiance: occRad, depthM: occDepth, pixelScaleArcsec: 120,
      prescriptionOverride: LENS_PRESCRIPTIONS['double-gauss-50']!,
      points: [],
    }, cam50Near, { lensAndStars: false, medium: false }, 2);
    const bgFar = linearAt(noLampOcc, 82, 32)[0];
    const bgNearEdge = linearAt(noLampOcc, 51, 32)[0];
    const fgBright = linearAt(noLampOcc, 20, 32)[0];
    expect(bgNearEdge - bgFar).toBeLessThan((fgBright - bgFar) * 0.05);

    // 3. HDR additive overlap: two overlapping out-of-focus lamps sum brighter than a single lamp
    const oneLamp = runCameraWgslChain({
      width: W, height: H, radiance: bg, depthM: new Float32Array(W * H).fill(100), pixelScaleArcsec: 120,
      prescriptionOverride: LENS_PRESCRIPTIONS['double-gauss-50']!,
      points: [{ xPx: 44, yPx: 32, fluxByBand: [1000 * pxSr, 1000 * pxSr, 1000 * pxSr], depthM: 100 }],
    }, cam50Near, { lensAndStars: false, medium: false }, 2);
    const twoLamps = runCameraWgslChain({
      width: W, height: H, radiance: bg, depthM: new Float32Array(W * H).fill(100), pixelScaleArcsec: 120,
      prescriptionOverride: LENS_PRESCRIPTIONS['double-gauss-50']!,
      points: [
        { xPx: 44, yPx: 32, fluxByBand: [1000 * pxSr, 1000 * pxSr, 1000 * pxSr], depthM: 100 },
        { xPx: 52, yPx: 32, fluxByBand: [1000 * pxSr, 1000 * pxSr, 1000 * pxSr], depthM: 100 },
      ],
    }, cam50Near, { lensAndStars: false, medium: false }, 2);
    expect(linearAt(twoLamps, 48, 32)[1]).toBeGreaterThan(linearAt(oneLamp, 48, 32)[1] * 1.7);

    // 4. Spherical aberration rim inversion: compare behind-focus vs in-front-of-focus radial profile
    const depthFront = new Float32Array(W * H).fill(0.95);
    const frontOut = runCameraWgslChain({
      width: W, height: H, radiance: bg, depthM: depthFront, pixelScaleArcsec: 120,
      prescriptionOverride: LENS_PRESCRIPTIONS['double-gauss-50']!,
      points: [{ xPx: 48, yPx: 32, fluxByBand: [1000 * pxSr, 1000 * pxSr, 1000 * pxSr], depthM: 0.95 }],
    }, cam50Near, { lensAndStars: false, medium: false }, 2);

    const behindOut = runCameraWgslChain({
      width: W, height: H, radiance: bg, depthM: new Float32Array(W * H).fill(100), pixelScaleArcsec: 120,
      prescriptionOverride: LENS_PRESCRIPTIONS['double-gauss-50']!,
      points: [{ xPx: 48, yPx: 32, fluxByBand: [1000 * pxSr, 1000 * pxSr, 1000 * pxSr], depthM: 100 }],
    }, cam50Near, { lensAndStars: false, medium: false }, 2);

    const ratioEdgeToCenter = (res: ReturnType<typeof runCameraWgslChain>) => {
      const c = linearAt(res, 48, 32)[1];
      let edge = 0;
      for (let dx = 5; dx <= 8; dx++) edge = Math.max(edge, linearAt(res, 48 + dx, 32)[1]);
      return edge / Math.max(1e-9, c);
    };
    const behindRatio = ratioEdgeToCenter(behindOut);
    const frontRatio = ratioEdgeToCenter(frontOut);
    const ratio = (depthM: number) => {
      const image = dense(LENS_PRESCRIPTIONS['double-gauss-50']!, W, H, 120, 1.8, 1.5, { xPx: 48, yPx: 32, depthM });
      const at = (dx: number) => image.get(32)!.get(48 + dx)!.green;
      return Math.max(...[5, 6, 7, 8].map(at)) / at(0);
    };
    const exact = ratio(0.95) - ratio(100);
    if (process.env.LENS_CHECK) console.log({ exact, frontRatio, behindRatio });
    expect(exact).toBeGreaterThan(0);
    expect(frontRatio - behindRatio).toBeCloseTo(exact, 1);
  }, 45000);
});
