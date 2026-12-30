import { assert, describe, expect, it } from 'vitest';
import {
  DEFAULT_VISIBLE_BANDS,
  adaptFramePicture,
  bandPhotonsFromNmgy,
  nmgyArcsec2ToWm2Sr,
  photonsPerM2SrS,
  STERADIANS_PER_ARCSEC2,
  validateLightPicture,
  wm2SrToNmgyArcsec2,
} from '../../../../../../src/engine/render/camera/capture/input';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../../src/engine/run/config/physical-cameras.gen';
import type { PhysicalCameraPresetId } from '../../../../../../src/makers/cosmos/galaxy/spectrum/instrument-ids.gen';
import {
  LENS_DESIGNS,
  builtInInstrumentRecords,
  instrumentFromCameraPreset,
  instrumentFromSurveyPreset,
  listInstrumentRecords,
  resolveInstrumentRecord,
} from '../../../../../../src/engine/render/camera/capture/presets';

describe('camera capture input, frame adapter and instrument records', () => {
  it('converts between nMgy/arcsec^2 and W/(m^2*sr) consistently with photon flux', () => {
    const band = DEFAULT_VISIBLE_BANDS[1];
    const wm2Sr = nmgyArcsec2ToWm2Sr(100, band);
    expect(wm2SrToNmgyArcsec2(wm2Sr, band)).toBeCloseTo(100, 9);
    const fromWm2Sr = photonsPerM2SrS(wm2Sr, band.wavelengthUm) * STERADIANS_PER_ARCSEC2;
    const fromNmgy = bandPhotonsFromNmgy(100, band);
    expect(fromWm2Sr / fromNmgy).toBeCloseTo(1, 9);
  });

  it('adapts packed RGBA and planar linear frames with depth and motion into a validated picture', () => {
    const width = 4, height = 3;
    const packedRgba = new Float32Array(width * height * 4);
    packedRgba[0] = 2.5;
    packedRgba[1] = 1.5;
    packedRgba[2] = 0.5;
    const depthM = new Float32Array(width * height).fill(12);
    const motionPx = new Float32Array(width * height * 2);
    motionPx[0] = 3;
    motionPx[1] = -1;

    const adapted = adaptFramePicture({ width, height, packedRgba, depthM, motionPx, fovYDeg: 40, seed: 7 });
    assert.isTrue(adapted.ok);
    const valid = validateLightPicture(adapted.value);
    assert.isTrue(valid.ok);
    expect(valid.value.radianceWm2Sr[0]).toBeCloseTo(2.5, 6);
    expect(valid.value.radianceWm2Sr[1]).toBeCloseTo(1.5, 6);
    expect(valid.value.radianceWm2Sr[2]).toBeCloseTo(0.5, 6);
    expect(valid.value.depthM[0]).toBe(12);
    expect(valid.value.motionPx[0]).toBe(3);
    expect(valid.value.pixelScaleArcsec).toBeGreaterThan(0);

    const bad = validateLightPicture({ ...adapted.value, radiance: new Float32Array([Number.NaN]) });
    expect(bad.ok).toBe(false);
    const badDepth = validateLightPicture({ ...adapted.value, depthM: new Float32Array(width * height).fill(-2) });
    expect(badDepth.ok).toBe(false);
  });

  it('composes clean lens records and covers eye, phone, film, instant, plate, telescopes, press, radio and X-ray', () => {
    expect(LENS_DESIGNS.ideal!.surfaces).toHaveLength(0);
    expect(LENS_DESIGNS.ideal!.condition).toEqual({ dirt: 0, scratches: 0 });
    expect(LENS_DESIGNS['double-gauss-50']!.surfaces.length).toBeGreaterThanOrEqual(8);
    expect(LENS_DESIGNS['petzval-85']!.swirl).toBeGreaterThan(LENS_DESIGNS['double-gauss-50']!.swirl);

    const builtIn = builtInInstrumentRecords();
    for (const id of ['ideal', 'eye', 'phone', 'camera50', 'portra400', 'cinestill800t', 'trix400', 'sx70', 'plate-iiia-j', 'garden-newton', 'hubble', 'webb', 'sdss', 'hubble-press', 'webb-press', 'radio-vla', 'xray-chandra']) {
      expect(builtIn[id]).toBeDefined();
      expect(resolveInstrumentRecord(id)?.id).toBe(builtIn[id]!.id);
    }

    const hst = instrumentFromCameraPreset('hst_acs');
    expect(hst.pupil?.spiderVanes.length).toBeGreaterThan(0);
    expect(hst.medium.kind === 'digital' && hst.medium.chipGaps.length).toBeGreaterThan(0);
    const jwst = instrumentFromSurveyPreset('jwst_nircam');
    expect(jwst.pupil?.apertureShape).toBe('hexagonal_18');
    expect(listInstrumentRecords().length).toBeGreaterThan(60);
  });

  it('records named public sources or explicit estimated provenance for readNoise, fullWell, qe and filters on every digital camera', () => {
    const builtIn = builtInInstrumentRecords();
    const allDigital = [
      ...Object.values(builtIn),
      ...(Object.keys(PHYSICAL_CAMERA_PRESETS) as PhysicalCameraPresetId[]).map(id => instrumentFromCameraPreset(id)),
    ].filter(rec => rec.medium.kind === 'digital');

    expect(allDigital.length).toBeGreaterThan(35);
    for (const rec of allDigital) {
      if (rec.medium.kind !== 'digital') continue;
      const { readNoise, fullWell, qe, filters } = rec.medium.sources;
      expect(readNoise.trim().length, `${rec.id}.readNoise`).toBeGreaterThan(0);
      expect(fullWell.trim().length, `${rec.id}.fullWell`).toBeGreaterThan(0);
      expect(qe.trim().length, `${rec.id}.qe`).toBeGreaterThan(0);
      expect(filters.trim().length, `${rec.id}.filters`).toBeGreaterThan(0);
    }

    const hst = instrumentFromCameraPreset('hst_acs');
    assert.isTrue(hst.medium.kind === 'digital');
    if (hst.medium.kind === 'digital') {
      expect(hst.medium.sources.readNoise).toContain('ACS Instrument Handbook');
      expect(hst.medium.sources.fullWell).toContain('ACS Instrument Handbook');
      expect(hst.medium.sources.filters).toContain('SVO FPS');
    }

    const jwst = instrumentFromCameraPreset('jwst_nircam');
    if (jwst.medium.kind === 'digital') {
      expect(jwst.medium.sources.readNoise).toContain('JWST JDox');
      expect(jwst.medium.sources.qe).toContain('JWST JDox');
    }

    const phone = builtIn.phone!;
    if (phone.medium.kind === 'digital') {
      expect(phone.medium.sources.readNoise).toBe('estimated');
      expect(phone.medium.sources.fullWell).toBe('estimated');
      expect(phone.medium.sources.qe).toBe('estimated');
      expect(phone.medium.sources.filters).toBe('estimated');
    }
  });
});
