import { describe, expect, it } from 'vitest';
import { craftDensity, craftGas, hasCrafted, pieceHydrogen, CRAFT_PIECES, CRAFT_SEGMENTS, type CraftSample } from '../../../../../../../../src/makers/cosmos/galaxy/physics/nebular/crafted/index';
import { read, site } from './site';

describe('crafted gas', () => {
  it('gives the same pieces for the same seed and others for another', () => {
    const a = craftGas(site(7));
    expect(craftGas(site(7))).toEqual(a);
    expect(craftGas(site(8))).not.toEqual(a);
    expect(craftGas({ ...site(7), seed: 3 })).not.toEqual(a);
    const n = Array.from({ length: 4000 }, (_, k) => hasCrafted(5, k, 1)).filter(Boolean).length / 4000;
    expect(n).toBeGreaterThan(0.55); expect(n).toBeLessThan(0.65);
  });
  it('stays inside the tables and takes no more than a third of the swept gas', () => {
    const outlines = new Set<string>();
    for (let k = 0; k < 60; k++) {
      const g = craftGas(site(k));
      expect(g.pieces.length).toBeLessThanOrEqual(CRAFT_PIECES);
      expect(g.pieces.reduce((a, p) => a + p.segments.length, 0)).toBeLessThanOrEqual(CRAFT_SEGMENTS);
      expect(g.share).toBeLessThanOrEqual(0.3501);
      for (const p of g.pieces) {
        for (const s of p.segments) for (const x of [...s.a, ...s.b, s.ra, s.rb, s.na, s.nb]) expect(Number.isFinite(x)).toBe(true);
        outlines.add(p.phase.map(x => x.toFixed(4)).join());
      }
    }
    expect(outlines.size).toBe(Array.from({ length: 60 }, (_, k) => craftGas(site(k)).pieces.length).reduce((a, b) => a + b));
  });
  it('holds the gas it says it took, folds and roughness included', () => {
    const out: CraftSample = { n: 0, radius: 1, gap: 0 };
    let sum = 0, said = 0;
    for (let k = 0; k < 8; k++) for (const p of craftGas(site(k)).pieces.filter(q => q.kind === 'pillar').slice(0, 2)) {
      const one = { pieces: [p], hydrogen: 0, share: 0 }, N = 44, h = 2 * p.reach / N;
      for (let i = 0; i < N ** 3; i++) {
        const q = [i % N, Math.floor(i / N) % N, Math.floor(i / N / N)].map((x, a) => p.centre[a]! + (x + 0.5) * h - p.reach);
        sum += craftDensity(one, read, q, 0, out).n * h ** 3;
      }
      said += pieceHydrogen(p);
    }
    expect(sum / said).toBeGreaterThan(0.9); expect(sum / said).toBeLessThan(1.1);
  });
});
