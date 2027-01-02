import { describe, expect, it } from 'vitest';
import { planckUm } from '../../../../../src/core/physics/light/planck';
import { DEFAULT_VISIBLE_BANDS, type LightBand } from '../../../../../src/engine/render/camera/capture/input';
import { builtInInstrumentRecords, instrumentFromCameraPreset } from '../../../../../src/engine/render/camera/capture/presets';
import type { InstrumentRecord } from '../../../../../src/engine/render/camera/capture/records';
import { LOOKS } from '../../../../../src/engine/render/camera/graph/looks';
import { instrumentFromLookId } from '../../../../../src/engine/render/camera/graph/record';
import { computeCameraPixelScaleArcsec } from '../../../../../src/engine/render/camera/optics';
import { applyTelescopeDiffraction } from '../../../../../src/engine/render/camera/telescope/optics/apply';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../src/engine/run/config/physical-cameras.gen';
import { runFilmInstrumentWgsl } from '../film/wgsl-run';
import { runCameraWgslChain } from './wgsl-chain-run';

function makeGreyCardRadiance(
  width: number,
  height: number,
  bands: readonly LightBand[],
  kelvin: number,
  scale = 1.0,
): Float32Array {
  const bandCount = bands.length;
  const ref = bands.map(b => planckUm(b.wavelengthUm, kelvin) * b.wavelengthUm * b.fractionalBandwidth);
  const gRef = ref[Math.min(1, bandCount - 1)] ?? ref[0] ?? 1;
  const out = new Float32Array(width * height * bandCount);
  for (let i = 0; i < width * height; i++) {
    for (let b = 0; b < bandCount; b++) {
      out[i * bandCount + b] = scale * (ref[b]! / Math.max(gRef, 1e-30));
    }
  }
  return out;
}

function centerMeanRgb(rgb: Uint8Array, width: number, height: number): [number, number, number] {
  const x0 = Math.floor(width * 0.25);
  const x1 = Math.max(x0 + 1, Math.ceil(width * 0.75));
  const y0 = Math.floor(height * 0.25);
  const y1 = Math.max(y0 + 1, Math.ceil(height * 0.75));
  let r = 0, g = 0, b = 0, count = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const idx = (y * width + x) * 3;
      r += rgb[idx]!;
      g += rgb[idx + 1]!;
      b += rgb[idx + 2]!;
      count++;
    }
  }
  return [r / count, g / count, b / count];
}

function balanceKelvinOf(record: InstrumentRecord): number {
  if (record.medium.kind === 'film') return record.medium.kelvin;
  if (record.tone.kind === 'natural' || record.tone.kind === 'look') return record.tone.whiteKelvin;
  if (record.tone.kind === 'eye-vision') return record.tone.photopicWhiteKelvin;
  return 5772;
}

describe('Round 2 #6: grey card balance invariance across all presets and smooth star kernels (WGSL)', () => {
  it('renders a grey card at balance temperature to neutral middle grey across all digital, eye, survey, press and look presets at 3 sizes', () => {
    const records = builtInInstrumentRecords();
    const digitalIds = [
      'ideal',
      'eye',
      'phone',
      'camera50',
      'hubble',
      'webb',
      'rubin',
      'sdss',
      'garden-newton',
      'hubble-press',
      'webb-press',
      'euclid-press',
      'roman-press',
    ] as const;

    const lookRecords: InstrumentRecord[] = (Object.keys(LOOKS) as (keyof typeof LOOKS)[]).map(key => {
      const rec = instrumentFromLookId(key);
      return {
        ...records.ideal!,
        id: rec.id,
        name: rec.name,
        tone: rec.tone.kind === 'look' ? { ...rec.tone, whiteKelvin: 5772, key: 0.18 } : rec.tone,
      };
    });

    const allDigital = [...digitalIds.map(id => records[id]!), ...lookRecords];
    const sizes: readonly [number, number][] = [[16, 12], [32, 24], [48, 32]];

    for (const base of allDigital) {
      const kelvin = balanceKelvinOf(base);
      const record: InstrumentRecord = {
        ...base,
        exposure: { ...base.exposure, freezeNoise: true },
        medium: base.medium.kind === 'digital' ? { ...base.medium, chipGaps: [] } : base.medium,
      };
      const isTelescope = record.medium.kind === 'digital' && !!record.pupil;
      const scale = isTelescope ? 1e-8 : 0.5;
      const pxScale = isTelescope && record.pupil?.presetId
        ? computeCameraPixelScaleArcsec(PHYSICAL_CAMERA_PRESETS[record.pupil.presetId])
        : isTelescope
          ? 0.969
          : 5.0;
      const autoRecord: InstrumentRecord = record.tone.kind === 'natural'
        ? { ...record, exposure: { ...record.exposure, program: 'Auto' } }
        : record;
      const means: [number, number, number][] = [];
      for (const [w, h] of sizes) {
        const rad = makeGreyCardRadiance(w, h, DEFAULT_VISIBLE_BANDS, kelvin, scale);
        const res = runCameraWgslChain(
          { width: w, height: h, bands: DEFAULT_VISIBLE_BANDS, radiance: rad, pixelScaleArcsec: pxScale, seed: 11 },
          autoRecord,
          { focus: false, lensAndStars: false, movement: false, flash: false },
          1,
        );
        const mean = centerMeanRgb(res.rgb, w, h);
        const avg = (mean[0] + mean[1] + mean[2]) / 3;
        const spread = Math.max(...mean) - Math.min(...mean);
        expect(avg, `${record.id} ${w}x${h} luminance=${avg.toFixed(1)}`).toBeGreaterThanOrEqual(105);
        expect(avg, `${record.id} ${w}x${h} luminance=${avg.toFixed(1)}`).toBeLessThanOrEqual(135);
        expect(spread, `${record.id} ${w}x${h} RGB=${mean.map(v => v.toFixed(1)).join(',')}`).toBeLessThanOrEqual(6);
        means.push(mean);
      }
      for (let c = 0; c < 3; c++) {
        const vals = means.map(m => m[c]!);
        expect(Math.max(...vals) - Math.min(...vals), `${record.id} size invariance c=${c}`).toBeLessThanOrEqual(2.5);
      }
    }
  });

  it('renders a grey card at each stock balance temperature to neutral middle grey via real FilmPass WGSL at 3 sizes', async () => {
    const records = builtInInstrumentRecords();
    const filmIds = [
      'portra400',
      'cinestill800t',
      'ektar100',
      'trix400',
      'velvia50',
      'provia100f',
      'sx70',
      'plate-iiia-j',
    ] as const;
    const sizes: readonly [number, number][] = [[16, 12], [24, 16], [32, 24]];

    for (const id of filmIds) {
      const base = records[id]!;
      const kelvin = balanceKelvinOf(base);
      const record: InstrumentRecord = {
        ...base,
        exposure: { ...base.exposure, program: 'Auto', freezeNoise: true },
        medium: base.medium.kind === 'film'
          ? { ...base.medium, presentation: 'image', dust: 0, hair: 0, scratches: 0, lightLeak: 0, ageYears: 0 }
          : base.medium,
      };
      const means: [number, number, number][] = [];
      for (const [w, h] of sizes) {
        const rad = makeGreyCardRadiance(w, h, DEFAULT_VISIBLE_BANDS, kelvin, 1.0);
        const res = await runFilmInstrumentWgsl(
          { width: w, height: h, bands: DEFAULT_VISIBLE_BANDS, radiance: rad, seed: 7 },
          record,
          { focus: false, lensAndStars: false, movement: false, flash: false },
          { halation: false, lensBlur: false, leaks: false },
        );
        const mean = centerMeanRgb(res.rgb, w, h);
        const avg = (mean[0] + mean[1] + mean[2]) / 3;
        const spread = Math.max(...mean) - Math.min(...mean);
        expect(avg, `${id} ${w}x${h} avg=${avg.toFixed(1)}`).toBeGreaterThanOrEqual(80);
        expect(avg, `${id} ${w}x${h} avg=${avg.toFixed(1)}`).toBeLessThanOrEqual(170);
        expect(spread, `${id} ${w}x${h} RGB=${mean.map(v => v.toFixed(1)).join(',')}`).toBeLessThanOrEqual(18);
        means.push(mean);
      }
      for (let c = 0; c < 3; c++) {
        const vals = means.map(m => m[c]!);
        expect(Math.max(...vals) - Math.min(...vals), `${id} size invariance c=${c}`).toBeLessThanOrEqual(5);
      }
    }
  }, 120000);

  it('never ends a star kernel abruptly while its light still shows (Human eye, Hubble, JWST, Rubin, Garden Newton)', () => {
    const records = builtInInstrumentRecords();
    const cases = [
      {
        name: 'Human eye',
        pupil: records.eye!.pupil!,
        scale: computeCameraPixelScaleArcsec(PHYSICAL_CAMERA_PRESETS.human_eye),
        bands: DEFAULT_VISIBLE_BANDS,
        eyePupilM: 0.007,
      },
      {
        name: 'Hubble ACS',
        pupil: instrumentFromCameraPreset('hst_acs').pupil!,
        scale: computeCameraPixelScaleArcsec(PHYSICAL_CAMERA_PRESETS.hst_acs),
        bands: DEFAULT_VISIBLE_BANDS,
      },
      {
        name: 'JWST NIRCam',
        pupil: instrumentFromCameraPreset('jwst_nircam').pupil!,
        scale: computeCameraPixelScaleArcsec(PHYSICAL_CAMERA_PRESETS.jwst_nircam),
        bands: [
          { id: 'jwst.f200w', wavelengthUm: 1.99, fractionalBandwidth: 0.23 },
          { id: 'jwst.f150w', wavelengthUm: 1.50, fractionalBandwidth: 0.21 },
          { id: 'jwst.f090w', wavelengthUm: 0.90, fractionalBandwidth: 0.22 },
        ],
      },
      {
        name: 'Rubin LSSTCam',
        pupil: instrumentFromCameraPreset('rubin_lsstcam').pupil!,
        scale: computeCameraPixelScaleArcsec(PHYSICAL_CAMERA_PRESETS.rubin_lsstcam),
        bands: DEFAULT_VISIBLE_BANDS,
      },
      {
        name: 'Garden Newton',
        pupil: records['garden-newton']!.pupil!,
        scale: 0.969,
        bands: DEFAULT_VISIBLE_BANDS,
      },
    ];

    const size = 128;
    const mid = size >> 1;

    for (const c of cases) {
      const input = new Float32Array(size * size * 3);
      input[(mid * size + mid) * 3] = 1e4;
      input[(mid * size + mid) * 3 + 1] = 1e4;
      input[(mid * size + mid) * 3 + 2] = 1e4;

      const out = applyTelescopeDiffraction(input, size, size, c.bands, c.scale, c.pupil, undefined, c.eyePupilM);
      const peak = Math.max(
        out.radiance[(mid * size + mid) * 3]!,
        out.radiance[(mid * size + mid) * 3 + 1]!,
        out.radiance[(mid * size + mid) * 3 + 2]!,
      );
      expect(peak, `${c.name} peak`).toBeGreaterThan(0);

      const rings = 58;
      const ringSum = new Float64Array(rings);
      const ringCount = new Int32Array(rings);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const r = Math.round(Math.hypot(x - mid, y - mid));
          if (r < 3 || r >= rings) continue;
          const base = (y * size + x) * 3;
          ringSum[r]! += (out.radiance[base]! + out.radiance[base + 1]! + out.radiance[base + 2]!) / 3;
          ringCount[r]! += 1;
        }
      }

      const visibleFloor = peak * 1e-5;
      for (let r = 6; r < rings - 1; r++) {
        const cur = ringCount[r]! > 0 ? ringSum[r]! / ringCount[r]! : 0;
        const next = ringCount[r + 1]! > 0 ? ringSum[r + 1]! / ringCount[r + 1]! : 0;
        if (cur > visibleFloor) {
          expect(next / cur, `${c.name} cliff at r=${r} (${cur.toExponential(2)} -> ${next.toExponential(2)})`).toBeGreaterThan(0.2);
        }
      }

      const outer = ringSum[rings - 2]! / Math.max(1, ringCount[rings - 2]!);
      expect(outer, `${c.name} outer wing positive`).toBeGreaterThan(0);
    }
  }, 60000);

  it('prevents sparse bright point lamps from collapsing night matrix auto-exposure', () => {
    const w = 64, h = 48;
    const rad = makeGreyCardRadiance(w, h, DEFAULT_VISIBLE_BANDS, 5600, 0.0005);
    const points = Array.from({ length: 12 }, (_, k) => ({
      xPx: 8 + (k % 4) * 14,
      yPx: 10 + Math.floor(k / 4) * 12,
      fluxByBand: [5e-4, 5e-4, 5e-4],
      depthM: 25,
    }));
    const phone = builtInInstrumentRecords().phone!;
    const res = runCameraWgslChain(
      { width: w, height: h, bands: DEFAULT_VISIBLE_BANDS, radiance: rad, pixelScaleArcsec: 30, points, seed: 5 },
      { ...phone, exposure: { ...phone.exposure, freezeNoise: true } },
      { focus: false, lensAndStars: false, movement: false, flash: false },
      1,
    );
    const bgLuma = (res.rgb[0]! + res.rgb[1]! + res.rgb[2]!) / 3;
    expect(bgLuma).toBeGreaterThan(55);
  });

  it('avoids chromatic ADC banding on a dim night gradient with stacked smartphone photosites via sensor.wgsl', () => {
    const w = 64, h = 32;
    const ref = DEFAULT_VISIBLE_BANDS.map(b => planckUm(b.wavelengthUm, 5600) * b.wavelengthUm * b.fractionalBandwidth);
    const gRef = ref[1]!;
    const rad = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      const level = 0.0004 + (y / (h - 1)) * 0.002;
      for (let x = 0; x < w; x++) {
        for (let c = 0; c < 3; c++) rad[(y * w + x) * 3 + c] = level * (ref[c]! / gRef);
      }
    }
    const phone = builtInInstrumentRecords().phone!;
    const res = runCameraWgslChain(
      { width: w, height: h, bands: DEFAULT_VISIBLE_BANDS, radiance: rad, pixelScaleArcsec: 120, seed: 3 },
      phone,
      { focus: false, lensAndStars: false, movement: false, flash: false },
      1,
    );
    let maxChromaSpread = 0;
    for (let y = 4; y < h - 4; y++) {
      let r = 0, g = 0, b = 0;
      for (let x = 8; x < w - 8; x++) {
        const i = (y * w + x) * 3;
        r += res.rgb[i]!;
        g += res.rgb[i + 1]!;
        b += res.rgb[i + 2]!;
      }
      const n = w - 16;
      const spread = Math.max(r / n, g / n, b / n) - Math.min(r / n, g / n, b / n);
      if (spread > maxChromaSpread) maxChromaSpread = spread;
    }
    expect(maxChromaSpread).toBeLessThan(12);
  });

  it('keeps scotopic human night vision darker and cooler than photopic daylight via look-pack.wgsl', () => {
    const w = 32, h = 24;
    const eye = builtInInstrumentRecords().eye!;
    const dayRad = makeGreyCardRadiance(w, h, DEFAULT_VISIBLE_BANDS, 5600, 0.5);
    const nightRad = makeGreyCardRadiance(w, h, DEFAULT_VISIBLE_BANDS, 5600, 2e-6);
    const day = runCameraWgslChain(
      { width: w, height: h, bands: DEFAULT_VISIBLE_BANDS, radiance: dayRad, pixelScaleArcsec: 29.24, seed: 9 },
      eye,
      { focus: false, lensAndStars: false, movement: false, flash: false },
      1,
    );
    const night = runCameraWgslChain(
      { width: w, height: h, bands: DEFAULT_VISIBLE_BANDS, radiance: nightRad, pixelScaleArcsec: 29.24, seed: 9 },
      eye,
      { focus: false, lensAndStars: false, movement: false, flash: false },
      1,
    );
    const dayRgb = centerMeanRgb(day.rgb, w, h);
    const nightRgb = centerMeanRgb(night.rgb, w, h);
    const dayLuma = (dayRgb[0] + dayRgb[1] + dayRgb[2]) / 3;
    const nightLuma = (nightRgb[0] + nightRgb[1] + nightRgb[2]) / 3;
    expect(dayLuma).toBeGreaterThan(105);
    expect(nightLuma).toBeLessThan(85);
    expect(nightRgb[2]).toBeGreaterThan(nightRgb[0]);
  });
});
