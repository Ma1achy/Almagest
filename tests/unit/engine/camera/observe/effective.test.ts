import { expect, it } from 'vitest';
import { PHYSICAL_CAMERA_PRESETS as cameras } from '../../../../../src/engine/config/physical-cameras.gen';
import { REGISTERED_BANDS } from '../../../../../src/makers/galaxy/spectrum/bands.gen';
import { effectiveProfile, effectiveValue } from '../../../../../src/engine/camera/observe/effective';
import { bandKernel } from '../../../../../src/engine/camera/telescope/psf';

// Finite-aperture measurements from the libraries in data/instruments/EFFECTIVE.md.
// Pixel-centred EE(1), EE(3), outer normalization radius in native pixels.
const measurements = [
  ['euclid.vis', .55777, .87650, 16],
  ['euclid.nisp.y', .77945, .93209, 16],
  ['euclid.nisp.j', .73182, .92694, 16],
  ['euclid.nisp.h', .64549, .91336, 16],
  ['hst.acs.f814w', .50406, .87492, 7],
  ['hst.wfc3.f555w', .47282, .87572, 7],
  ['hst.wfc3.f160w', .59855, .92698, 7],
  ['spitzer.irac.i1', .61840, .85850, 90],
  ['spitzer.irac.i2', .58689, .84595, 90],
  ['spitzer.irac.i3', .41021, .69529, 90],
  ['spitzer.irac.i4', .36149, .70364, 90],
] as const;

for (const [id, first, third, limit] of measurements) {
  it(id + ' preserves the measured aperture fractions', () => {
    const band = REGISTERED_BANDS.find(b => b.id === id)!;
    const camera = Object.values(cameras).find(c => c.instrument === band.instrument)!;
    const { radius, flux } = bandKernel(camera, band.effectiveWavelengthUm);
    expect(flux.every(v => v >= 0)).toBe(true);
    expect(flux.reduce((sum, v) => sum + v, 0)).toBeCloseTo(1, 10);
    const enclosed = (r: number) => flux.reduce((sum, v, i) => {
      const n = 2 * radius + 1;
      return sum + (Math.hypot(i % n - radius, Math.floor(i / n) - radius) <= r ? v : 0);
    }, 0);
    expect(Math.abs(enclosed(1) / enclosed(limit) - first)).toBeLessThan(.003);
    expect(Math.abs(enclosed(3) / enclosed(limit) - third)).toBeLessThan(.003);
  });
}

it('resolves the F555W centre and corner phases and respects hardware overrides', () => {
  const camera = cameras.hst_wfc3_uvis;
  const id = 'hst.wfc3.f555w';
  const grid = effectiveProfile(id, camera)!;
  expect(effectiveProfile(id, { ...camera, wavefrontRmsNm: 0 })).toBeUndefined();
  for (const [phase, peak] of [[0, .18177], [.5, .11639]] as const) {
    const samples = [];
    for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++)
      if (Math.hypot(x + phase, y + phase) <= 7)
        samples.push(effectiveValue(grid, x + phase, y + phase));
    expect(Math.max(...samples) / samples.reduce((a, b) => a + b)).toBeCloseTo(peak, 3);
  }
});

it('keeps the channel-four horizontal cross brighter than the vertical arm', () => {
  const profile = effectiveProfile('spitzer.irac.i4', cameras.spitzer_irac)!;
  expect(effectiveValue(profile, 75, 0)).toBeGreaterThan(2 * effectiveValue(profile, 0, 75));
});

it('sums native cells for a three-pixel mosaic bin', () => {
  const camera = cameras.hst_wfc3_uvis;
  const profile = effectiveProfile('hst.wfc3.f555w', camera)!;
  const box = (cx: number) => {
    let sum = 0;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++)
      sum += effectiveValue(profile, cx + x, y);
    return sum;
  };
  const band = REGISTERED_BANDS.find(b => b.id === 'hst.wfc3.f555w')!;
  const { flux } = bandKernel(camera, band.effectiveWavelengthUm, .12, 3);
  expect(flux[25]! / flux[24]!).toBeCloseTo(box(3) / box(0), 8);
});

it('recognizes the nominal NISP focal length after the scene conversion to mm', () => {
  const camera = cameras.euclid_nisp_p;
  const focalLengthM = camera.focalLengthM * 1000 / 1000;
  expect(effectiveProfile('euclid.nisp.j', { ...camera, focalLengthM })).toBeDefined();
  expect(effectiveProfile('euclid.nisp.j', { ...camera, focalLengthM: 2 * focalLengthM })).toBeUndefined();
});
