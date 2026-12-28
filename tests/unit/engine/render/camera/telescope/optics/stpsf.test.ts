import { expect, it } from 'vitest';
import { PHYSICAL_CAMERA_PRESETS as cameras } from '../../../../../../../src/engine/run/config/physical-cameras.gen';
import { REGISTERED_BANDS } from '../../../../../../../src/makers/cosmos/galaxy/spectrum/bands.gen';
import { calibratedPupil } from '../../../../../../../src/engine/render/camera/stpsf';
import { computeMonochromaticFourierPsf } from '../../../../../../../src/engine/render/camera/optics';
import { computePolychromaticBandPsf } from '../../../../../../../src/engine/render/camera/telescope/optics/spectrum';

it('selects each WFI cold pupil by filter, including the overlapping F129 and F146 bands', () => {
  for (const b of REGISTERED_BANDS.filter(b => b.instrument === cameras.roman_wfi.instrument)) {
    const pupil = calibratedPupil(cameras.roman_wfi, b.effectiveWavelengthUm)!;
    expect(pupil.key).toBe(b.id.split('.')[2]!.toUpperCase());
    expect(pupil.sample(0, 0).amp).toBe(0);
    let area = 0;
    for (let j = 0; j < 200; j++) for (let i = 0; i < 200; i++)
      area += pupil.sample((i-99.5)*.0118, (j-99.5)*.0118).amp;
    expect(area/40000).toBeCloseTo(['F184','F213'].includes(pupil.key) ? .568 : .618, 2);
  }
});

it('resolves all 18 SCAs and shares the grism stop between two different phase maps', () => {
  const cam = cameras.roman_wfi;
  const values = Array.from({ length: 18 }, (_, i) =>
    calibratedPupil({ ...cam, wfiSca: i+1 }, 1.58)!.sample(.5, .5).opdUm);
  expect(new Set(values).size).toBe(18);
  expect(() => calibratedPupil({ ...cam, wfiSca: 0 }, 1.58)).toThrow(RangeError);
  const p = calibratedPupil({ ...cam, wfiGrism: 'GRISM0' }, 1.55)!;
  const q = calibratedPupil({ ...cam, wfiGrism: 'GRISM1' }, 1.55)!;
  expect(p.sample(.5, .5).amp).toBe(q.sample(.5, .5).amp);
  expect(p.rms).toBeGreaterThan(q.rms);
});

it('propagates module OPDs in the Fourier path and preserves a diffraction-only control', () => {
  const cam = cameras.jwst_nircam_lw;
  const psf = (nircamModule: 'A' | 'B', wavefrontRmsNm = cam.wavefrontRmsNm) =>
    computeMonochromaticFourierPsf({ ...cam, nircamModule, wavefrontRmsNm }, 3.56, 128, undefined, 2).psf;
  const a = psf('A'), b = psf('B'), centre = 64*129;
  expect(a[centre]).toBeGreaterThan(b[centre]!);
  expect(psf('A', 0)).toEqual(psf('B', 0));
  expect(a.reduce((sum, v) => sum+v, 0)).toBeCloseTo(1, 6);
});

it('selects the Webb train for each mixed channel and uses actual photon quantiles', () => {
  for (const b of REGISTERED_BANDS.filter(b => b.id.startsWith('jwst.'))) {
    expect(b.psfWavelengthsUm).toHaveLength(17);
    const um = b.effectiveWavelengthUm;
    expect(calibratedPupil(cameras.jwst_nircam, um)!.key)
      .toBe(b.id.includes('miri') ? 'MIRI' : um < 2.4 ? 'SW' : 'LW');
  }
});

it('keeps the STPSF F062 asymmetric lobe on the correct side of the core', () => {
  const cam = cameras.roman_wfi;
  const b = REGISTERED_BANDS.find(b => b.id === 'roman.wfi.f062')!;
  const um = b.effectiveWavelengthUm;
  const step = .206264806247 * um / cam.apertureDiameterM / 3;
  const a = computePolychromaticBandPsf(cam, um, 512, step, 17, [], 2, b.psfWavelengthsUm);
  const centre = 256 * 513;
  // source: WFI01 STPSF 2.3.1, 0.379 and 0.206 at −35 and +35 mas in array order
  expect(a[centre - 1024]! / a[centre]!).toBeCloseTo(.38, 1);
  expect(a[centre + 1024]! / a[centre]!).toBeCloseTo(.21, 1);
});
