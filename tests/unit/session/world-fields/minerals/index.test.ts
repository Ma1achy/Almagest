import { describe, expect, it } from 'vitest';
import { stuffById } from '../../../../../src/core/physics/matter/substances/face';
import {
  MINERALS,
  MINERAL_ATOMIC_MASS_U,
  MINERAL_CONTENT,
  MINERAL_NAMES,
  christiansenUmOfMix,
  densityKgM3OfMix,
  elementIndexOf,
  elementShareOfMix,
  elementsOfMix,
  inventoryOfMix,
  parseFormula,
  strengthRelOfMix,
  stuffIdOfMineral,
} from '../../../../../src/makers/land/minerals/catalogue';
import {
  type OxideKey,
  type OxideRock,
  batchMelt,
  differentiateCrust,
  meltResidue,
  normativeMinerals,
  oxidesFromInventory,
  scaleOxides,
} from '../../../../../src/makers/land/minerals/norm';
import {
  LUNAR_SOIL_OPTICS,
  epithermalNeutronRate,
  radarSignature,
  reflectanceAt,
  thermalNeutronAbsorptionCm2G,
} from '../../../../../src/makers/land/minerals/optics';
import {
  centralPeakDepthM,
  crustColumn,
  excavatedShares,
  excavationDepthM,
  layerAtDepth,
  mixCraterExcavation,
} from '../../../../../src/makers/land/minerals/strata';
import { emptyInventory, totalMass } from '../../../../../src/universe/elements';

describe('mineral catalogue and stoichiometry', () => {
  it('parses every catalogue mineral formula with exact unit mass conservation', () => {
    for (const name of MINERAL_NAMES) {
      const content = MINERAL_CONTENT[name];
      let sum = 0;
      for (let i = 0; i < content.length; i++) sum += content[i]!;
      expect(sum, name).toBeCloseTo(1, 12);
      expect(totalMass(inventoryOfMix({ [name]: 1 })), name).toBeCloseTo(1, 12);
    }
    const tiO2InIlmenite = elementShareOfMix({ ilmenite: 1 }, 'Ti')
      * (MINERAL_ATOMIC_MASS_U.Ti + 2 * MINERAL_ATOMIC_MASS_U.O) / MINERAL_ATOMIC_MASS_U.Ti;
    expect(tiO2InIlmenite).toBeCloseTo(0.5265, 3);
    const al2O3InAnorthite = elementShareOfMix({ anorthite: 1 }, 'Al')
      * (2 * MINERAL_ATOMIC_MASS_U.Al + 3 * MINERAL_ATOMIC_MASS_U.O) / (2 * MINERAL_ATOMIC_MASS_U.Al);
    expect(al2O3InAnorthite).toBeCloseTo(0.3665, 3);
    expect(elementShareOfMix({ waterIce: 1 }, 'H')).toBeCloseTo(0.1119, 3);
  });

  it('returns typed Result errors for invalid mineral formulas', () => {
    const empty = parseFormula('   ');
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error.kind).toBe('empty-formula');

    const badToken = parseFormula('Si O2 123');
    expect(badToken.ok).toBe(false);
    if (!badToken.ok) expect(badToken.error.kind).toBe('invalid-token');

    const unknown = parseFormula('Xz O2');
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error.kind).toBe('unknown-element');

    const zero = parseFormula('Si0 O2');
    expect(zero.ok).toBe(false);
    if (!zero.ok) expect(zero.error.kind).toBe('zero-count');
  });

  it('reads every mineral formula, grain density, hardness and melting point from core substances', () => {
    for (const name of MINERAL_NAMES) {
      const record = MINERALS[name];
      const found = stuffById(stuffIdOfMineral(name));
      expect(found.ok, name).toBe(true);
      if (!found.ok) continue;
      expect(record.formula, name).toBe(found.value.formula);
      expect(record.densityGCm3, name).toBeCloseTo(found.value.grainDensity.value / 1000, 9);
      if (found.value.structure.hardnessMohs.known) {
        expect(record.mohs, name).toBeCloseTo(found.value.structure.hardnessMohs.value, 9);
      }
      if (found.value.thermal.meltingK.known) {
        expect(record.meltingK, name).toBeCloseTo(found.value.thermal.meltingK.value, 9);
      }
    }
  });
});

describe('normative mineralogy, melting, differentiation and strata', () => {
  const moonSilicate: OxideRock = {
    SiO2: 45.5, TiO2: 0.2, Al2O3: 3.9, FeO: 12, MgO: 35, CaO: 3.2, Na2O: 0.05, K2O: 0.004, ThPpm: 0.1, UPpm: 0.027,
  };
  const mercurySilicate: OxideRock = {
    SiO2: 53.5, TiO2: 0.12, Al2O3: 4.6, FeO: 1.9, MgO: 34.0, CaO: 3.4, Na2O: 1.35, K2O: 0.043, S: 1.5, ThPpm: 0.068, UPpm: 0.027,
  };
  const marsSilicate: OxideRock = {
    SiO2: 44.4, TiO2: 0.14, Al2O3: 3.0, FeO: 13.2, MgO: 31.5, CaO: 2.45, Na2O: 0.5, K2O: 0.058, ThPpm: 0.088, UPpm: 0.025,
  };

  it('conserves every oxide element through normative minerals and batch melting residue', () => {
    const basalt: OxideRock = { SiO2: 46, TiO2: 2.6, Al2O3: 13.5, FeO: 16.3, MgO: 10, CaO: 10.7, Na2O: 0.45, K2O: 0.2 };
    const scaled = scaleOxides(basalt);
    const elems = elementsOfMix(normativeMinerals(basalt));
    const checks: [OxideKey, keyof typeof MINERAL_ATOMIC_MASS_U, number][] = [
      ['SiO2', 'Si', 1], ['TiO2', 'Ti', 1], ['Al2O3', 'Al', 2], ['FeO', 'Fe', 1],
      ['MgO', 'Mg', 1], ['CaO', 'Ca', 1], ['Na2O', 'Na', 2], ['K2O', 'K', 2],
    ];
    for (const [oxide, atom, count] of checks) {
      const molar = oxide === 'SiO2' ? 60.084 : oxide === 'TiO2' ? 79.866 : oxide === 'Al2O3' ? 101.961
        : oxide === 'FeO' ? 71.844 : oxide === 'MgO' ? 40.304 : oxide === 'CaO' ? 56.077
          : oxide === 'Na2O' ? 61.979 : 94.196;
      const expected = scaled[oxide]! / 100 * count * MINERAL_ATOMIC_MASS_U[atom] / molar;
      expect(elems[elementIndexOf(atom)], atom).toBeCloseTo(expected, 3);
    }

    const melt = batchMelt(moonSilicate, 0.12);
    expect(melt.ok).toBe(true);
    if (!melt.ok) return;
    expect(melt.value.ThPpm!).toBeGreaterThan(moonSilicate.ThPpm!);
    expect(melt.value.MgO!).toBeLessThan(moonSilicate.MgO!);
    const residue = meltResidue(moonSilicate, melt.value, 0.12);
    const scaledMantle = scaleOxides(moonSilicate);
    expect(0.12 * melt.value.SiO2! + 0.88 * residue.SiO2!).toBeCloseTo(scaledMantle.SiO2!, 1);
    expect(0.12 * melt.value.MgO! + 0.88 * residue.MgO!).toBeCloseTo(scaledMantle.MgO!, 1);
  });

  it('floats plagioclase on Moon-like, graphite on Mercury-like, and neither on Mars-like bulk', () => {
    const moon = differentiateCrust({ massEarth: 0.0123, silicate: moonSilicate, metalShare: 0.02, carbonShare: 0, waterShare: 0 });
    expect(moon.firstCrust).toBe('plagioclase');
    expect(moon.anorthiteNumber).toBeCloseTo(0.96, 1);

    const mercury = differentiateCrust({ massEarth: 0.055, silicate: mercurySilicate, metalShare: 0.7, carbonShare: 0.004, waterShare: 0 });
    expect(mercury.firstCrust).toBe('graphite');

    const mars = differentiateCrust({ massEarth: 0.107, silicate: marsSilicate, metalShare: 0.2, carbonShare: 0, waterShare: 3e-4 });
    expect(mars.firstCrust).toBe('none');
  });

  it('returns Result errors on invalid melt fraction, empty inventory, or negative age', () => {
    const badMelt = batchMelt(moonSilicate, 0);
    expect(badMelt.ok).toBe(false);
    if (!badMelt.ok) expect(badMelt.error.kind).toBe('invalid-melt-fraction');

    const empty = oxidesFromInventory(emptyInventory(), 4.5);
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error.kind).toBe('empty-rock');

    const negAge = oxidesFromInventory({ ...emptyInventory(), Si: 0.5, O: 0.5 }, -1);
    expect(negAge.ok).toBe(false);
    if (!negAge.ok) expect(negAge.error.kind).toBe('negative-age');
  });

  it('excavates deeper strata and central peaks with larger craters', () => {
    const col = crustColumn(0, 500);
    const shallow = excavatedShares(col, excavationDepthM(2e3, 1.62, false));
    const deep = excavatedShares(col, excavationDepthM(40e3, 1.62, false));
    expect(shallow.lava).toBeGreaterThan(0.95);
    expect(deep.lava).toBeLessThan(0.45);
    expect(deep.upper).toBeGreaterThan(0.5);
    expect(centralPeakDepthM(100e3)).toBeGreaterThan(excavationDepthM(100e3, 1.62, false));
    const atDeep = layerAtDepth(col, 60e3);
    expect(atDeep.mantle).toBeGreaterThan(0.99);
    const mixed = mixCraterExcavation(
      { lava: 1, upper: 0, lower: 0, mantle: 0 },
      col, 25e3, 1000, 3500, 1.62, false, 1,
    );
    expect(mixed.upper + mixed.lower + mixed.mantle).toBeGreaterThan(0.5);
  });
});

describe('optics, neutron, radar and remote sensing probes', () => {
  it('reproduces lunar space weathering darkening, neutron absorption and radar permittivity contrasts', () => {
    const mare = normativeMinerals({ SiO2: 46, TiO2: 2.6, Al2O3: 13.5, FeO: 16.3, MgO: 10, CaO: 10.7, Na2O: 0.45, K2O: 0.2 });
    const fresh750 = reflectanceAt(mare, LUNAR_SOIL_OPTICS, 0, 0.75);
    const mature750 = reflectanceAt(mare, LUNAR_SOIL_OPTICS, 1, 0.75);
    expect(mature750).toBeLessThan(fresh750);
    expect(mature750).toBeGreaterThan(0.05);
    expect(mature750).toBeLessThan(0.16);

    const anorthElems = elementsOfMix({ anorthite: 1 });
    const ilmeniteElems = elementsOfMix({ anorthite: 0.8, ilmenite: 0.2 });
    expect(thermalNeutronAbsorptionCm2G(ilmeniteElems)).toBeGreaterThan(1.8 * thermalNeutronAbsorptionCm2G(anorthElems));
    expect(epithermalNeutronRate(elementShareOfMix({ anorthite: 1 }, 'H'))).toBeCloseTo(1, 12);
    expect(epithermalNeutronRate(elementShareOfMix({ waterIce: 0.5, anorthite: 0.5 }, 'H'))).toBeLessThan(0.35);

    const iceRadar = radarSignature({ waterIce: 1 }, 0.3, 0.2);
    const rockRadar = radarSignature(mare, 0.05, 0.2);
    const metalRadar = radarSignature({ kamacite: 1 }, 0.05, 0.2);
    expect(metalRadar.permittivity).toBeGreaterThan(rockRadar.permittivity);
    expect(rockRadar.permittivity).toBeGreaterThan(iceRadar.permittivity);

    expect(strengthRelOfMix(mare)).toBeGreaterThan(0.8);
    expect(strengthRelOfMix({ waterIce: 1 })).toBeLessThan(0.08);
    expect(christiansenUmOfMix({ forsterite: 1 })).toBeGreaterThan(christiansenUmOfMix({ enstatite: 1 }));
    expect(densityKgM3OfMix(mare)).toBeGreaterThan(2900);
    expect(MINERALS.waterIce.densityGCm3).toBeCloseTo(0.92, 2);
  });
});
