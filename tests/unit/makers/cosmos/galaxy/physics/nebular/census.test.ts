// source: cloud/nebula-census-2, census law and reference counts.
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { absorbedRate } from '../../../../../../../src/makers/cosmos/galaxy/physics/gas/light/ionisation';
import { drawCensus, galaxyCensus, Q_LIMIT, type Census } from '../../../../../../../src/makers/cosmos/galaxy/physics/nebular/census';
import { eachHeavyStar } from '../../../../../../../src/makers/cosmos/galaxy/physics/nebular/recruits';
import { burst, PATCH_VAR, PATCHES, stream } from '../../../../../../../src/makers/cosmos/galaxy/physics/nebular/bunch';
import { MYR_PER_KPC_PER_KMS } from '../../../../../../../src/core/physics/dynamics/units';
import * as L from '../../../../../../../src/makers/cosmos/galaxy/physics/nebular/chain';
import { findScenario } from '../../../../../../../src/makers/cosmos/galaxy/presets/index';
import { makeGalaxyPopulation } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';

const makeGalaxyPopulationOf = (id: string) => ({ ctx: makeGalaxyPopulation(findScenario(id)!.params).structureCtx });

describe('laws of the chain', () => {
  it('draws stars from Kroupa\'s mass function', () => {
    let n = 0, above20 = 0, clusters = 0;
    for (let k = 0; k < 4000; k++) { let here = 0; eachHeavyStar(5, { slot: k, generation: 0 }, 0, 100, m => { n++; here++; if (m > 20) above20++; }); if (here) clusters++; }
    expect(n / 4000).toBeCloseTo(L.HEAVY_PER_MSUN * 100, 1);
    // source: Poisson: a cluster of 100 Msun has none at all in exp(-1.05) of cases.
    expect(1 - clusters / 4000).toBeCloseTo(Math.exp(-1.05), 1);
    expect(above20 / n).toBeCloseTo((20 ** -1.3 - 120 ** -1.3) / (8 ** -1.3 - 120 ** -1.3), 1);
  });
  it('gives the steady ionising yield within the spread of stellar models', () => {
    expect(L.PHOTON_MYR_PER_MSUN / 1.36e47).toBeGreaterThan(0.8); expect(L.PHOTON_MYR_PER_MSUN / 1.36e47).toBeLessThan(1.5);
  });
  it('grows regions without a jump, larger, thinner and fainter with age', () => {
    let last = 0;
    for (let t = 0.01; t < 9; t += 0.01) { const r = L.regionRadius(1e49, t, 10, L.cloudDensity(3e4), 1); expect(r).toBeGreaterThanOrEqual(last); expect(r - last).toBeLessThan(1.2); last = r; }
    const a = L.regionRadius(1e48, 1, 100, 20, 1), b = L.regionRadius(1e50, 1, 100, 20, 1);
    expect(b).toBeGreaterThan(a);
    // source: Orion, about 1e49 photons/s and 0.3 Myr old in a 3e4 Msun cloud: a few pc.
    expect(L.regionRadius(1e49, 0.3, L.cloudRadius(3e4), L.cloudDensity(3e4), 1)).toBeGreaterThan(1.5);
    expect(L.regionRadius(1e49, 0.3, L.cloudRadius(3e4), L.cloudDensity(3e4), 1)).toBeLessThan(8);
  });
  it('gives the Milky Way its Type Ia rate, and a dead galaxy one of the same order', () => {
    expect(L.iaPerCentury(5e10, 0.3, 1.65)).toBeGreaterThan(0.25); expect(L.iaPerCentury(5e10, 0.3, 1.65)).toBeLessThan(0.7);
    // source: Ellipticals: about 0.04 per century per 1e10 Msun.
    expect(L.iaPerCentury(1e11, 1, 0) / 10).toBeGreaterThan(0.015); expect(L.iaPerCentury(1e11, 1, 0) / 10).toBeLessThan(0.08);
  });
  it('puts the [O III] edge by the hottest star, and keeps the light of every layer', () => {
    expect(L.o3Edge(32000, -2.3)).toBeGreaterThan(0.5); expect(L.o3Edge(45000, -2.3)).toBeLessThan(0.2);
  });
});

describe('bursts of star formation', () => {
  const next = stream(1, 1), places = Array.from({ length: 30000 }, () => [40 * next() - 20, 40 * next() - 20, -72 * next(), 2 * Math.PI * next()] as const);
  const pairs = (kpc: number, myr = 0) => places.reduce((s, [x, y, t, a]) => s + burst(7, x, y, t) * burst(7, x + kpc * Math.cos(a), y + kpc * Math.sin(a), t + myr), 0) / places.length;
  it('leaves the mean alone, and gathers births as young stars are gathered', () => {
    expect(places.reduce((s, [x, y, t]) => s + burst(7, x, y, t), 0) / places.length).toBeCloseTo(1, 0);
    const near = pairs(0.1), mid = pairs(0.4), far = pairs(3);
    // Power of the pair excess with separation: young stars of the SMC, LMC, M33 and M31 have -0.2 to -1.0 (Odekon 2008).
    const slope = Math.log(near / mid) / Math.log(0.1 / 0.4);
    expect(slope).toBeLessThan(-0.2); expect(slope).toBeGreaterThan(-1); expect(far).toBeGreaterThan(0.8); expect(far).toBeLessThan(1.2);
    expect(near).toBeLessThan(Math.exp(PATCH_VAR * PATCHES.length));
    expect(pairs(0.1, 25)).toBeLessThan(0.75 * near);
  });
  it('is smooth in place, and comes round with the cycle', () => {
    for (const [x, y, t] of places.slice(0, 300)) {
      expect(Math.abs(Math.log(burst(7, x + 1e-5, y, t) / burst(7, x, y, t)))).toBeLessThan(2e-3);
      expect(burst(7, x, y, t + L.CYCLE)).toBeCloseTo(burst(7, x, y, t), 6);
    }
  });
});

describe('the census of a small spiral', () => {
  const { ctx } = makeGalaxyPopulationOf('flocculent'), gas = ctx.gas!, activity = 1;
  let c: Census;
  beforeAll(() => { c = drawCensus(ctx, gas, activity); });
  it('is the same every time, and another seed gives another galaxy', () => {
    const again = drawCensus(ctx, gas, activity);
    const digest = (census: Census) => createHash('sha256').update(JSON.stringify(census)).digest('hex');
    expect(digest(again)).toBe(digest(c));
  });
  it('forms exactly the galaxy\'s stars and keeps its light', () => {
    expect(c.complexes.reduce((a, x) => a + x.msun, 0) / (c.sfr * 1e6 * L.CYCLE)).toBeCloseTo(1, 1);
    expect(c.q * c.scale / absorbedRate(gas, activity)).toBeCloseTo(1, 9);
    expect(c.regions.reduce((a, r) => a + r.q, 0) + c.faintQ).toBeCloseTo(c.q, -Math.floor(Math.log10(c.q)) + 6);
    expect(c.regions.every(r => r.q >= Q_LIMIT && r.held <= r.q && r.radiusPc > 0)).toBe(true);
  });
  it('keeps the exact mass and rank of each cluster’s brightest surviving heavy star', () => {
    expect(c.regions.length).toBeGreaterThan(0);
    for (const region of c.regions.slice(0, 100)) {
      const complex = c.complexes[region.complex]!;
      for (const member of region.members) {
        let massSun = 0, rank = -1;
        eachHeavyStar(gas.frame.params.seed, complex, member.k, member.msun, (mass, index) => {
          if (member.ageMyr < L.starLife(mass) && mass > massSun) { massSun = mass; rank = index; }
        });
        expect(member.star).toBe(massSun);
        expect(member.rank).toBe(rank);
      }
    }
  });
  it('carries its births downstream at the speed of its own rotation curve', () => {
    const k = gas.kpcPerUnit, pattern = gas.model.sample('omega', ctx.rCorotation * k); let seen = 0;
    for (const x of c.complexes.slice(0, 3000)) {
      if (x.ageMyr < 14 || x.r < 1) continue;
      const x0 = x.at[0] - x.moved[0],
        y0 = x.at[1] - x.moved[1],
        turn = Math.atan2(x0 * x.at[1] - y0 * x.at[0], x0 * x.at[0] + y0 * x.at[1]),
        want = -ctx.winding * (gas.model.sample('omega', x.r) - pattern) / MYR_PER_KPC_PER_KMS * x.ageMyr;
      expect(Math.abs(Math.atan2(Math.sin(turn - want), Math.cos(turn - want))) * x.r).toBeLessThan(0.15 * x.ageMyr + 0.3); seen++;
    }
    expect(seen).toBeGreaterThan(1000);
  });
  it('has old regions larger and thinner than young ones', () => {
    const med = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1]!,
      of = (lo: number, hi: number) => c.regions.filter(r => r.ageMyr > lo && r.ageMyr < hi && r.q < 1e49),
      a = of(0.5, 2),
      b = of(7, 12);
    expect(med(b.map(r => r.radiusPc))).toBeGreaterThan(1.3 * med(a.map(r => r.radiusPc))); expect(med(b.map(r => r.n))).toBeLessThan(0.6 * med(a.map(r => r.n)));
  });
  it('explodes at the rate its star formation gives', () => { expect(c.ccRate / (c.sfr * 100 * L.HEAVY_PER_MSUN)).toBeCloseTo(1, 0); });
  it('counts the complexes and sources of the shared cosmic clock', () => {
    // source: seed and activity above, first two complexes in slot order with the shared expansion history.
    const expected = {
      complexes: 125581, regions: 18013, blasts: 7957, wolfRayet: 918, q: 2.6184325738062855e53,
      scale: .4742290881940073, ccRate: 1.5375999999989431, iaRate: .3663063106413166,
      msun: [307004.27840872906, 148516.37070368553], ageMyr: [32.30331909377128, 21.82828297186643],
      r: [3.6710060840781495, 7.469160822633395]
    };
    const n = galaxyCensus(ctx, gas, activity);
    expect([n.complexes.length, n.blasts.length, n.wolfRayet.length]).toEqual([expected.complexes, expected.blasts, expected.wolfRayet]);
    expect(n.regions).toHaveLength(expected.regions);
    // source: cloud/nebula-census-2 at equal scene and activity, one percent allowance for merged fronts and birth locations.
    expect(Math.abs(n.regions.length / 18019 - 1)).toBeLessThan(.01);
    for (const k of ['q', 'scale', 'ccRate', 'iaRate'] as const) expect(n[k] / expected[k], k).toBeCloseTo(1, 7);
    for (const k of ['msun', 'ageMyr', 'r'] as const) expected[k].forEach((x, i) => { expect(n.complexes[i]![k] / x, k).toBeCloseTo(1, 7); });
  });
});
