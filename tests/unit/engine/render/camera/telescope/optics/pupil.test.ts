import { expect, it } from 'vitest';
import { atRotator, ocularRmsNm } from '../../../../../../../src/engine/render/camera/optics';
import { evaluatePupilSample, pupilPhaseScale } from '../../../../../../../src/engine/render/camera/telescope/optics/pupil';
import { PHYSICAL_CAMERA_PRESETS as cameras } from '../../../../../../../src/engine/run/config/physical-cameras.gen';
import { REGISTERED_BANDS } from '../../../../../../../src/makers/cosmos/galaxy/spectrum/bands.gen';

it('projects six one-sided WFI struts and resolves the wide F146 response', () => {
  const cam = cameras.roman_wfi;
  const axes = new Set<number>();
  for (const { angleDeg, offsetFrac = 0 } of cam.spiderVanes) {
    axes.add(angleDeg % 180);
    const t = angleDeg * Math.PI / 180;
    const amp = (s: number) => evaluatePupilSample(cam,
      1.2 * (s * Math.cos(t) - offsetFrac * Math.sin(t)),
      1.2 * (s * Math.sin(t) + offsetFrac * Math.cos(t)), .0001).amp;
    expect(amp(.7)).toBe(0);
    expect(amp(-.7)).toBe(1);
  }
  expect(axes.size).toBe(6);
  const bands = REGISTERED_BANDS.filter(b => b.instrument === cam.instrument);
  expect(bands).toHaveLength(8);
  for (const b of bands) expect(b.psfWavelengthsUm).toHaveLength(17);
  const wide = bands.find(b => b.id === 'roman.wfi.f146')!.psfWavelengthsUm!;
  expect(wide[16]! - wide[0]!).toBeGreaterThan(.8);
});

it('leaves a seven millimetre gap between adjacent JWST flats away from the tripod', () => {
  const sample = (y: number) => evaluatePupilSample(cameras.jwst_nircam, .2, y, .0001).amp;
  const gap = 1.5 * 1.327;
  expect(sample(gap)).toBe(0);
  expect(sample(gap - .004)).toBe(1);
  expect(sample(gap + .004)).toBe(1);
});

it('includes the OTA pad edge and the smaller WFC3 infrared stop', () => {
  const amp = (id: 'hst_acs' | 'hst_wfc3_ir', x: number, y: number) =>
    evaluatePupilSample(cameras[id], 1.2 * x, 1.2 * y, .0001).amp;
  expect(amp('hst_acs', (.8921 + .05) / Math.SQRT2, (.8921 - .05) / Math.SQRT2)).toBe(0);
  expect(amp('hst_acs', .99, 0)).toBe(1);
  expect(amp('hst_wfc3_ir', .99, 0)).toBe(0);
});

it('keeps the scanning aperture rectangular and projects the Spitzer baffle', () => {
  const gaia = cameras.gaia_astro_photometer;
  expect(evaluatePupilSample(gaia, .70, .22, .001).amp).toBe(1);
  expect(evaluatePupilSample(gaia, .22, .70, .001).amp).toBe(0);
  for (const cam of [cameras.spitzer_irac, cameras.spitzer_mips24]) {
    expect(cam.centralObstructionRatio).toBe(.3765);
    expect(cam.spiderVanes.filter(v => v.halfChord)).toHaveLength(3);
  }
});

it('charges six reads for the 2MASS atlas and five for the KiDS r sequence', () => {
  expect(cameras.twomass_camera).toMatchObject({ stackCount: 6, exposureTimeSec: 1.3 });
  expect(cameras.vst_omegacam).toMatchObject({ stackCount: 5, exposureTimeSec: 360 });
});

it('realises the specified piston-removed RMS on an independent pupil grid', () => {
  for (const cam of [cameras.jwst_nircam, cameras.roman_wfi, cameras.hst_wfc3_ir]) {
    const n = 301, step = cam.apertureDiameterM * 1.1 / n;
    let area = 0, first = 0, second = 0;
    for (let i = -150; i <= 150; i++) for (let j = -150; j <= 150; j++) {
      const { amp, opdUm } = evaluatePupilSample(cam, i * step, j * step, step);
      area += amp ** 2;
      first += amp ** 2 * opdUm;
      second += amp ** 2 * opdUm ** 2;
    }
    const nm = 1000 * pupilPhaseScale(cam) * Math.sqrt(second / area - (first / area) ** 2);
    expect(Math.abs(nm / cam.wavefrontRmsNm - 1)).toBeLessThan(.01);
  }
});

it('rotates telescope supports into the visit frame without moving the detector or preset', () => {
  for (const cam of [cameras.rubin_lsstcam, cameras.subaru_hsc, cameras.vst_omegacam]) {
    const moved = atRotator(cam, 27);
    expect(moved.spiderVanes[0]!.angleDeg).toBe(cam.spiderVanes[0]!.angleDeg - 27);
    expect(atRotator(cam, 360)).toBe(cam);
    const arm = cam.spiderVanes[0]!, a = arm.angleDeg * Math.PI / 180;
    const d = cam.apertureDiameterM / 2, b = arm.offsetFrac ?? 0;
    const x = d * (.8 * Math.cos(a) - b * Math.sin(a)), y = d * (.8 * Math.sin(a) + b * Math.cos(a));
    expect(evaluatePupilSample(cam, x, y, .0001).amp).toBe(0);
    expect(evaluatePupilSample(moved, x, y, .0001).amp).toBe(1);
  }
  expect(atRotator(cameras.cfht_megacam, 27)).toBe(cameras.cfht_megacam);
  expect(cameras.rubin_lsstcam.spiderVanes).toHaveLength(4);
  expect(cameras.rubin_lsstcam.spiderVanes[0]!.widthFrac * 8.4).toBeCloseTo(.05, 8);
});

it('uses the higher-order ocular error law over the selectable pupil range', () => {
  expect(ocularRmsNm(.007)).toBeCloseTo(cameras.human_eye.wavefrontRmsNm, 6);
  expect(ocularRmsNm(.002)).toBeCloseTo(12.08, 1);
  expect(ocularRmsNm(.004) / ocularRmsNm(.002)).toBeCloseTo(2 ** 3.023, 6);
});

it('maps the posterior pole scale to an equal-area foveal cone sample',()=>{
  const eye=cameras.human_eye;
  expect((1000/eye.pixelSizeUm)**2).toBeCloseTo(199000,5);
  expect(eye.focalLengthM*1e6*Math.PI/180).toBeCloseTo(276,6);
});

it('uses local MCP pulse height independently on each ultraviolet detector',async()=>{
  const { registeredFwhm } = await import('../../../../../../../src/engine/render/camera/telescope/optics/response');
  const uv=cameras.galex_uv;
  expect(registeredFwhm(uv,.155)).toBe(4.2);
  expect(registeredFwhm({...uv,pulseFuv:7},.155)).toBe(5.58);
  expect(registeredFwhm({...uv,pulseFuv:7},.23)).toBe(5.3);
  expect(registeredFwhm({...uv,pulseNuv:8},.23)).toBe(6.95);
});

it('keeps the corrected eye free of a fixed trefoil and preserves physical spherical OPD', () => {
  for (const d of [.003, .006, .007]) {
    const eye = {...cameras.human_eye, apertureDiameterM:d, wavefrontRmsNm:ocularRmsNm(d)};
    for (const a of [0, Math.PI/3, Math.PI/2]) {
      const p = evaluatePupilSample(eye, .001*Math.cos(a), .001*Math.sin(a), 1e-6);
      expect(p.opdUm * pupilPhaseScale(eye)).toBeCloseTo(.13 * 6 * Math.sqrt(5) / 81, 8);
    }
  }
});

it('integrates the full Newtonian shadow even between pupil samples', () => {
  const cam = cameras.amateur_cmos;
  for (const pitch of [.00015, .0003, .0006]) {
    for (const shift of [0, .25, .5]) {
      let shadow = 0;
      for (let j = -4; j <= 4; ++j)
        shadow += pitch * (1 - evaluatePupilSample(cam, .07, (j+shift)*pitch, pitch).amp);
      expect(shadow).toBeCloseTo(.0005, 10);
    }
  }
});

it('applies foveal directionality to intensity at physical pupil radii', () => {
  const eye = cameras.human_eye;
  expect(evaluatePupilSample(eye, .003, 0, 1e-6).amp ** 2).toBeCloseTo(10 ** (-.05 * 9), 8);
});

it('delivers one unresolved ridge per ground spike beyond the pupil FFT and conserves flux', async () => {
  const {bandKernel} = await import('../../../../../../../src/engine/render/camera/telescope/optics/psf');
  for (const [cam, um, degrees] of [
    [cameras.rubin_lsstcam, .61604, 45],
    [cameras.subaru_hsc, .616633, 38.25],
    [cameras.amateur_cmos, .55, 0],
  ] as const) {
    const {radius:r, flux} = bandKernel(cam, um, undefined, 120);
    expect(flux.reduce((sum,x) => sum+x, 0)).toBeCloseTo(1, 10);
    const sample = (angle: number) => {
      const a = angle * Math.PI / 180;
      return flux[(r+Math.round(85*Math.sin(a)))*(2*r+1) + r+Math.round(85*Math.cos(a))]!;
    };
    for (const offset of [-4, -2, 2, 4])
      expect(sample(degrees)).toBeGreaterThan(2 * sample(degrees+offset));
  }
});

it('resolves a compact foveal core with faint wings on the native grid', async () => {
  const { bandKernel } = await import('../../../../../../../src/engine/render/camera/telescope/optics/psf');
  const { kernelFwhm } = await import('../../../../../../../src/engine/render/camera/telescope/optics/response');
  const k = bandKernel(cameras.human_eye, .55);
  const i = (k.flux.length-1)/2;
  expect(kernelFwhm(k)).toBeLessThan(2);
  expect(k.flux.reduce((sum,x) => sum+x, 0)).toBeCloseTo(1, 10);
  expect(k.flux[i]!).toBeGreaterThan(100 * k.flux[i+12]!);
});
