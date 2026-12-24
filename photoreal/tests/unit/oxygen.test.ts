import { describe, expect, it } from 'vitest';
import { gasOxygen, oh12, onDustScale } from '../../src/photometric/physics/gas/metallicity';
import { nebularLines } from '../../src/photometric/physics/gas/nebula';
import type { GasProfiles } from '../../src/photometric/physics/gas/profiles';

// A disc of a given stellar mass, scale length 1: one effective radius is 1.678, the optical edge 3.9.
const disc = (logM: number, metallicity?: { centre: number; slopePerKpc: number }) => ({ masses: { stars: 10 ** logM, metallicity }, rd: 1, r25: 3.9 }) as unknown as GasProfiles;
const at = (logM: number, re: number) => gasOxygen(disc(logM), 1.678 * re);
/** Ratios at the engine's usual state of a bright region (tools: photon-weighted median log U -2.5, 2 Myr). */
const ratios = (oh: number) => { const l = nebularLines({ q: 1, log10U: -2.5, oh, ageYr: 2e6, neCm3: 100 }); return { n2: l.NII6584 / l.Ha, o3: l.OIII5007 / l.Hb }; };

describe('oxygen of the glowing gas', () => {
  it('follows the direct mass relation of an independent sample inside a fibre', () => {
    // Andrews & Martini 2013 (arXiv:1211.3418), stacks with measured electron temperatures. The two part by .1 dex at 10^8 Msun, the edge of our sample.
    for (const m of [8, 9, 9.5, 10, 10.5]) expect(Math.abs(at(m, 0.6) - (8.798 - Math.log10(1 + 10 ** (0.64 * (8.901 - m)))))).toBeLessThan(m < 9 ? 0.12 : 0.06);
  });

  it('gives the [N II] of galaxies of that mass, and falls outwards', () => {
    // 80,003 SDSS galaxies, .04 < z < .1: Kashino et al. 2019 (arXiv:1812.01529), eq. 18.
    const sdss = (m: number) => -0.39 + Math.log10(1 - Math.exp(-(10 ** (0.66 * (m - 9.5)))));
    for (const m of [9, 9.7, 10.6, 11]) {
      const by = [0.6, 1, 1.5, 2].map(r => ratios(at(m, r)));
      // Regions alone: the diffuse gas adds [N II] in big galaxies.
      expect(Math.abs(Math.log10(by[0]!.n2) - sdss(m))).toBeLessThan(0.3);
      for (let i = 1; i < by.length; i++) { expect(by[i]!.n2).toBeLessThan(by[i - 1]!.n2); expect(by[i]!.o3).toBeGreaterThan(by[i - 1]!.o3); }
    }
    // A big spiral is not a dwarf: more [N II], less [O III].
    const big = ratios(at(10.64, 1)), small = ratios(at(8.5, 1));
    expect(big.n2).toBeGreaterThan(2 * small.n2);
    expect(big.o3).toBeLessThan(0.6 * small.o3);
  });

  it('is one oxygen for gas and dust, read on two scales', () => {
    for (const m of [8.5, 9.5, 10.6]) for (const r of [0, 1, 2]) expect(oh12(disc(m), r)).toBe(onDustScale(gasOxygen(disc(m), r)));
    let last = 0;
    for (let x = 7.5; x < 9; x += 0.02) { const y = onDustScale(x); expect(y).toBeGreaterThanOrEqual(last); last = y; }
    // At 10^10 Msun Kewley & Ellison's cubic for this scale has 8.289; the same galaxies have 8.675 on the direct one.
    expect(onDustScale(8.675)).toBeCloseTo(8.289, 1);
    const seen = disc(10.7, { centre: 8.78, slopePerKpc: -0.037 });
    expect(oh12(seen, 2)).toBe(gasOxygen(seen, 2));
    expect(gasOxygen(seen, 2)).toBeCloseTo(8.706, 6);
  });
});
