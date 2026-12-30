import { describe, expect, it } from 'vitest';
import { DEFAULT_VISIBLE_BANDS } from '../../../../../../src/engine/render/camera/capture/input';
import { builtInInstrumentRecords } from '../../../../../../src/engine/render/camera/capture/presets';
import { buildLensFlareAtlas } from '../../../../../../src/engine/render/camera/lens/ghost-trace';
import { irisRim } from '../../../../../../src/engine/render/camera/lens/iris';
import { lensIris } from '../../../../../../src/engine/render/camera/lens/opening';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';
import { runCameraWgslChain } from '../wgsl-chain-run';

describe('Pass 2: ray-traced multi-bounce lens flare, caustic rims and coating selectivity', () => {
  it('traces many faint and few strong caustic ghosts that slide with field angle and depend on coating stack', () => {
    const vintage = buildLensFlareAtlas(LENS_PRESCRIPTIONS['double-gauss-50']!, 2.8, DEFAULT_VISIBLE_BANDS, 16, 18, 32);
    const modern = buildLensFlareAtlas(LENS_PRESCRIPTIONS['retrofocus-24']!, 2.8, DEFAULT_VISIBLE_BANDS, 16, 18, 32);
    const uncoated = buildLensFlareAtlas(LENS_PRESCRIPTIONS['petzval-85']!, 2.8, DEFAULT_VISIBLE_BANDS, 16, 18, 32);

    expect(vintage.pairs.length).toBeGreaterThanOrEqual(8);
    expect(modern.pairs.length).toBeGreaterThanOrEqual(8);
    expect(uncoated.pairs.length).toBeGreaterThanOrEqual(8);

    const meanEnergy = (a: typeof vintage) => a.pairs.reduce((s, p) => s + p.meanEnergy, 0);
    expect(meanEnergy(uncoated)).toBeGreaterThan(meanEnergy(vintage) * 4);
    // source: 31 wavelengths over 380 to 740 nm give 7.35e-4 for the single coat and 7.17e-4 for the multi-coat; seven over the lens's shared 400 to 700 nm table stay within 10 %
    expect(meanEnergy(vintage) / 7.35e-4).toBeCloseTo(1, 0);
    expect(meanEnergy(modern) / 7.17e-4).toBeCloseTo(1, 0);
    expect(vintage.veilCoeffRgb[1]).toBeGreaterThan(modern.veilCoeffRgb[1] * 1.3);
    expect(uncoated.veilCoeffRgb[1]).toBeGreaterThan(modern.veilCoeffRgb[1] * 20);

    // Many faint and few strong: strongest pair is much brighter than weakest tracked pair
    expect(vintage.pairs[0]!.meanEnergy).toBeGreaterThan(vintage.pairs.at(-1)!.meanEnergy * 2.5);

    // Ghosts slide across the sensor as source field height moves from on-axis to off-axis
    const slidingPair = vintage.pairs.find(p => p.slices[0]!.active && p.slices[3]!.active && p.slices[5]!.active);
    expect(slidingPair).toBeDefined();
    const x0 = slidingPair!.slices[0]!.centroidXMm;
    const xMid = slidingPair!.slices[3]!.centroidXMm;
    const xFar = slidingPair!.slices[5]!.centroidXMm;
    expect(Math.abs(xFar - x0)).toBeGreaterThan(Math.abs(xMid - x0) * 1.1);

    // Caustic structure: peak irradiance inside ghost patch exceeds patch mean (bright rims / folds)
    const patch = slidingPair!.slices[3]!.patchRgba;
    let peak = 0;
    let sum = 0;
    let lit = 0;
    for (let i = 0; i < patch.length; i += 4) {
      const lum = (patch[i]! + patch[i + 1]! + patch[i + 2]!) / 3;
      if (lum > 1e-12) {
        lit++;
        sum += lum;
        if (lum > peak) peak = lum;
      }
    }
    expect(lit).toBeGreaterThan(20);
    expect(peak / (sum / lit)).toBeGreaterThan(1.35);
  });

  it('cuts ghosts with the same blades that shape the star and the blur', () => {
    const lens = LENS_PRESCRIPTIONS['phone-7'] ?? LENS_PRESCRIPTIONS['double-gauss-50']!, { iris } = lensIris(lens, lens.fNumberRange[1]);
    const rim = irisRim(iris, 720);
    for (const blade of iris.blades) {
      const at = ((Math.atan2(blade.normalY, blade.normalX) / (2 * Math.PI)) * 720 + 720) % 720;
      expect(rim[Math.round(at) % 720]! * iris.pupilRadiusMm).toBeCloseTo(blade.apothemMm, 3);
    }
    expect(irisRim(lensIris(lens, 1).iris, 8).every(r => Math.abs(r - 1) < 1e-4)).toBe(true);
  });

  it('stays quiet on a modern multi-coated lens for ordinary lamps and flares cleanly for a bright Sun in shipping WGSL', () => {
    const recs = builtInInstrumentRecords();
    const W = 96;
    const H = 64;
    const bg = new Float32Array(W * H * 3).fill(0.01);
    const modernWide = {
      ...recs.camera50!,
      lens: { ...recs.camera50!.lens, surfaces: LENS_PRESCRIPTIONS['retrofocus-24']!.surfaces, focalLengthMm: 24, fNumberRange: [2.0, 22] as const },
      focus: { focusDistanceM: Infinity, fNumber: 2.0 },
      exposure: { ...recs.camera50!.exposure, program: 'M' as const, fNumber: 2.0, exposureS: 1 / 125, iso: 100 },
    };

    // source: CIE direct solar illuminance ~100,000 lx vs ordinary 100 cd lamp at 10 m (~1 lx)
    const quietLamp = runCameraWgslChain({
      width: W, height: H, radiance: bg, pixelScaleArcsec: 120,
      prescriptionOverride: LENS_PRESCRIPTIONS['retrofocus-24']!,
      points: [{ xPx: 76, yPx: 14, fluxByBand: [1.0, 1.0, 1.0], depthM: Infinity }],
    }, modernWide, { medium: false }, 2);

    const brightSun = runCameraWgslChain({
      width: W, height: H, radiance: bg, pixelScaleArcsec: 120,
      prescriptionOverride: LENS_PRESCRIPTIONS['retrofocus-24']!,
      points: [{ xPx: 76, yPx: 14, fluxByBand: [1e5, 1e5, 1e5], depthM: Infinity }],
    }, modernWide, { medium: false }, 2);

    const noSun = runCameraWgslChain({
      width: W, height: H, radiance: bg, pixelScaleArcsec: 120,
      prescriptionOverride: LENS_PRESCRIPTIONS['retrofocus-24']!,
      points: [],
    }, modernWide, { medium: false }, 2);

    // Away from the source (opposite quadrant), ordinary lamp adds virtually nothing while Sun casts visible ghosts
    let diffLamp = 0;
    let diffSun = 0;
    for (let y = 32; y < H; y++) {
      for (let x = 0; x < 48; x++) {
        const i = (y * W + x) * 3;
        diffLamp += Math.abs(quietLamp.rgb[i + 1]! - noSun.rgb[i + 1]!);
        diffSun += Math.abs(brightSun.rgb[i + 1]! - noSun.rgb[i + 1]!);
      }
    }
    expect(diffLamp / (32 * 48)).toBeLessThan(0.5);
    expect(diffSun / (32 * 48)).toBeGreaterThan(2.0);
  }, 30000);
});
