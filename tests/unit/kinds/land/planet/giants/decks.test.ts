import { describe, expect, it } from 'vitest';
import { cloudBaseBar, cloudDecks, CONDENSATES } from '../../../../../../src/makers/land/weather/giant-decks';
import { interp } from '../../../../../../src/core/math/table';
import old from './decks.reference.json';

// source: cloud/giant-descent decks.py and model.py, run on their own nine planets; the fixture holds their temperature curve and their answers.
// The old maker took the last of 1400 pressures 1.3 %% apart, and the fixture thins its curve to 140: hence three in a hundred.
const NAMES: Record<string, string> = { NH4SH: 'ammonium hydrosulphide', H2O: 'water', CH4: 'methane', NH3: 'ammonia', H2S: 'hydrogen sulphide', KCl: 'potassium chloride', ZnS: 'zinc sulphide', Na2S: 'sodium sulphide', MnS: 'manganese sulphide', Cr: 'chromium', MgSiO3: 'silicate', Mg2SiO4: 'forsterite', Fe: 'iron' };

function warmth(p: (typeof old)['jupiter']) {
  const lnBar = p.bar.map(Math.log), lnK = p.K.map(Math.log);
  return (bar: number) => Math.exp(interp(Math.log(bar), lnBar, lnK));
}

// Uranus and Neptune take their own shares of ammonia and sulphide, which a record here does not hold.
const SAME_SHARES = ['jupiter', 'saturn', 'hot', 'puffy', 'dwarf', 'subneptune'] as const;

describe('cloud bases against the old maker', () => {
  it.each(SAME_SHARES)('meets the old bases of %s within three in a hundred', name => {
    const p = old[name], warmthAtBar = warmth(p);
    for (const [species, bar] of p.bases as [string, number, number][]) {
      const condensate = CONDENSATES.find(c => c.vapour.name === NAMES[species])!;
      const mine = cloudBaseBar(at => condensate.wet(at, warmthAtBar(at), p.metals))!;
      expect(mine / bar, `${name} ${species}`).toBeGreaterThan(0.97);
      expect(mine / bar, `${name} ${species}`).toBeLessThan(1.03);
    }
  });

  it.each(SAME_SHARES)('keeps the old decks of %s with their depth and updraught', name => {
    const p = old[name], warmthAtBar = warmth(p);
    const decks = cloudDecks({ seed: 1, gravityMS2: p.gravity, warmthK: 100, molarKg: p.mu / 1000, locked: false }, { metals: p.metals }, warmthAtBar, bar => -8.314462 * warmthAtBar(1) / (p.mu / 1000 * p.gravity) * Math.log(bar), 1, 0);
    expect(decks.map(d => d.condensate.name)).toEqual(p.decks.map(d => NAMES[d.name.split('+')[0]!]));
    decks.forEach((deck, i) => {
      const was = p.decks[i]!;
      expect(deck.extinctionPerM * deck.thicknessM / was.tau, `${name} ${was.name} depth`).toBeCloseTo(1, 1);
      expect(deck.riseMS / was.riseMS, `${name} ${was.name} rise`).toBeGreaterThan(0.7);
      expect(deck.riseMS / was.riseMS, `${name} ${was.name} rise`).toBeLessThan(1.4);
    });
  });
});
