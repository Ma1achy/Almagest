import { expect, it } from 'vitest';
import { makeDefaultObs } from '../../../../../src/engine/render/camera/defaults';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { PHYSICAL_CAMERA_PRESETS as devices } from '../../../../../src/engine/run/config/physical-cameras.gen';
import { REGISTERED_BANDS as bands } from '../../../../../src/makers/cosmos/galaxy/spectrum/bands.gen';
import { SURVEY_PRESETS as surveys } from '../../../../../src/makers/cosmos/galaxy/spectrum/survey-presets.gen';
import { PRESETS } from '../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { computeCameraPixelScaleArcsec as scale, evaluateDetectorElectronsAndSnr, resolveCameraPresetForState } from '../../../../../src/engine/render/camera/optics';
import { compileBandLut, displaySupplements } from '../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { detectorUniforms } from '../../../../../src/engine/render/camera/observe/detector';

it('resolves every survey, including display layers and automatic camera selection', () => {
  const ids = new Set(bands.map(b => b.id));
  expect(ids.size).toBe(201);
  for (const survey of Object.values(surveys)) {
    expect(resolveCameraPresetForState(undefined, 'mode_a', survey.id, survey.defaultSpikeMode, undefined)).toBe(survey.camera);
    const obs = {...makeDefaultObs(), surveyPreset:survey.id, bandIds:survey.bandIds,
      bandWavelengthsUm:survey.wavelengthsUm, halphaNarrowbandWeight:survey.halphaNarrowbandWeight ?? 0};
    for (const id of [...survey.bandIds, ...(survey.channelMix?.flat() ?? []).map(term => term.bandId)])
      expect(ids.has(id), id).toBe(true);
    for (const {lut} of [compileBandLut(obs), ...displaySupplements(obs)]) {
      expect(lut.every(Number.isFinite), survey.id).toBe(true);
      expect(lut.some(x => x > 0)).toBe(true);
    }
  }
});

it('uses detector plate scales and registry values', () => {
  expect(scale(devices.hst_acs)).toBeCloseTo(.05,3);
  expect(devices.hst_acs).toMatchObject({focalLengthM:62.4, fullWellElectrons:77400, darkCurrentEPerSec:.0161});
  expect(scale(devices.jwst_nircam)).toBeCloseTo(.031,5);
  expect(scale(devices.jwst_nircam_lw)).toBeCloseTo(.063,5);
  expect(devices.jwst_nircam.readNoiseElectrons).toBe(7.79);
  expect(devices.jwst_nircam_lw).toMatchObject({readNoiseElectrons:9.28, darkCurrentEPerSec:.0342});
  expect(scale(devices.jwst_miri)).toBeCloseTo(.11,5);
  expect(devices.jwst_miri).toMatchObject({detectorType:'si_as', gainEPerAdu:4.4});
  expect(devices.roman_wfi.detectorType).toBe('h4rg_10');
  expect(devices.euclid_vis).toMatchObject({gainEPerAdu:3.5,skyMagArcsec2:22.3});
  expect(devices.decals_decam).toMatchObject({focalLengthM:11.76,darkCurrentEPerSec:.0069,stackCount:3});
  expect(devices.sdss_2p5m).toMatchObject({fullWellElectrons:300000,skyMagArcsec2:20.84});
  expect(surveys.hst_true_halpha.bandIds).toEqual(['hst.acs.f814w','hst.acs.f606w','hst.acs.f435w']);
  expect(surveys.hst_true_halpha.halphaBandId).toBe('hst.acs.f658n');
  expect(surveys.euclid_ero.channelMix).toBeUndefined();
  expect(surveys.euclid_ero.bandIds).toEqual(['euclid.nisp.h','euclid.nisp.y','euclid.vis']);
});

it('packs GALEX count rates without a second area or QE factor or CCD saturation', () => {
  const cam = devices.galex_uv;
  const survey = surveys.galex_uv;
  expect(survey.channelMix?.[1].map(t => t.weight)).toEqual([.8,.2]);
  expect(cam).toMatchObject({detectorType:'mcp',fullWellElectrons:0,readNoiseElectrons:0});
  expect(evaluateDetectorElectronsAndSnr(cam,1e10).isSaturated).toBe(false);
  const out = new Float32Array(36);
  detectorUniforms(out,cam,{...makeDefaultObs(),surveyPreset:survey.id,bandIds:survey.bandIds},
    defaultCamera(),PRESETS.spiral,survey.wavelengthsUm,0);
  expect(out[19]).toBe(0);
  for (const [i,zp,psf,sky,dark] of [[0,20.08,5.3,27.6,.000009],[2,18.82,4.2,28.8,.000003]] as const) {
    expect(bands.find(b => b.id === survey.bandIds[i])?.psfFwhmArcsec).toBe(psf);
    expect(out[16+i]).toBeCloseTo(cam.exposureTimeSec * 10**(.4*(zp-22.5)),3);
    expect(out[20+i]).toBeCloseTo(cam.exposureTimeSec * (dark + 2.25*10**(.4*(zp-sky))),4);
  }
});

it('integrates a wide energy response and narrow photon band against the actual SED grid', async () => {
  const { default: sed } = await import('../../../../../src/generated/default_sed_v2.json');
  const { BAND_LUT_HEADER_VEC4S, observedFluxScale } = await import('../../../../../src/makers/cosmos/galaxy/spectrum/spectra');
  const obs = {...makeDefaultObs(), presentMode:2 as const, redshiftZ:0,
    surveyPreset:'custom_bands' as const, bandIds:['wise.w3','hst.acs.f658n','jwst.nircam.f200w'] as [string,string,string]};
  const {lut} = compileBandLut(obs);
  obs.bandIds.forEach((id,c) => {
    const band = bands.find(b => b.id === id)!;
    const expected = band.weights.reduce((sum,[i,w]) => sum + w * sed.scrubber.star_cont[0]![0]![i]!,0);
    expect(lut[BAND_LUT_HEADER_VEC4S*4+c]! / observedFluxScale(obs.distanceMpc,0)).toBeCloseTo(expected,5);
  });
});

it('integrates each registered PSF over its own ordered SVO response', () => {
  for (const b of bands) {
    const q = b.psfWavelengthsUm!;
    expect(q, b.id).toHaveLength(17);
    expect(q.every((v,i) => v > 0 && (!i || v >= q[i-1]!)), b.id).toBe(true);
    expect(q.at(-1)!, b.id).toBeGreaterThan(q[0]!);
  }
});

it('uses passband QE without extrapolating sparse HSC data',()=>{
  const qe=(id:string)=>bands.find(b=>b.id===id)!.qe;
  expect(qe('decam.i')).toBe(.9);
  expect(qe('hsc.r')).toBeGreaterThan(.87);
  expect(qe('hsc.r')).toBeLessThan(.94);
  expect(qe('hsc.nb387')).toBeUndefined();
});

it('uses SDSS baffle losses relative to on-axis throughput only on that camera',()=>{
  const out = new Float32Array(60);
  for (const survey of [surveys.sdss_opt,surveys.hst_acs_bvi]) {
    const cam = devices[survey.camera];
    detectorUniforms(out,cam,{...makeDefaultObs(),surveyPreset:survey.id,bandIds:survey.bandIds},
      defaultCamera(),PRESETS.spiral,survey.wavelengthsUm,0);
    expect(1-out[47]!).toBeCloseTo(survey===surveys.sdss_opt ? .682/.714 : 1,7);
    if (survey===surveys.sdss_opt) expect(1/Math.sqrt(out[51]!)*scale(cam)).toBeCloseTo(1.51*3600,2);
  }
});
