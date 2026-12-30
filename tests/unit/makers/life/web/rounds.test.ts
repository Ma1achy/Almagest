import { describe, expect, it } from 'vitest';
import { direction } from '../../../../../src/core/math/geometry/cube';
import { worldLife } from '../../../../../src/makers/life/biospheres';
import { balances, roundsOf } from '../../../../../src/makers/life/web/rounds';
import { dealingsOf } from '../../../../../src/makers/life/web/dealings';
import { finalShare, sicknessIn } from '../../../../../src/makers/life/web/sickness';
import { wanderingAcross } from '../../../../../src/makers/life/web/wandering';
import { roundVerb } from '../../../../../src/makers/life/web/verb';
import { succeeded } from '../../../../../src/core/result';
import { doorOf, EARTH, value } from '../biospheres/kit';

const life = worldLife(EARTH, doorOf(EARTH, dir => dir[2] < -0.5 ? -800 : 200, dir => ({ meanWarmthC: 28 - 40 * Math.abs(dir[2]) })));
const webs = Array.from({ length: 18 }, (_, i) => value(life.webAt(direction(i % 6, 0.5 * Math.sin(i), 0.5 * Math.cos(2 * i)), 0n)));

describe('the rounds and dealings of a place', () => {
  it('balances carbon, nitrogen and phosphorus in every store', () => {
    for (const web of webs) {
      for (const [element, stores] of Object.entries(balances(roundsOf(web)))) {
        const scale = web.matter.fixed[element as 'C'] + 1e-12;
        for (const [store, sum] of Object.entries(stores)) expect(Math.abs(sum) / scale, `${element} ${store}`).toBeLessThan(1e-6);
      }
    }
  });

  it('finds carriers, partners and parasites, and keeps the energy the parasites take', () => {
    const all = webs.map(dealingsOf), kinds = new Set(all.flatMap(d => d.dealings.map(x => x.kind)));
    expect([...kinds].sort()).toEqual(expect.arrayContaining(['parasite', 'partner', 'seed']));
    for (const { burdens } of all) for (const b of burdens) expect(b.grownGM2Yr + b.breathedGM2Yr).toBeCloseTo(b.takenGM2Yr, 12);
  });

  it('spreads sickness only past one new case each, further with travellers', () => {
    expect(finalShare(0.9)).toBe(0);
    expect(finalShare(2)).toBeCloseTo(0.797, 2);
    const web = webs.find(w => w.species.some(s => s.record.role === 'eater'))!;
    const still = sicknessIn(web), busy = sicknessIn(web, { areaM2: 1e12, tradersPerYear: 1e4 });
    expect(busy[0]!.newCases).toBeGreaterThan(still[0]!.newCases);
  });

  it('wanderers move with the seasons and none are made or lost', () => {
    for (const { byMonth } of wanderingAcross(webs.slice(0, 6))) {
      const totals = byMonth.map(m => m.reduce((a, x) => a + x, 0));
      for (const t of totals) expect(t).toBeCloseTo(totals[0]!, 9);
    }
  });

  it('answers the verb through the life face and refuses a bad ask', async () => {
    const lifeFace = { of: async () => succeeded({ web: (spot: { direction: readonly [number, number, number] }) => life.webAt([...spot.direction], 0n) }) };
    const ask = { args: ['rounds', '10', '20'], flags: { address: '10/273/448/247/0>0/0/0/0/1>b' }, seed: 1, moment: 0n, address: null, take: (async () => succeeded(lifeFace)) as never };
    expect((await roundVerb(ask)).ok).toBe(true);
    expect((await roundVerb({ ...ask, args: ['rounds', '100', '20'] })).ok).toBe(false);
  });
});
