/**
 * `mergerLit` (ADR 0131): ellipticals, streams and tidal dwarfs by the literature
 * (docs/research/ellipticals-and-mergers.md), and the Toomre result the engine already obeys.
 */
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEF } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { CpuMerger } from '../../src/fallback/merger';
import { bulgeIndex } from '../../src/model/bulge';
import { DWARF_MERGER_FRAC, hostsDwarfs, mergerFraming } from '../../src/model/merger';
import { litOffset, litWidth, streamOrbit, streamPoint } from '../../src/model/stream-orbits';
import { streamPolylines, type PartPicks } from '../../src/model/parts';
import { buildScene } from '../../src/model/scene';
import { mergerGalaxyParams, sersicOfMagnitude } from '../../src/sim/merger';
import { META } from './support/vectors';
import { GoldenNode } from '../golden/compare/node';

const node = new GoldenNode(resolve(import.meta.dirname, '../..'));

describe('mergerLit', () => {
  it('is off in the core', () => {
    expect(DEF.mergerLit).toBe(0);
  });

  it("leaves v21's elliptical index alone without it", () => {
    const P = presetParams('Smooth, round', 7);
    expect(bulgeIndex(P)).toBe(bulgeIndex({ ...P, mergerLit: 0 }));
  });

  it('sets an elliptical’s Sérsic index from its luminosity (Graham & Guzmán 2003)', () => {
    expect(sersicOfMagnitude(-20)).toBeCloseTo(4.04, 1);
    expect(sersicOfMagnitude(-16)).toBeLessThan(1.6);
    const n = (bulgeSize: number) =>
      bulgeIndex(presetParams('Smooth, round', 7, { mergerLit: 1, bulgeSize }));
    expect(n(0.2)).toBeLessThan(2);
    expect(n(1.4)).toBeGreaterThan(5.5);
    expect(n(0.8)).toBeGreaterThan(n(0.5));
  });

  it('draws a merging giant elliptical at least 0.6 round, a smaller one at least 0.5', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const P = presetParams('Merger: dry (two ellipticals)', seed, { mergerLit: 1 });
      const big = mergerGalaxyParams(P, 0);
      const small = mergerGalaxyParams(P, 1);
      expect(big.bulgeFlat).toBeGreaterThanOrEqual(0.6);
      expect(big.bulgeFlat).toBeLessThanOrEqual(0.8);
      expect(small.bulgeFlat).toBeGreaterThanOrEqual(0.5);
      expect(big.sersicN).toBeGreaterThan(small.sersicN ?? 0);
    }
  });

  it('makes tidal dwarfs in about 18% of wet mergers and in no dry one (Kaviraj et al. 2012)', () => {
    let yes = 0;
    const N = 600;
    for (let seed = 1; seed <= N; seed++) {
      const P = presetParams('Merger: the Mice', seed, { mergerLit: 1 });
      if (hostsDwarfs(P, [false, false])) yes++;
      expect(hostsDwarfs(P, [true, true])).toBe(false);
      expect(hostsDwarfs(P, [false, true])).toBe(false);
      expect(hostsDwarfs({ ...P, mergerLit: 0 }, [false, false])).toBe(true);
    }
    expect(Math.abs(yes / N - DWARF_MERGER_FRAC)).toBeLessThan(0.05);
  });

  it('gives a stream the width its tidal radius sets, leading arm inside, trailing outside', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const o = streamOrbit(seed, 0);
      // (m/M)^(1/3) for m/M in 1e-4 to 3e-3
      expect(o.mu).toBeGreaterThan(0.046);
      expect(o.mu).toBeLessThan(0.145);
      expect((2 * litWidth(o)) / o.R0).toBeCloseTo(o.mu, 6);
      const r = (t: number) => {
        const p = streamPoint(o, t, 0, 0, true, true);
        return Math.hypot(p[0], p[1], p[2]);
      };
      expect(r(0)).toBeCloseTo(o.R0, 6);
      expect(r(-0.5)).toBeCloseTo(o.R0 - litOffset(o), 6);
      expect(r(0.5)).toBeCloseTo(o.R0 + litOffset(o), 6);
    }
  });

  it('bends the pen-line stream the same way: leading half inside the orbit, trailing outside', () => {
    const picks = { streams: [{ tile: 3, R0: 2.5, span: 2, a0: 0 }] } as unknown as PartPicks;
    const pen = META.vectors?.penlines;
    const radii = (off: number[] | null) => {
      const pts = streamPolylines(picks, pen, off)[0] ?? [];
      const r = pts.map(([x, y]) => Math.hypot(x, y));
      const k = Math.floor(r.length / 5);
      const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
      return { lead: mean(r.slice(0, k)), trail: mean(r.slice(-k)) };
    };
    const v21 = radii(null);
    const lit = radii([0.2]);
    // v21 spirals inward along the line; lit straddles the orbit by ±0.2
    expect(v21.lead).toBeGreaterThan(v21.trail);
    expect(lit.trail - lit.lead).toBeGreaterThan(0.3);
    expect(lit.trail - lit.lead).toBeLessThan(0.5);
  });

  it('hands the stipple kernel the same width and offset, and nothing without the flag', () => {
    const page = { popAuto: 1, lineWorld: 1, streams: 2 };
    for (const seed of [3, 7, 11]) {
      const lit = buildScene(presetParams('Stellar streams', seed, { ...page, mergerLit: 1 }), META)
        .galaxy.g;
      const off = buildScene(presetParams('Stellar streams', seed, { ...page, mergerLit: 0 }), META)
        .galaxy.g;
      expect(lit.n_stream).toBeGreaterThan(0);
      const o = streamOrbit(seed, 0);
      expect(lit.s0_w).toBeCloseTo(litWidth(o), 5);
      expect(lit.s0_o).toBeCloseTo(litOffset(o), 5);
      expect([off.s0_w, off.s0_o, off.s1_w, off.s1_o]).toEqual([0, 0, 0, 0]);
    }
  });
});

describe('tails by spin sense (Toomre & Toomre 1972), as the engine already draws them', () => {
  /** the share of a disc's stars beyond 1.5 disc radii, and its 99th percentile, in disc radii */
  const tails = (spin: number) => {
    const P = presetParams('Merger: the Mice', 1, {
      mergeAuto: 1,
      mTime: 3,
      mSpin1: spin,
      mSpin2: spin,
    });
    const m = new CpuMerger(P, node.cpu.meta, node.referenceOptions(P, 1).merger);
    const fr = mergerFraming(m.scene, 1, m.frames);
    const cur = m.stars.blend(fr.sel);
    const D = m.scene.desc;
    const G = D.gals[0];
    const c = fr.cores[0];
    const ds: number[] = [];
    for (let i = 0; i < D.n[0]; i++)
      ds.push(
        Math.hypot(
          (cur[i * 4] ?? 0) - c[0],
          (cur[i * 4 + 1] ?? 0) - c[1],
          (cur[i * 4 + 2] ?? 0) - c[2],
        ) / G.rmax,
      );
    ds.sort((a, b) => a - b);
    return {
      far: ds.filter((d) => d > 1.5).length / ds.length,
      p99: ds[Math.floor(0.99 * (ds.length - 1))] ?? 0,
    };
  };

  it('throws long tails from a prograde disc and only a thin plume from a retrograde one', () => {
    const pro = tails(0);
    const retro = tails(180);
    expect(pro.far).toBeGreaterThan(0.25);
    expect(pro.p99).toBeGreaterThan(2);
    expect(pro.p99).toBeLessThan(5);
    expect(retro.far).toBeLessThan(pro.far / 5);
  }, 120000);
});
