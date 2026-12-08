/**
 * `spiralLit` (ADR 0130), the two rules #57 left: a barred ringed galaxy's outer ring at 2.19 times
 * its inner one (Buta & Combes 1996; Comerón et al. 2014), and the disc and bulge dimming with
 * inclination (Driver et al. 2007, arXiv:0704.2140).
 */
import { describe, expect, it } from 'vitest';
import { barLenOf, outerRingOf, OUTER_RING_Q, ringROf } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { inclKeep } from '../../src/fallback/kernels/project';
import { Cls, runStipple } from '../../src/fallback/kernels/stipple';
import { SampleFlag } from '../../src/model/classes';
import { buildScene } from '../../src/model/scene';
import { META } from './support/vectors';

const mag = (t: number) => -2.5 * Math.log10(t);

/** stars at the outer ring's (elliptical) radius over those in bands either side of it */
function outerPeak(seed: number, spiralLit: number) {
  const P = presetParams('Barred spiral', seed, { spiralLit, ring: 0.8 });
  const Ro = outerRingOf({ ...P, spiralLit: 1 });
  const across = (seed & 1) === 0;
  const { f32, u32, n } = runStipple(buildScene(P, META).galaxy);
  let on = 0;
  let side = 0;
  for (let i = 0; i < n; i++) {
    if ((u32[i * 8 + 3] ?? 0) === Cls.none) continue;
    const x = (f32[i * 8] ?? 0) / (across ? OUTER_RING_Q : 1);
    const y = (f32[i * 8 + 1] ?? 0) / (across ? 1 : OUTER_RING_Q);
    const d = Math.hypot(x, y) - Ro;
    if (Math.abs(d) < 0.1) on++;
    else if (Math.abs(d) > 0.3 && Math.abs(d) < 0.4) side++;
  }
  return { P, Ro, ratio: on / Math.max(1, side) };
}

describe('the outer ring (spiralLit)', () => {
  it('lies at 2.19 times the inner ring, about twice the bar or more, and not without the flag', () => {
    const P = presetParams('Barred spiral', 7, { spiralLit: 1, ring: 0.8 });
    expect(outerRingOf(P) / ringROf(P)).toBeCloseTo(2.19, 3);
    expect(outerRingOf(P) / barLenOf(P)).toBeGreaterThan(1.8);
    expect(outerRingOf({ ...P, spiralLit: 0 })).toBe(0);
    expect(outerRingOf({ ...P, bar: 0 })).toBe(0);
    expect(outerRingOf({ ...P, ring: 0 })).toBe(0);
  });

  it('gathers stars on its ellipse, across the bar or along it by the seed', () => {
    for (const seed of [6, 7]) {
      const on = outerPeak(seed, 1);
      const off = outerPeak(seed, 0);
      expect(on.ratio).toBeGreaterThan(1.6 * off.ratio);
    }
  });
});

describe('dimming with inclination (spiralLit)', () => {
  it('keeps all the light face-on, and edge-on dims the disc ~0.9 mag and the bulge ~1.8 mag', () => {
    expect(inclKeep(1, false)).toBeCloseTo(1, 4);
    expect(inclKeep(1, true)).toBeCloseTo(1, 4);
    expect(mag(inclKeep(0, false))).toBeGreaterThan(0.8);
    expect(mag(inclKeep(0, false))).toBeLessThan(1.1);
    expect(mag(inclKeep(0, true))).toBeGreaterThan(1.6);
    expect(mag(inclKeep(0, true))).toBeLessThan(2.0);
  });

  it('falls with inclination, the bulge faster than the disc', () => {
    let pd = 1;
    let pb = 1;
    for (const i of [0, 30, 50, 60, 70, 80, 90]) {
      const ci = Math.cos((i * Math.PI) / 180);
      const d = inclKeep(ci, false);
      const b = inclKeep(ci, true);
      expect(d).toBeLessThanOrEqual(pd + 1e-6);
      expect(b).toBeLessThanOrEqual(pb + 1e-6);
      expect(b).toBeLessThanOrEqual(d + 1e-4);
      pd = d;
      pb = b;
    }
    // mild at 60° (half the light path is still short), strong past 80°
    expect(mag(inclKeep(0.5, false))).toBeLessThan(0.25);
  });

  it('marks disc and bulge samples for the view tier with the flag, and none without', () => {
    const count = (spiralLit: number) => {
      const P = presetParams('Grand design', 7, { spiralLit });
      const { u32, n } = runStipple(buildScene(P, META).galaxy);
      let d = 0;
      let b = 0;
      for (let i = 0; i < n; i++) {
        const w = u32[i * 8 + 3] ?? 0;
        if (w & SampleFlag.dimDisc) d++;
        if (w & SampleFlag.dimBulge) b++;
      }
      return { d, b };
    };
    expect(count(0)).toEqual({ d: 0, b: 0 });
    const on = count(1);
    expect(on.d).toBeGreaterThan(1000);
    expect(on.b).toBeGreaterThan(100);
  });
});
