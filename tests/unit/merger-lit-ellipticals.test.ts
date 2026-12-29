/**
 * `mergerLit` (ADR 0131): an elliptical's centre, isophotes, colour and shape by its luminosity, as
 * the CPU stipple twin draws them (the GPU is held to it by tests/gpu/stipple.ts), and Surprise me's
 * spread of axis ratios.
 */
import { describe, expect, it } from 'vitest';
import type { Params } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { Cls, SAMPLE_WORDS, runStipple } from '../../src/fallback/kernels/stipple';
import {
  CORE_GAMMA,
  ellipticalA4,
  ellipticalFlat,
  ellipticalHasCore,
  ellipticalMB,
} from '../../src/model/bulge';
import { TINT_SHIFT } from '../../src/model/classes';
import { buildScene } from '../../src/model/scene';
import { cameraOf, rotationOf, toView } from '../../src/view/camera';
import { E_BA, ellipticalAxisRatio, litEllipticalShape } from '../../src/ui/surprise';
import { META } from './support/vectors';

/** a lone elliptical, its bulge only, with the page's 3D spheroid and colours */
const lone = (bulgeSize: number, mergerLit: number, more: Partial<Params> = {}): Params =>
  presetParams('Smooth, round', 7, {
    bulgeAuto: 1,
    popAuto: 1,
    typeAuto: 1,
    halo: 0,
    field: 0,
    fgstars: 0,
    starMix: 0,
    stars: 40000,
    bulgeSize,
    mergerLit,
    ...more,
  });

/** the bulge's samples: 3D positions and tints */
function bulgeStars(P: Params) {
  const G = buildScene(P, META).galaxy;
  const s = runStipple(G);
  const out: { p: [number, number, number]; tint: number }[] = [];
  for (let i = 0; i < s.n; i++) {
    const o = i * SAMPLE_WORDS;
    const w = s.u32[o + 3] ?? 0;
    if ((w & 0xff) !== Cls.old) continue;
    out.push({
      p: [s.f32[o] ?? 0, s.f32[o + 1] ?? 0, s.f32[o + 2] ?? 0],
      tint: (w >>> TINT_SHIFT) & 0xf,
    });
  }
  return { G, out };
}

describe('mergerLit ellipticals', () => {
  it('gives a giant a flat core and a faint elliptical a steep cusp (Lauer et al. 2007)', () => {
    expect(ellipticalHasCore(lone(1.3, 1))).toBe(true);
    expect(ellipticalHasCore(lone(0.4, 1))).toBe(false);
    // the slope inside the break: N(<r) ∝ r^(3 − γ)
    const slope = (P: Params, rb: number) => {
      const { out } = bulgeStars(P);
      const r = out.map((s) => Math.hypot(...s.p));
      const n1 = r.filter((x) => x < rb).length;
      const n4 = r.filter((x) => x < rb / 4).length;
      return { gamma: 3 - Math.log(n1 / n4) / Math.log(4), n1, n4 };
    };
    const giant = lone(1.3, 1, { popAuto: 0 });
    const rbG = buildScene(giant, META).galaxy.g.core_rb;
    expect(rbG).toBeGreaterThan(0);
    const g = slope(giant, rbG);
    // the same giant without the flag: the Sérsic law's own steep middle
    const g0 = slope(lone(1.3, 0, { popAuto: 0 }), rbG);
    expect(g.gamma).toBeLessThan(0.3);
    expect(Math.abs(g.gamma - CORE_GAMMA)).toBeLessThan(0.2);
    expect(g0.gamma).toBeGreaterThan(0.5);
    // a faint one has no core: its slope at the same share of its own radius stays steep
    const faint = lone(0.4, 1, { popAuto: 0 });
    const Gf = buildScene(faint, META).galaxy.g;
    expect(Gf.core_rb).toBe(0);
    const f = slope(faint, 0.03 * Gf.grad_re);
    expect(f.gamma).toBeGreaterThan(0.4);
  });

  it('makes a giant’s isophotes boxy and a faint one’s disky, by a few per cent (Bender et al. 1989)', () => {
    // the median radius (in the flattened frame) of the stars along the axes against the diagonals
    const a4 = (P: Params) => {
      const { G, out } = bulgeStars(P);
      const q = G.g.bulge_flat;
      const axes: number[] = [];
      const diag: number[] = [];
      for (const s of out) {
        const x = Math.abs(s.p[0]);
        const perp = Math.hypot(s.p[1], s.p[2]) / q;
        const phi = Math.atan2(perp, x);
        const rho = Math.hypot(x, perp);
        const c4 = Math.cos(4 * phi);
        if (c4 > 0.92) axes.push(rho);
        else if (c4 < -0.92) diag.push(rho);
      }
      const med = (a: number[]) => a.sort((u, v) => u - v)[Math.floor(a.length / 2)] ?? 0;
      return (med(axes) / med(diag) - 1) / 2;
    };
    // without popAuto's jittered grid, whose square cells add a four-fold pattern of their own; the
    // same galaxy without the flag (the same stars, the same culls) is the baseline, so what is left
    // is the isophotes' own a4 (times cos 4φ's mean over the sectors, about 0.97)
    // an explicit index, so the profile is the same with and without the flag (M_B −21.6 and −15.4)
    const d = (sersicN: number) =>
      a4(lone(0.9, 1, { popAuto: 0, sersicN })) - a4(lone(0.9, 0, { popAuto: 0, sersicN }));
    const giant = d(6);
    const faint = d(1.3);
    const wantG = ellipticalA4(lone(0.9, 1, { sersicN: 6 }));
    const wantF = ellipticalA4(lone(0.9, 1, { sersicN: 1.3 }));
    expect(wantG).toBeCloseTo(-0.015, 6);
    expect(wantF).toBeCloseTo(0.02, 6);
    expect(giant).toBeLessThan(0);
    expect(faint).toBeGreaterThan(0);
    expect(Math.abs(giant - wantG)).toBeLessThan(0.005);
    expect(Math.abs(faint - wantF)).toBeLessThan(0.005);
  });

  it('reddens the centre by about 0.07 mag of g−r a dex (La Barbera & de Carvalho 2009)', () => {
    const slope = (P: Params) => {
      const { G, out } = bulgeStars(P);
      const re = G.g.grad_re || 0.3;
      // least squares of the tint step on log10(r / re), from 0.03 to 3 re
      let sx = 0;
      let sy = 0;
      let sxx = 0;
      let sxy = 0;
      let n = 0;
      for (const s of out) {
        const x = Math.log10(Math.hypot(...s.p) / re);
        if (x < -1.5 || x > 0.5 || s.tint === 0) continue;
        sx += x;
        sy += s.tint;
        sxx += x * x;
        sxy += x * s.tint;
        n++;
      }
      return (n * sxy - sx * sy) / (n * sxx - sx * sx);
    };
    // 0.08 mag of g−r a ramp step: 0.071 mag a dex is 0.89 steps a dex
    const lit = slope(lone(0.9, 1));
    expect(lit).toBeGreaterThan(0.7);
    expect(lit).toBeLessThan(1.05);
    expect(lit * 0.08).toBeGreaterThan(0.055);
    expect(lit * 0.08).toBeLessThan(0.085);
  });

  it('keeps a giant at least 0.6 round, and no elliptical flatter than 0.3 (Weijmans et al. 2014)', () => {
    expect(ellipticalMB(lone(1.3, 1))).toBeLessThan(-21);
    expect(ellipticalFlat(lone(1.3, 1, { bulgeFlat: 0.4 }))).toBe(0.6);
    expect(buildScene(lone(1.3, 1, { bulgeFlat: 0.4 }), META).galaxy.g.bulge_flat).toBeCloseTo(
      0.6,
      6,
    );
    // a faint, flat one keeps its shape; without the flag a giant does too
    expect(ellipticalFlat(lone(0.4, 1, { bulgeFlat: 0.35 }))).toBe(0.35);
    expect(buildScene(lone(1.3, 0, { bulgeFlat: 0.4 }), META).galaxy.g.bulge_flat).toBeCloseTo(
      0.4,
      6,
    );
  });

  it('gives Surprise me’s ellipticals apparent b/a peaking at 0.75–0.8 (Lambas et al. 1992)', () => {
    // a fixed random sequence
    let x = 12345;
    const rnd = () => {
      x = (x * 1103515245 + 12345) >>> 0;
      return x / 4294967296;
    };
    const qs: number[] = [];
    for (let i = 0; i < 4000; i++) {
      const P = { ...lone(0.2 + 1.2 * rnd(), 1), seed: 1 + i };
      const S = litEllipticalShape(P, 'Smooth, round', rnd);
      qs.push(ellipticalFlat(S));
    }
    expect(Math.min(...qs)).toBeGreaterThanOrEqual(E_BA.lo);
    const bins = new Array<number>(11).fill(0);
    for (const q of qs) {
      const k = Math.min(10, Math.floor((q - 0.45) / 0.05));
      bins[k] = (bins[k] ?? 0) + 1;
    }
    const peak = bins.indexOf(Math.max(...bins));
    const lo = 0.45 + 0.05 * peak;
    expect(lo).toBeGreaterThanOrEqual(0.7);
    expect(lo).toBeLessThanOrEqual(0.8);
    // the cigar keeps its own shape
    const cigar = presetParams('Cigar-shaped', 3, { mergerLit: 1 });
    expect(litEllipticalShape(cigar, 'Cigar-shaped', rnd).bulgeFlat).toBe(cigar.bulgeFlat);
    expect(ellipticalAxisRatio(0)).toBeCloseTo(0.45, 2);
    expect(ellipticalAxisRatio(1)).toBeCloseTo(0.98, 2);
  });

  it('draws the axis ratio it is given: the projected b/a of the stars is bulge_flat at any tilt', () => {
    for (const [incl, pa] of [
      [10, 0],
      [45, 30],
      [80, 110],
    ] as const) {
      const P = lone(0.9, 1, { bulgeFlat: 0.7, incl, pa, stars: 12000 });
      const { G, out } = bulgeStars(P);
      const R = rotationOf(cameraOf(P));
      // second moments of the projected positions
      let xx = 0;
      let yy = 0;
      let xy = 0;
      for (const s of out) {
        const v = toView(s.p, R);
        xx += v[0] * v[0];
        yy += v[1] * v[1];
        xy += v[0] * v[1];
      }
      const tr = xx + yy;
      const det = xx * yy - xy * xy;
      const l1 = tr / 2 + Math.sqrt((tr * tr) / 4 - det);
      const l2 = tr / 2 - Math.sqrt((tr * tr) / 4 - det);
      const ba = Math.sqrt(l2 / l1);
      expect(Math.abs(ba - G.g.bulge_flat)).toBeLessThan(0.05);
    }
  });
});
