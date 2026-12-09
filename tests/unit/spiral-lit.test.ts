/**
 * Spirals by the literature (`spiralLit`, ADR 0130; references in docs/research/spiral-discs.md):
 * the pitch a spiral of its type can have, arms that trail the rotation in a merger's discs, the
 * disc's thickness and the bulge's size by type, the number of arms a random spiral gets, and young
 * stars downstream of an arm's centre in a grand-design spiral.
 */
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEF, discAspectOf, pitchBand, pitchOf } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { CpuMerger } from '../../src/fallback/merger';
import { CpuMergerStars } from '../../src/fallback/kernels/merger';
import { armProfile, Cls, SAMPLE_WORDS, runStipple } from '../../src/fallback/kernels/stipple';
import { buildScene } from '../../src/model/scene';
import { litArms } from '../../src/ui/surprise';
import { GoldenNode } from '../golden/compare/node';
import { META } from './support/vectors';

const node = new GoldenNode(resolve(import.meta.dirname, '../..'));

describe('the pitch by type', () => {
  it('runs from about 5–17° for an Sa to 15–28° for an Sd, a little looser with a bar', () => {
    expect(pitchBand(0.3, false)).toEqual([5, 17]);
    expect(pitchBand(0.02, false)[0]).toBeGreaterThan(14);
    expect(pitchBand(0.02, false)[1]).toBeGreaterThan(27);
    expect(pitchBand(0.2, true)[0]).toBeGreaterThan(pitchBand(0.2, false)[0]);
  });

  it("is v21's pitch with the flag off, and only an unreal pitch moves with it", () => {
    const at = (name: string, spiralLit: number) => pitchOf(presetParams(name, 7, { spiralLit }));
    for (const name of ['Grand design', 'Barred spiral', 'Tightly wound', 'Hand-drawn arms']) {
      expect(at(name, 1)).toBe(at(name, 0));
    }
    // 'Loose, open arms': 38° with a small bulge, past what any late spiral has
    expect(at('Loose, open arms', 0)).toBe(38);
    expect(at('Loose, open arms', 1)).toBeLessThanOrEqual(28);
    // a big bulge (an Sa) with v21's default 18° pitch is held to the Sa's band
    expect(pitchOf({ ...DEF, bulge: 0.35, pitch: 30, spiralLit: 1 })).toBe(17);
  });
});

describe("a merger's arms", () => {
  /** per galaxy: the sign of the disc's spin about its axis, and of the arms' winding (dθ/dlnR) */
  const sense = (spiralLit: number) => {
    const P = presetParams('Merger: long tails', 7, { spiralLit });
    const m = new CpuMerger(P, node.cpu.meta, node.referenceOptions(P, 1).merger);
    const d = m.scene.desc;
    const S = new CpuMergerStars(d);
    S.init();
    return d.gals.map((G) => {
      const dot = (p: number[], e: number[]) =>
        (p[0] ?? 0) * (e[0] ?? 0) + (p[1] ?? 0) * (e[1] ?? 0) + (p[2] ?? 0) * (e[2] ?? 0);
      let lz = 0;
      for (let i = G.first; i < G.first + G.count; i++) {
        const x = [0, 1, 2].map((a) => (S.xs[i * 4 + a] ?? 0) - (G.core[a] ?? 0));
        const v = [0, 1, 2].map((a) => (S.vs[i * 4 + a] ?? 0) - (G.core[a + 3] ?? 0));
        lz += dot(x, G.e1) * dot(v, G.e2) - dot(x, G.e2) * dot(v, G.e1);
      }
      // the arms' angle grows outward as 1/pitch: with the spin, leading; against it, trailing
      return Math.sign(lz) * Math.sign(G.pitch);
    });
  };

  it('lead in v21 (the winding and the spin agree) and trail with spiralLit', () => {
    expect(sense(0)).toEqual([1, 1]);
    expect(sense(1)).toEqual([-1, -1]);
  });
});

describe('thickness and bulge by type', () => {
  it('makes an Sa disc about 4 scale heights per scale length and an Sc–Sd about 8–9.5', () => {
    expect(discAspectOf(0.35)).toBe(4);
    expect(discAspectOf(0.2)).toBeCloseTo(5.9, 1);
    expect(discAspectOf(0.1)).toBeCloseTo(7.7, 1);
    expect(discAspectOf(0.02)).toBeGreaterThan(9);
  });

  it('gives the disc that aspect, and a bulge of about 0.2 scale lengths at every type', () => {
    for (const bulge of [0.05, 0.1, 0.2, 0.35]) {
      const G = buildScene(
        presetParams('Grand design', 3, { bulge, typeAuto: 1, spiralLit: 1 }),
        META,
      ).galaxy;
      expect(1 / G.g.thick).toBeCloseTo(discAspectOf(bulge), 3);
      // the projected half-light radius of the kernel's bulge is 1.815 a
      const re = 1.815 * G.g.bulge_a;
      expect(re).toBeGreaterThan(0.13);
      expect(re).toBeLessThan(0.31);
    }
  });
});

describe('the number of arms of a random spiral', () => {
  it('is two in 60–70% of armed spirals and three in 15–20%, two with a companion', () => {
    const N = 10000;
    const count = [0, 0, 0, 0, 0];
    for (let i = 0; i < N; i++) {
      const a = litArms((i + 0.5) / N, false);
      count[a] = (count[a] ?? 0) + 1;
    }
    const armed = N - (count[0] ?? 0);
    expect((count[2] ?? 0) / armed).toBeGreaterThan(0.6);
    expect((count[2] ?? 0) / armed).toBeLessThan(0.7);
    expect((count[3] ?? 0) / armed).toBeGreaterThan(0.15);
    expect((count[3] ?? 0) / armed).toBeLessThan(0.2);
    for (let i = 0; i < 100; i++) expect([0, 2]).toContain(litArms(i / 100, true));
  });
});

describe('young stars across a grand-design arm', () => {
  /** over the young stars: the arm's strength at their radius and 5% inside it */
  const across = (spiralLit: number, flocc = 0) => {
    let at = 0;
    let inside = 0;
    let n = 0;
    for (const seed of [1, 2, 3]) {
      const P = presetParams('Grand design', seed, {
        spiralLit,
        flocc,
        starMix: 0,
        knots: 0,
        lines: 0,
      });
      const G = buildScene(P, META).galaxy;
      const s = runStipple(G);
      for (let i = 0; i < s.n; i++) {
        const o = i * SAMPLE_WORDS;
        if (((s.u32[o + 3] ?? 0) & 0xff) !== Cls.young) continue;
        const x = s.f32[o] ?? 0;
        const y = s.f32[o + 1] ?? 0;
        const R = Math.hypot(x, y);
        const th = Math.atan2(y, x);
        at += armProfile(G, R, th);
        inside += armProfile(G, R * 0.95, th);
        n++;
      }
    }
    return { at: at / n, inside: inside / n, n };
  };

  it("sit on the arm's centre in v21, and outside it (the arm's centre inward) with spiralLit", () => {
    const v21 = across(0);
    const lit = across(1);
    expect(v21.n).toBeGreaterThan(500);
    expect(lit.n).toBeGreaterThan(500);
    expect(v21.at).toBeGreaterThan(v21.inside);
    expect(lit.inside).toBeGreaterThan(lit.at);
  });

  it('keeps no order in a flocculent spiral', () => {
    const f0 = across(0, 0.5);
    const f1 = across(1, 0.5);
    expect(f1.at).toBeCloseTo(f0.at, 6);
  });
});
