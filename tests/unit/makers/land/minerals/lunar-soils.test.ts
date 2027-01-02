import { expect, it } from 'vitest';
import { LAND_LIGHT, LAND_UM } from '../../../../../src/core/physics/matter/substances/land-light';
import { normativeMinerals } from '../../../../../src/makers/land/minerals/norm';
import { LUNAR_SOIL_OPTICS, reflectanceAt } from '../../../../../src/makers/land/minerals/optics';

// source: Meyer, Lunar Sample Compendium, the oxides of the soils 62231 (Rose 1973), 12070 (Compston 1971), 10084 (Rhodes 1981) and 12030, and how ripe they are, Is/FeO (Morris 1978)
const SOILS = {
  highland: { ripe: 91, rock: { SiO2: 44.65, TiO2: .56, Al2O3: 27, FeO: 5.49, MgO: 5.84, CaO: 15.95, Na2O: .44, K2O: .13 } },
  'lunar plain': { ripe: 47, rock: { SiO2: 45.83, TiO2: 2.81, Al2O3: 12.48, FeO: 16.81, MgO: 10.18, CaO: 10.45, Na2O: .43, K2O: .27 } },
  'titanium plain': { ripe: 78, rock: { SiO2: 41.9, TiO2: 7.56, Al2O3: 13.55, FeO: 15.94, MgO: 7.82, CaO: 12.08, Na2O: .4, K2O: .13 } },
  'young plain': { ripe: 14, rock: { SiO2: 46.6, TiO2: 3.5, Al2O3: 14.7, FeO: 14.3, MgO: 9, CaO: 10.7, Na2O: .49, K2O: .31 } },
} as const;
const UM = LAND_UM.filter(um => um <= 2.2), names = Object.keys(SOILS) as (keyof typeof SOILS)[];
const sent = (name: keyof typeof SOILS, um: number) => LAND_LIGHT[name].sent[LAND_UM.indexOf(um)]!;
const law = (name: keyof typeof SOILS, um: number, state = SOILS[name].ripe / 100) => reflectanceAt(normativeMinerals(SOILS[name].rock as never), LUNAR_SOIL_OPTICS, state, um);

it('has the minerals of the returned soils send back the light that was measured of them, each as ripe as it was found', () => {
  for (const name of names) {
    const off = UM.map(um => Math.log(law(name, um) / sent(name, um))), whole = Math.sqrt(off.reduce((sum, x) => sum + x * x, 0) / off.length);
    console.log(name, 'off by', whole.toFixed(3), off.map(x => x.toFixed(2)).join(' '));
    expect(whole, name).toBeLessThan(.25);
  }
});

it('darkens soil with ripeness, and turns a mare rich in titanium bluer than a poor one', () => {
  expect(LAND_LIGHT['young highland'].sent[6] / sent('highland', .75)).toBeGreaterThan(1.5);
  expect(sent('young plain', .75) / sent('lunar plain', .75)).toBeGreaterThan(1.5);
  expect(law('lunar plain', .75, .1) / law('lunar plain', .75, .9)).toBeGreaterThan(1.5);
  // source: Charette et al. 1974, the bluer a mare soil the more titanium it holds; the law must say so as well as the samples
  for (const of of [sent, (name: keyof typeof SOILS, um: number) => law(name, um, .6)]) expect(of('titanium plain', .42) / of('titanium plain', .75)).toBeGreaterThan(1.05 * of('lunar plain', .42) / of('lunar plain', .75));
});
