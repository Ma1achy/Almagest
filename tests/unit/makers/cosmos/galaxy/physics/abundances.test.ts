import { ISM_OFFSET, SOLAR_OH } from '../../../../../../src/core/physics/light/spectrum/abundances';
import { describe, expect, it } from 'vitest';
import { alphaFePrior, composition, gasPhase, relativeDustToGas, totalAbundances, depletionStrength, CONCORDANCE } from '../../../../../../src/makers/cosmos/galaxy/physics/abundances';
import { params as p } from '../../../../../../src/makers/cosmos/galaxy/physics/data/params';

describe('one elemental composition for gas and dust', () => {
  it('uses the same solar oxygen reference for gas and opacity', () => {
    expect(p.solarOH).toBe(SOLAR_OH);
  });

  it('reproduces the Concordance N, C, He, Ne, Ar and the Hensley & Draine refractories', () => {
    const t = totalAbundances(CONCORDANCE.O - ISM_OFFSET, alphaFePrior(CONCORDANCE.O - ISM_OFFSET));
    for (const el of ['He', 'C', 'N', 'O', 'Ne', 'Ar'] as const) expect(t[el], el).toBeCloseTo(CONCORDANCE[el], 2);
    // At the renderer's solar O/H: the local ISM of Hensley & Draine 2021 (ppm).
    const s = totalAbundances(p.solarOH, alphaFePrior(p.solarOH));
    expect(10 ** (s.O - 6)).toBeCloseTo(682, 0);
    expect(10 ** (s.Fe - 6)).toBeCloseTo(43.7, 1);
    expect(10 ** (s.C - 6) / 324).toBeGreaterThan(0.85);
    expect(10 ** (s.C - 6) / 324).toBeLessThan(1.15);
  });

  it('has secondary nitrogen: a primary N/O plateau at low O/H, rising above 8', () => {
    const no = (oh: number) => totalAbundances(oh, alphaFePrior(oh)).N - totalAbundances(oh, alphaFePrior(oh)).O;
    expect(Math.abs(no(6.9) + 1.73)).toBeLessThan(0.05);
    expect(no(7.3) - no(6.9)).toBeLessThan(0.06);
    expect(no(8.9) - no(8.4)).toBeGreaterThan(0.25);
  });

  it('depletes refractory elements as Jenkins (2009), matching Hensley & Draine (2021) at F* = 0.5', () => {
    // source: HD21 Table 2 at F* = 0.5, gas/total ppm C 198/324, O 434/682, Mg 7.1/52.9, Si 6.6/44.6, S 9.6/17.2, Fe 0.88/43.7. Jenkins fits use his reference totals.
    const c = composition(p.solarOH, 'warm', 10 ** ((0.5 - 0.772) / 0.461), 0);
    expect(c.fStar).toBeCloseTo(0.5, 6);
    const hd: Record<string, number> = { C: 198 / 324, O: 434 / 682, Mg: 7.1 / 52.9, Si: 6.6 / 44.6, S: 9.6 / 17.2, Fe: 0.88 / 43.7 };
    for (const [el, f] of Object.entries(hd)) {
      const ours = c.gas[el as 'C'] / c.total[el as 'C'];
      expect(Math.abs(Math.log10(ours / f)), el).toBeLessThan(0.12);
    }
    expect(c.solid.Ne).toBe(0);
    expect(c.solid.N).toBe(0);
  });

  it('depletes more in dense, cold gas', () => {
    expect(depletionStrength('cold', 100)).toBeGreaterThan(depletionStrength('warm', 0.3));
    expect(composition(8.69, 'cold', 100, 0).dustToGas).toBeGreaterThan(composition(8.69, 'warm', 0.3, 0).dustToGas);
  });

  it('gives a Milky Way dust-to-gas ratio and a silicate-rich, carbon-bearing grain mix', () => {
    const c = composition(p.solarOH, 'warm', 0.3, 0);
    // WD01/D03 R_V = 3.1: M_gas / M_dust = 165 (Draine 2003); Rémy-Ruyer+14: 10^2.21 = 162.
    const gd = 1 / c.dustToGas;
    console.log('G/D at solar O/H, F* =', c.fStar.toFixed(3), ':', gd.toFixed(1));
    expect(Math.abs(Math.log10(gd) - p.logGD)).toBeLessThan(0.2);
    expect(c.silicate).toBeGreaterThan(0.6);
    expect(c.carbon).toBeGreaterThan(0.1);
  });

  it('follows the Rémy-Ruyer et al. (2014) broken power law in dust-to-gas vs O/H', () => {
    const rr = (x: number) => 10 ** (-(x - p.solarOH) - Math.min(0, x - p.breakOH) * (p.lowSlope - 1));
    let worst = 0;
    const rows: string[] = [];
    for (let x = 7.4; x <= 9.0; x += 0.05) {
      const d = Math.log10(relativeDustToGas(x, alphaFePrior(x)) * rr(x));
      worst = Math.max(worst, Math.abs(d));
      if (Math.round(x * 20) % 4 === 0) rows.push(`${x.toFixed(1)}: ${d >= 0 ? '+' : ''}${d.toFixed(3)}`);
    }
    console.log('log D/G model - RR14 (relative to solar):', rows.join(', '));
    console.log('worst |log| offset from the RR14 broken law, 7.4-9.0:', worst.toFixed(3));
    // source: RR14, scatter of 0.37 dex in 0.1 dex bins.
    expect(worst).toBeLessThan(0.15);
  });

  it('leaves more metals in the gas where grains grow slowly (low Z)', () => {
    const fe = (oh: number) => composition(oh, 'warm', 0.3, alphaFePrior(oh));
    const lo = fe(7.6), hi = fe(8.7);
    expect(lo.gas.Fe / lo.total.Fe).toBeGreaterThan(hi.gas.Fe / hi.total.Fe);
  });

  it('takes alpha/Fe as an argument that moves Fe and nothing else', () => {
    const a = totalAbundances(8.3, 0), b = totalAbundances(8.3, 0.25);
    expect(b.Fe - a.Fe).toBeCloseTo(-0.25, 12);
    for (const el of ['He', 'C', 'N', 'O', 'Mg', 'Si', 'S'] as const) expect(b[el]).toBe(a[el]);
    expect(composition(8.3, 'warm', 0.3, 0.25).dustToGas).toBeLessThan(composition(8.3, 'warm', 0.3, 0).dustToGas);
  });

  it('gives the nebular lines gas-phase abundances', () => {
    const g = gasPhase(8.69, 0);
    // Orion: O in grains ~0.1 dex (Esteban et al. 2004).
    const t = totalAbundances(8.69, alphaFePrior(8.69));
    expect(g.O).toBeLessThan(t.O - 0.05);
    expect(g.O).toBeGreaterThan(t.O - 0.2);
    expect(g.Fe).toBeLessThan(totalAbundances(8.69, alphaFePrior(8.69)).Fe - 1);
  });
});
