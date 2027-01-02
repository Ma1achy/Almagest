import { expect, it } from 'vitest';
import { observer } from '../../../../../src/core/physics/light/cie';
import { planckUm } from '../../../../../src/core/physics/light/planck';
import { DEFAULT_VISIBLE_BANDS } from '../../../../../src/engine/render/camera/capture/input';
import { builtInInstrumentRecords } from '../../../../../src/engine/render/camera/capture/presets';
import { present } from '../../../names/present';
import { runCameraWgslChain } from './wgsl-chain-run';

const W = 16, H = 12, { camera50, ideal } = builtInInstrumentRecords();
function shown(name: 'camera50' | 'ideal', stops: number, iso = 100, pixelScaleArcsec = 200) {
  const base = present((name === 'ideal' ? ideal : camera50) ?? null), { fNumber, exposureS } = base.exposure, record = { ...base, exposure: { ...base.exposure, iso, program: 'M' as const, freezeNoise: true } };
  // source: ISO 2720, the light of a grey card that a meter takes for this speed
  const cd = 12.5 * fNumber ** 2 / (iso * exposureS) * 2 ** stops, each = DEFAULT_VISIBLE_BANDS.map(({ wavelengthUm, fractionalBandwidth }) => planckUm(wavelengthUm, 5772) * wavelengthUm * fractionalBandwidth);
  const whole = each.reduce((sum, light, i) => sum + 683 * light * observer(1000 * DEFAULT_VISIBLE_BANDS[i]!.wavelengthUm)[1], 0), radiance = Float32Array.from({ length: 3 * W * H }, (_, i) => each[i % 3]! * cd / whole);
  const { rgb } = runCameraWgslChain({ width: W, height: H, bands: DEFAULT_VISIBLE_BANDS, radiance, pixelScaleArcsec, seed: 1 }, record, { focus: false, lensAndStars: false, movement: false, flash: false }, 1);
  return rgb[rgb.length / W / H * (H / 2 * W + W / 2) + 1]!;
}

// source: ISO 12232, a sensor is full at 78 / S lux seconds, which a lens that lets nine tenths through gets from light 3.14 stops over the grey card
it.each([[100, 200], [1600, 200], [100, 5]])('is white where its sensor is full, at ISO %i and %f seconds of arc to a pixel', (iso, scale) => {
  expect(shown('camera50', 3.3, iso, scale)).toBe(255);
  expect(shown('camera50', 6, iso, scale)).toBe(255);
  const below = [-4, -2, 0, 2, 3].map(stops => shown('camera50', stops, iso, scale));
  below.slice(1).forEach((value, i) => { expect(value).toBeGreaterThan(below[i]!); });
  expect(below.at(-1)).toBeLessThan(255);
  expect(Math.abs(below[2]! - 118)).toBeLessThan(3);
});
it('is never full in an ideal camera before the end of its own curve', () => { expect(shown('ideal', 5)).toBeLessThan(shown('ideal', 5.9)); });
