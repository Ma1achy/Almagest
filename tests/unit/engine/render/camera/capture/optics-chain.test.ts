import { describe, expect, it } from 'vitest';
import { applyApertureStarburst } from '../../../../../../src/engine/render/camera/capture/diffraction';
import {
  applyTelescopeDiffraction,
} from '../../../../../../src/engine/render/camera/telescope/optics/apply';
import { applyLensFlare, surfaceCoatingReflectance, traceLensGhosts } from '../../../../../../src/engine/render/camera/capture/flare';
import { applyFlashIllumination } from '../../../../../../src/engine/render/camera/capture/flash';
import {
  aperturePupilWeight,
  applyFocusBlur,
  depthOfFieldRangeM,
  focusBreathingScale,
  signedCircleOfConfusionMm,
} from '../../../../../../src/engine/render/camera/capture/focus';
import { DEFAULT_VISIBLE_BANDS } from '../../../../../../src/engine/render/camera/capture/input';
import { applyMotionBlur } from '../../../../../../src/engine/render/camera/capture/motion';
import {
  LENS_DESIGNS,
  instrumentFromCameraPreset,
} from '../../../../../../src/engine/render/camera/capture/presets';

function pointImage(width: number, height: number, x: number, y: number, flux = 100) {
  const radiance = new Float32Array(width * height * 3);
  const base = (y * width + x) * 3;
  radiance[base] = flux;
  radiance[base + 1] = flux;
  radiance[base + 2] = flux;
  return radiance;
}

describe('thin-lens focus, bokeh shapes, breathing, diffraction, flare, flash and motion', () => {
  it('follows the thin-lens CoC, hyperfocal, DoF and breathing laws and swaps sharpness from near to far', () => {
    const lens = LENS_DESIGNS['double-gauss-50']!;
    expect(signedCircleOfConfusionMm(2, 2, 50, 1.8)).toBeCloseTo(0, 9);
    expect(signedCircleOfConfusionMm(1, 2, 50, 1.8)).toBeLessThan(0);
    expect(signedCircleOfConfusionMm(10, 2, 50, 1.8)).toBeGreaterThan(0);
    const dof = depthOfFieldRangeM(5, 50, 2.0, 0.03);
    expect(dof.hyperfocalM).toBeCloseTo(0.05 + (0.05 * 50) / (2 * 0.03), 4);
    expect(dof.nearM).toBeLessThan(5);
    expect(dof.farM).toBeGreaterThan(5);

    expect(focusBreathingScale(Infinity, 50, 1)).toBe(1);
    expect(focusBreathingScale(0.5, 50, 1)).toBeCloseTo(1 + 0.05 / 0.45, 6);
    expect(focusBreathingScale(0.5, 50, 0)).toBe(1);

    const width = 32, height = 16;
    const radiance = new Float32Array(width * height * 3);
    const depthM = new Float32Array(width * height).fill(100);
    const nearX = 8, farX = 24, midY = 8;
    radiance[(midY * width + nearX) * 3 + 0] = 100;
    depthM[midY * width + nearX] = 1.5;
    radiance[(midY * width + farX) * 3 + 2] = 100;
    depthM[midY * width + farX] = 100;

    const pixelScaleArcsec = 90;
    const nearFocus = applyFocusBlur(radiance, depthM, width, height, 3, pixelScaleArcsec, lens, { focusDistanceM: 1.5, fNumber: 1.8, enableBreathing: false }, 1.8);
    const farFocus = applyFocusBlur(radiance, depthM, width, height, 3, pixelScaleArcsec, lens, { focusDistanceM: 100, fNumber: 1.8, enableBreathing: false }, 1.8);

    const nearPeakAtNear = nearFocus.radiance[(midY * width + nearX) * 3 + 0]!;
    const farPeakAtNear = nearFocus.radiance[(midY * width + farX) * 3 + 2]!;
    const nearPeakAtFar = farFocus.radiance[(midY * width + nearX) * 3 + 0]!;
    const farPeakAtFar = farFocus.radiance[(midY * width + farX) * 3 + 2]!;

    expect(nearPeakAtNear).toBeGreaterThan(farPeakAtNear * 2);
    expect(farPeakAtFar).toBeGreaterThan(nearPeakAtFar * 2);
  });

  it('shapes bokeh by polygon blades, central obstruction, off-axis cat-eye and Petzval swirl', () => {
    const gauss = LENS_DESIGNS['double-gauss-50']!;
    const petzval = LENS_DESIGNS['petzval-85']!;
    expect(aperturePupilWeight(0, 0, 0, 0, gauss, 2.0, 0.35)).toBe(0);
    expect(aperturePupilWeight(0.6, 0, 0, 0, gauss, 2.0, 0.35)).toBeGreaterThan(0);

    const edgeAngle = Math.PI / 5;
    const wideOpenEdge = aperturePupilWeight(0.92 * Math.cos(edgeAngle), 0.92 * Math.sin(edgeAngle), 0, 0, gauss, 1.8);
    const stoppedDownEdge = aperturePupilWeight(0.92 * Math.cos(edgeAngle), 0.92 * Math.sin(edgeAngle), 0, 0, gauss, 8.0);
    const stoppedDownVertex = aperturePupilWeight(0.92, 0, 0, 0, gauss, 8.0);
    expect(wideOpenEdge).toBeGreaterThan(0);
    expect(stoppedDownEdge).toBe(0);
    expect(stoppedDownVertex).toBeGreaterThan(0);

    const onAxis = aperturePupilWeight(0.85, 0, 0, 0, petzval, 1.8);
    const offAxisCatEye = aperturePupilWeight(0.85, 0, -0.95, 0, petzval, 1.8);
    expect(onAxis).toBeGreaterThan(0);
    expect(offAxisCatEye).toBe(0);

    const radialPoint = aperturePupilWeight(0.7, 0, 0.9, 0, petzval, 1.8);
    const tangentialPoint = aperturePupilWeight(0, 0.7, 0.9, 0, petzval, 1.8);
    expect(tangentialPoint).toBeGreaterThan(radialPoint);
  });

  it('keeps spikes, starburst and flare strictly separate with zero artefacts on an ideal lens', () => {
    const width = 33, height = 33;
    const star = pointImage(width, height, 16, 16, 500);
    const offAxisStar = pointImage(width, height, 23, 22, 500);
    const ideal = LENS_DESIGNS.ideal!;

    const idealSpikes = applyTelescopeDiffraction(star, width, height, DEFAULT_VISIBLE_BANDS, 0.05, undefined);
    expect(idealSpikes.spikeEnergy).toBe(0);
    const idealStarburst = applyApertureStarburst(star, width, height, DEFAULT_VISIBLE_BANDS, ideal, 11);
    expect(idealStarburst.starburstEnergy).toBe(0);
    const idealFlare = applyLensFlare(offAxisStar, width, height, DEFAULT_VISIBLE_BANDS, ideal, 2.8, 1);
    expect(idealFlare.ghostCount).toBe(0);
    expect(idealFlare.ghostEnergy).toBe(0);
    expect(idealFlare.veilingEnergy).toBe(0);
    expect(idealFlare.defectEnergy).toBe(0);

    const hst = instrumentFromCameraPreset('hst_acs');
    const jwst = instrumentFromCameraPreset('jwst_nircam');
    const hstOut = applyTelescopeDiffraction(star, width, height, DEFAULT_VISIBLE_BANDS, 0.05, hst.pupil);
    const jwstOut = applyTelescopeDiffraction(star, width, height, DEFAULT_VISIBLE_BANDS, 0.031, jwst.pupil);
    expect(hstOut.spikeEnergy).toBeGreaterThan(0);
    expect(jwstOut.spikeEnergy).toBeGreaterThan(0);

    const gauss = LENS_DESIGNS['double-gauss-50']!;
    const wideOpenBurst = applyApertureStarburst(star, width, height, DEFAULT_VISIBLE_BANDS, gauss, 1.8);
    const stoppedBurst = applyApertureStarburst(star, width, height, DEFAULT_VISIBLE_BANDS, gauss, 11);
    expect(wideOpenBurst.starburstEnergy).toBe(0);
    expect(stoppedBurst.starburstEnergy).toBeGreaterThan(0);
    let redWing = 0, blueWing = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (Math.hypot(x - 16, y - 16) < 7) continue;
        redWing += stoppedBurst.radiance[(y * width + x) * 3 + 0]!;
        blueWing += stoppedBurst.radiance[(y * width + x) * 3 + 2]!;
      }
    }
    expect(redWing).toBeGreaterThan(blueWing);

    expect(surfaceCoatingReflectance('ideal', 1.6, 550)).toBe(0);
    expect(surfaceCoatingReflectance('uncoated', 1.6, 550)).toBeGreaterThan(surfaceCoatingReflectance('single-mgf2', 1.6, 550));
    expect(surfaceCoatingReflectance('single-mgf2', 1.6, 450)).toBeGreaterThan(surfaceCoatingReflectance('single-mgf2', 1.6, 550));
    expect(surfaceCoatingReflectance('single-mgf2', 1.6, 550)).toBeGreaterThan(surfaceCoatingReflectance('multi-coat', 1.6, 550));

    expect(traceLensGhosts(gauss, 2.8, DEFAULT_VISIBLE_BANDS).length).toBeGreaterThan(0);
    const cleanFlare = applyLensFlare(offAxisStar, width, height, DEFAULT_VISIBLE_BANDS, gauss, 2.8, 11);
    const dirtyFlare = applyLensFlare(offAxisStar, width, height, DEFAULT_VISIBLE_BANDS, { ...gauss, condition: { dirt: 0.6, scratches: 0.5, dustSeed: 9 } }, 2.8, 11);
    expect(cleanFlare.ghostEnergy).toBeGreaterThan(0);
    expect(cleanFlare.defectEnergy).toBe(0);
    expect(dirtyFlare.defectEnergy).toBeGreaterThan(0);
  });

  it('applies inverse-square flash only to finite depths and blurs moving pixels over exposure time', () => {
    const width = 16, height = 8;
    const radiance = new Float32Array(width * height * 3);
    const depthM = new Float32Array(width * height).fill(Infinity);
    depthM[4 * width + 4] = 2;
    depthM[4 * width + 8] = 4;
    const flash = { enabled: true, guideNumberM: 20, power: 1, kelvin: 5500, beamHalfAngleDeg: 45, bounce: 0 };
    const lit = applyFlashIllumination(radiance, depthM, null, width, height, DEFAULT_VISIBLE_BANDS, 60, flash, 1 / 60);
    const at2m = lit.radiance[(4 * width + 4) * 3 + 1]!;
    const at4m = lit.radiance[(4 * width + 8) * 3 + 1]!;
    const atSky = lit.radiance[1]!;
    expect(at2m).toBeGreaterThan(0);
    expect(atSky).toBe(0);
    expect(at2m / at4m).toBeCloseTo(4, 1);

    const moved = pointImage(16, 16, 8, 8, 100);
    const motionPx = new Float32Array(16 * 16 * 2);
    for (let i = 0; i < 16 * 16; i++) motionPx[i * 2] = 6;
    const trail = applyMotionBlur(moved, motionPx, 16, 16, 3, 1, 1, { kind: 'space' });
    expect(trail.maxTrailPx).toBeCloseTo(6, 5);
    expect(trail.radiance[(8 * 16 + 8) * 3]!).toBeLessThan(100);
    expect(trail.radiance[(8 * 16 + 10) * 3]!).toBeGreaterThan(0);
  });
});
