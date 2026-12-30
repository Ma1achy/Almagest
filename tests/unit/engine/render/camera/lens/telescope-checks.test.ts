import { describe, expect, it } from 'vitest';
import { computeMonochromaticFourierPsf } from '../../../../../../src/engine/render/camera/optics';
import { bandKernel } from '../../../../../../src/engine/render/camera/telescope/optics/psf';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../../src/engine/run/config/physical-cameras.gen';

function peakSpikeAnglesDeg(flux: Float64Array, radius: number, rMin: number, rMax: number): number[] {
  const n = 2 * radius + 1;
  const bins = 360;
  const sum = new Float64Array(bins);
  const cnt = new Float64Array(bins);
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      const r = Math.hypot(x, y);
      if (r < rMin || r > rMax) continue;
      const deg = (((Math.atan2(y, x) * 180) / Math.PI) % 360 + 360) % 360;
      const b = Math.floor(deg) % bins;
      sum[b]! += flux[(y + radius) * n + (x + radius)]!;
      cnt[b]! += 1;
    }
  }
  let mean = 0;
  for (let i = 0; i < bins; i++) {
    sum[i] = cnt[i]! > 0 ? sum[i]! / cnt[i]! : 0;
    mean += sum[i]!;
  }
  mean /= bins;
  const peaks: { deg: number; val: number }[] = [];
  for (let i = 0; i < bins; i++) {
    const prev = sum[(i + bins - 1) % bins]!;
    const curr = sum[i]!;
    const next = sum[(i + 1) % bins]!;
    if (curr > prev && curr >= next && curr > mean * 3.0) {
      peaks.push({ deg: i, val: curr });
    }
  }
  peaks.sort((a, b) => b.val - a.val);
  const merged: number[] = [];
  for (const p of peaks) {
    if (merged.every(m => Math.min(Math.abs(p.deg - m), 360 - Math.abs(p.deg - m)) > 12)) {
      merged.push(p.deg);
    }
  }
  return merged.sort((a, b) => a - b);
}

describe('Pass 5: telescope point spread checks (energy sum, Airy width, encircled energy, spike angles)', () => {
  it('conserves total energy to 1.0 across ideal, HST, JWST, Rubin and Euclid telescope kernels', () => {
    const cases = [
      { cam: PHYSICAL_CAMERA_PRESETS.ideal_space, um: 0.55 },
      { cam: PHYSICAL_CAMERA_PRESETS.hst_acs, um: 0.606 },
      { cam: PHYSICAL_CAMERA_PRESETS.jwst_nircam, um: 1.50 },
      { cam: PHYSICAL_CAMERA_PRESETS.rubin_lsstcam, um: 0.62 },
      { cam: PHYSICAL_CAMERA_PRESETS.euclid_vis, um: 0.72 },
    ];
    for (const { cam, um } of cases) {
      const k = bandKernel(cam, um, undefined, 48, um, false, um);
      const total = k.flux.reduce((a, b) => a + b, 0);
      expect(total, cam.presetId).toBeCloseTo(1.0, 5);
    }
  });

  it('matches Airy FWHM 1.028 lambda/D, encircled energy within 1.22 lambda/D (83.8%) and exact spider spike angles', () => {
    const ideal = PHYSICAL_CAMERA_PRESETS.ideal_space;
    const um = 0.55;
    const lamOverD = (0.206264806247 * um) / ideal.apertureDiameterM;
    const { psf, fwhmArcsec, angularStepArcsec, gridSize } = computeMonochromaticFourierPsf(ideal, um, 1024, lamOverD / 8, 4);
    // source: Born & Wolf, Principles of Optics: circular Airy FWHM = 1.028 lambda/D, EE(1.22 lambda/D) = 83.78%
    expect(fwhmArcsec / lamOverD).toBeCloseTo(1.028, 2);
    const half = gridSize >> 1;
    let eeAiry = 0;
    const rAiryPx = (1.22 * lamOverD) / angularStepArcsec;
    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        if (Math.hypot(x - half, y - half) <= rAiryPx) eeAiry += psf[y * gridSize + x]!;
      }
    }
    expect(eeAiry).toBeGreaterThan(0.82);
    expect(eeAiry).toBeLessThan(0.86);

    // HST ACS: 4 vanes at 45/135 deg -> 4 perpendicular spikes at 45, 135, 225, 315 deg
    const hst = PHYSICAL_CAMERA_PRESETS.hst_acs;
    const hstK = bandKernel(hst, 0.606, undefined, 48, 0.606, false, 0.606);
    const hstAngles = peakSpikeAnglesDeg(hstK.flux, hstK.radius, 8, 36);
    expect(hstAngles).toHaveLength(4);
    for (const target of [45, 135, 225, 315]) {
      expect(hstAngles.some(a => Math.min(Math.abs(a - target), 360 - Math.abs(a - target)) <= 4), `HST ${target}`).toBe(true);
    }

    // JWST NIRCam: 6-fold hexagonal mirror spikes in STPSF V2/V3 frame (0, 60, 120, 180, 240, 300 deg)
    const jwst = PHYSICAL_CAMERA_PRESETS.jwst_nircam;
    const jwstK = bandKernel(jwst, 2.0, undefined, 48, 2.0, false, 2.0);
    const jwstN = 2 * jwstK.radius + 1;
    const rayMean = (deg: number) => {
      let s = 0;
      let c = 0;
      for (let r = 10; r <= 36; r++) {
        const x = Math.round(r * Math.cos((deg * Math.PI) / 180));
        const y = Math.round(r * Math.sin((deg * Math.PI) / 180));
        s += jwstK.flux[(y + jwstK.radius) * jwstN + (x + jwstK.radius)]!;
        c++;
      }
      return s / Math.max(1, c);
    };
    const offSpikeMean = [15, 75, 135, 195, 255, 315].reduce((s, d) => s + rayMean(d), 0) / 6;
    for (const target of [0, 60, 120, 180, 240, 300]) {
      expect(rayMean(target), `JWST ${target} deg spike`).toBeGreaterThan(offSpikeMean * 1.8);
    }
  });
});
