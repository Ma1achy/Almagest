import { describe, expect, it } from 'vitest';
import { direction } from '../../../../../src/core/math/cube';
import { MINERALS, MINERAL_ATOMIC_MASS_U, MINERAL_CONTENT, MINERAL_NAMES, christiansenUmOfMix, densityKgM3OfMix, elementIndexOf, elementShareOfMix, elementsOfMix, inventoryOfMix, parseFormula, strengthRelOfMix } from '../../../../../src/makers/land/minerals/catalogue';
import { type OxideKey, type OxideRock, batchMelt, differentiateCrust, meltResidue, normativeMinerals, oxidesFromInventory, scaleOxides } from '../../../../../src/makers/land/minerals/norm';
import { LUNAR_SOIL_OPTICS, epithermalNeutronRate, radarSignature, reflectanceAt, thermalNeutronAbsorptionCm2G } from '../../../../../src/makers/land/minerals/optics';
import { placeMatter } from '../../../../../src/makers/land/minerals/place';
import { radiationAtPlace } from '../../../../../src/makers/land/minerals/radiation';
import { resourcesAt } from '../../../../../src/makers/land/minerals/resources';
import { stableIceShares } from '../../../../../src/makers/land/minerals/soil-ores';
import { centralPeakDepthM, crustColumn, excavatedShares, excavationDepthM, layerAtDepth, mixCraterExcavation } from '../../../../../src/makers/land/minerals/strata';
import { type GroundCauses, buildWorldProfile, rawProvinceWeights } from '../../../../../src/makers/land/minerals/world-profile';
import { fieldList } from '../../../../../src/search/field/list';
import { fieldOf, fields, readField } from '../../../../../src/search/fields';
import { FieldSource, fieldSite } from '../../../../../src/search/field/site';
import { YEAR_S, moment, steps } from '../../../../../src/universe/time/clock';
import { elements, emptyInventory, totalMass } from '../../../../../src/universe/elements';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { oxygenHistory } from '../../../../../src/universe/systems/air/oxygen';
import { seawater } from '../../../../../src/universe/systems/air/seawater';
import { EARTH_KG, EARTH_M, worldSeed, type Body } from '../../../../../src/universe/systems/record';

const gyrMoment = (gyr: number) => moment(steps(gyr * 1e9 * YEAR_S));
const dry = (): GroundCauses => ({ land: 0.4, low: 0.6, range: 0.1, dry: 0.3, ice: 0 });
const temperate = { temperatureK: 285, rainMYr: 0.9, runoffMYr: 0.4, slope: 0.04, ground: dry() };
const half = (x: number) => 0.5 + 0.5 * Math.sin(x);
const varied = ([x, y, z]: readonly [number, number, number]): GroundCauses => ({ land: half(3 * x + y), low: half(4 * y - z), range: half(5 * z), dry: half(2 * x - 3 * z), ice: z * z > 0.8 ? 1 : 0 });
const systems = Array.from({ length: 40 }, (_, i) => makeSystem({ seed: i + 1, mass: 1, age: 4.6, metals: 0, stars: 1, crowd: 8 }));
const seas = systems.flatMap(system => system.bodies.filter(b => b.make === 'sea' && b.mix).map(body => ({ system, body }))).slice(0, 12);
function made(ask: Omit<Parameters<typeof buildWorldProfile>[0], 'groundAt'>) {
  const built = buildWorldProfile({ groundAt: varied, ...ask });
  if (!built.ok) throw Error(built.error.kind);
  return built.value;
}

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

describe('air and sea chemistry over the ages and surface radiation', () => {
  it('has at the date of the record the air and the sea of the record', () => {
    for (const { system, body } of seas) {
      const profile = made({ system, body, moment: 0n }), { mix } = body;
      expect(profile.airSea.pressurePa).toBeCloseTo(body.air, 6);
      expect(profile.airSea.temperatureK).toBeCloseTo(body.warmth, 9);
      // source: the record's distance is rounded to six figures, its carbon dioxide to three
      for (const g of ['co2', 'o2', 'ch4'] as const) expect(Math.abs((profile.airSea.gases[g] ?? 0) - (mix!.gases[g] ?? 0))).toBeLessThanOrEqual(6e-3 * (mix!.gases[g] ?? 0));
      const solution = mix!.solution!;
      for (const key of Object.keys(solution) as (keyof typeof solution)[]) {
        const want = solution[key];
        expect(Math.abs(profile.airSea.sea!.solution[key] - want), key).toBeLessThan(6e-3 * Math.max(0.1, want));
      }
    }
  });

  it('takes from rock and mantle what the sea gains, and loses nothing', () => {
    for (const co2Only of [true, false]) {
      const { layers } = seas.find(x => x.body.mix!.layers.crust.S + x.body.mix!.layers.sea.S > 0)!.body.mix!, gases = co2Only ? { co2: 0.01 } : { co2: 4e-4, o2: 0.2 };
      const water = { ...emptyInventory(), H: layers.sea.H, O: 8 * layers.sea.H }, rock = { ...layers.crust, Cl: layers.sea.Cl };
      const after = seawater(water, rock, layers.mantle, gases, 1e5, 288, 4.6)!;
      for (const e of elements) expect(Math.abs(after.sea[e] + after.crust[e] + after.mantle[e] - water[e] - rock[e] - layers.mantle[e]), e).toBeLessThan(1e-15);
      expect(after.solution.ironMgKg > 0).toBe(co2Only);
      expect(after.solution.sulphateGKg > 0).toBe(!co2Only);
    }
  });

  it('goes through its ages in any order, iron in the sea before the oxygen, and nothing before its making', () => {
    const { system, body } = seas.find(x => oxygenHistory(worldSeed(x.system, x.body), x.system.spec.age).up >= 1 && x.body.warmth > 262)!;
    const at = (ageGyr: number) => made({ system, body, moment: gyrMoment(ageGyr - system.spec.age) }).airSea;
    const now = at(system.spec.age), early = at(0.7), born = at(0.001);
    expect(born.stage).toBe('magma');
    expect(born.steamPa).toBeGreaterThan(1e6);
    expect(early.stage).toBe('anoxic');
    expect(now.stage).toBe('oxic');
    expect(early.sea!.solution.ironMgKg).toBeGreaterThan(0.1);
    expect(now.sea!.solution.ironMgKg).toBe(0);
    expect(early.sea!.solution.sulphateGKg).toBe(0);
    expect(now.sea!.solution.sulphateGKg).toBeGreaterThan(0);
    expect(early.fluxEarth).toBeLessThan(now.fluxEarth);
    expect(at(0.7)).toEqual(early);
    const before = buildWorldProfile({ system, body, moment: gyrMoment(-system.spec.age - 1), groundAt: dry });
    expect(before).toEqual({ ok: false, error: { kind: 'before-formation', ageGyr: expect.any(Number) } });
  });

  it('computes physically distinct surface radiation across airless, Earth-like, radiogenic, and giant-belt worlds', () => {
    const earth = radiationAtPlace({
      pressurePa: 101325, gravityMs2: 9.81, o2Share: 0.21, dipoleSurfaceT: 3e-5, magneticLatRad: 0.4,
      windDensityCm3: 6.5, starFluxWm2: 1361, starTemperatureK: 5772, starAgeGyr: 4.6,
      rockKShare: 0.02, rockThPpm: 8, rockUPpm: 2, ageGyr: 4.6,
    });
    const moon = radiationAtPlace({
      pressurePa: 0, gravityMs2: 1.62, o2Share: 0, dipoleSurfaceT: 0, magneticLatRad: 0,
      windDensityCm3: 6.5, starFluxWm2: 1361, starTemperatureK: 5772, starAgeGyr: 4.6,
      rockKShare: 0.001, rockThPpm: 1, rockUPpm: 0.3, ageGyr: 4.6,
    });
    const europa = radiationAtPlace({
      pressurePa: 0, gravityMs2: 1.31, o2Share: 0, dipoleSurfaceT: 0, magneticLatRad: 0,
      windDensityCm3: 0.25, starFluxWm2: 50, starTemperatureK: 5772, starAgeGyr: 4.6,
      hostGiantDipoleT: 4.2e-4, hostOrbitRadii: 9.4,
      rockKShare: 0, rockThPpm: 0, rockUPpm: 0, ageGyr: 4.6,
    });
    expect(earth.gcrSvYr).toBeLessThan(0.005);
    expect(moon.gcrSvYr).toBeGreaterThan(0.3);
    expect(moon.uvWm2).toBeGreaterThan(earth.uvWm2 * 1.5);
    expect(europa.particleSvYr).toBeGreaterThan(500);
    expect(europa.hazard).toBe('extreme');
    expect(earth.hazard).toBe('low');
  });
});

describe('every kind of body from comet to giant core, mass conservation, ores, ices and soils', () => {
  const makeBody = (overrides: Partial<Body>): Body => ({
    id: 'T1', name: 'Test', kind: 'planet', make: 'rock', about: 'A', orbit: null,
    mass: EARTH_KG, radius: EARTH_M, temperature: 0, day: 86400, tilt: 0.2, lean: 0, turn: 0,
    locked: false, warmth: 260, air: 0, seed: 101,
    ...overrides,
  });

  it('handles every body kind from comet to gas giant core and returns Result errors on bad queries', () => {
    const system = makeSystem({ seed: 1, mass: 1, age: 4.6, metals: 0, stars: 1, crowd: 8 });
    const bodies: Body[] = [
      ...system.bodies.filter(b => b.kind !== 'star'),
      makeBody({ id: 'comet1', kind: 'comet', make: 'soot', mass: 1e14, radius: 3000, warmth: 55 }),
      makeBody({ id: 'ice1', kind: 'moon', make: 'ice', mass: 4.8e22, radius: 1.56e6, warmth: 102 }),
      makeBody({ id: 'io1', kind: 'moon', make: 'rock', mass: 8.9e22, radius: 1.82e6, warmth: 110, tide: 2.2 }),
      makeBody({ id: 'giant1', kind: 'planet', make: 'giant', mass: 1.898e27, radius: 6.99e7, warmth: 125 }),
      makeBody({ id: 'neptune1', kind: 'planet', make: 'neptune', mass: 1.02e26, radius: 2.46e7, warmth: 72 }),
      makeBody({ id: 'cloud1', kind: 'planet', make: 'cloud', mass: 0.82 * EARTH_KG, radius: 0.95 * EARTH_M, warmth: 735, air: 9.2e6 }),
    ];

    for (const body of bodies) {
      const profile = made({ system, body, moment: 0n });
      const sample = placeMatter(profile, { ...temperate, dir: direction(0, 0.2, -0.3) });
      expect(sample.ok, body.id).toBe(true);
      if (!sample.ok) continue;
      expect(sample.value.rock.length).toBeGreaterThan(0);
      expect(sample.value.why.length).toBeGreaterThan(0);
      expect(totalMass(sample.value.elements), body.id).toBeCloseTo(1, 4);
      expect(sample.value.properties.densityKgM3, body.id).toBeGreaterThan(300);

      if (body.make === 'giant' || body.make === 'neptune') {
        const core = placeMatter(profile, { ...temperate, dir: [1, 0, 0], depthShare: 0.96 });
        expect(core.ok).toBe(true);
        if (core.ok) {
          expect(core.value.formation.stratum).toBe('core');
          expect(core.value.properties.densityKgM3).toBeGreaterThan(sample.value.properties.densityKgM3);
        }
      }
    }

    const valid = made({ system, body: makeBody({ id: 'ok' }), moment: 0n });
    const badDir = placeMatter(valid, { ...temperate, dir: [2, 0, 0] });
    expect(badDir.ok).toBe(false);
    if (!badDir.ok) expect(badDir.error.kind).toBe('non-unit-direction');

    const nanDir = placeMatter(valid, { ...temperate, dir: [Number.NaN, 0, 1] });
    expect(nanDir.ok).toBe(false);
    if (!nanDir.ok) expect(nanDir.error.kind).toBe('non-finite-coordinate');

    const badDepth = placeMatter(valid, { ...temperate, dir: [1, 0, 0], depthShare: 1.5 });
    expect(badDepth.ok).toBe(false);
    if (!badDepth.ok) expect(badDepth.error.kind).toBe('invalid-depth-share');
  });

  it('keeps every element of the crust: what all places hold together is what the world has', () => {
    const worlds = [...seas.slice(0, 2), ...systems.flatMap(system => system.bodies.filter(b => b.make === 'rock' && b.mix).map(body => ({ system, body }))).slice(0, 3)];
    expect(worlds.length).toBe(5);
    for (const { system, body } of worlds) {
      const profile = made({ system, body, moment: 0n }), sum = emptyInventory(), n = 6000;
      for (const el of elements) {
        const held = profile.units.reduce((a, u) => a + u.areaShare * u.elements[el], 0);
        expect(Math.abs(held - profile.crust[el]), `${body.id} ${el}`).toBeLessThan(1e-9);
      }
      for (let i = 0; i < n; i++) {
        const z = 1 - (2 * i + 1) / n, a = i * 2.399963, q = Math.sqrt(1 - z * z), dir = [q * Math.cos(a), q * Math.sin(a), z] as const;
        const weights = rawProvinceWeights(profile.regime, profile.seed, profile.heatAxis, dir, 0, varied(dir));
        profile.units.forEach((u, k) => { for (const el of elements) sum[el] += weights[k]! * u.elements[el] / n; });
      }
      for (const el of elements) if (profile.crust[el] > 1e-3) expect(Math.abs(sum[el] / profile.crust[el] - 1), `${body.id} ${el}`).toBeLessThan(0.03);
    }
  });

  it('has no iron and no iron ore anywhere where its crust has none', () => {
    const { system, body } = seas[0]!, { mix } = body, bare = { ...mix!.layers.crust, Fe: 0 };
    const profile = made({ system, body: { ...body, mix: { ...mix!, layers: { ...mix!.layers, crust: bare, sea: { ...mix!.layers.sea, Fe: 0 } } } }, moment: 0n });
    for (const dir of [[0, 1, 0], [1, 0, 0], [0, 0, 1]] as const) {
      const place = resourcesAt(profile, { ...temperate, dir, ground: varied(dir) });
      expect(place.ok && place.value.elements.Fe).toBe(0);
      expect(place.ok && place.value.ores.deposits.some(d => d.kind === 'iron-oxide')).toBe(false);
    }
  });

  it('lays rock of the land on land and rock of the sea floor under the sea', () => {
    const { system, body } = seas[0]!, profile = made({ system, body, moment: 0n });
    const rock = (ground: Partial<GroundCauses>) => { const p = placeMatter(profile, { ...temperate, dir: [1, 0, 0], ground: { land: 1, low: 0, range: 0, dry: 0, ice: 0, ...ground } }); return p.ok && p.value.rockId; };
    expect(rock({ land: 0 })).toBe('oceanic-basalt');
    expect(rock({ range: 1 })).toBe('continental-granite');
    expect(rock({ ice: 1 })).toBe('polar-ice');
  });

  it('distinguishes cold ice stability and warm wet soil fertility from dry frozen rock', () => {
    const warmIces = stableIceShares(300, 101325, { waterIce: 0.5, co2Ice: 0.3, n2Ice: 0.2 });
    const marsPole = stableIceShares(145, 700, { waterIce: 0.5, co2Ice: 0.3, n2Ice: 0.2 });
    const plutoIces = stableIceShares(34, 1, { waterIce: 0.3, co2Ice: 0.2, ch4Ice: 0.2, n2Ice: 0.3 });
    expect(warmIces.totalShare).toBe(0);
    expect(marsPole.shares.waterIce).toBeGreaterThan(0.4);
    expect(marsPole.shares.n2Ice).toBe(0);
    expect(plutoIces.shares.n2Ice).toBeGreaterThan(0.2);

    const seaBody = makeBody({ id: 'wet', make: 'sea', warmth: 288, air: 101325 });
    const { system } = seas[0]!, wetProfile = made({ system, body: seaBody, moment: 0n });
    const warmPlace = placeMatter(wetProfile, { ...temperate, dir: [1, 0, 0], temperatureK: 292, rainMYr: 1.4, runoffMYr: 0.6 });
    const frozenPlace = placeMatter(wetProfile, { ...temperate, dir: [0, 0, 1], temperatureK: 235, rainMYr: 0, runoffMYr: 0 });
    expect(warmPlace.ok && frozenPlace.ok).toBe(true);
    if (warmPlace.ok && frozenPlace.ok) {
      expect(warmPlace.value.soil.fertility).toBeGreaterThan(frozenPlace.value.soil.fertility);
      expect(warmPlace.value.soil.availableCa).toBeGreaterThan(0);
      expect(frozenPlace.value.ices.totalShare).toBeGreaterThan(warmPlace.value.ices.totalShare);
    }
  });
});

describe('field register integration', () => {
  it('exposes mineral, ore, ice, soil, radiation and probe fields with legends and seamless borders', () => {
    const ids = [
      'planet.bodyRegime', 'planet.chemistryStage', 'planet.cosmic', 'planet.seaMagnesium', 'planet.seaFreezing',
      'ground.rock', 'ground.localFe', 'ground.oreKind', 'ground.oreGrade',
      'ground.iceKind', 'ground.iceShare', 'ground.fertility', 'ground.soilPh', 'ground.radiation',
      'ground.uv', 'ground.density', 'ground.strength', 'ground.christiansen', 'ground.neutronAbsorption',
      'ground.epithermal', 'ground.radarPermittivity', 'ground.albedo750',
    ];
    for (const id of ids) {
      const f = fieldOf(id);
      expect(f.sample, id).toBeDefined();
      expect(f.unit.length, id).toBeGreaterThan(0);
    }
    expect(fieldList.find(f => f.id === 'ground.oreKind')?.legend).toContain('iron-oxide');
    expect(fieldList.find(f => f.id === 'planet.bodyRegime')?.legend).toContain('comet');
    expect(fieldList.find(f => f.id === 'planet.chemistryStage')?.legend).toContain('oxic');
    expect(fields.some(f => f.id === 'planet.cosmic' && f.state === 'not in yet')).toBe(false);

    const address = {
      galaxy: { level: 10, cell: [12, -14, -17] as [number, number, number], path: [0] },
      star: [9, 0, 0, 0, 76] as [number, number, number, number, number],
      ticks: '0',
      body: 'A1',
    };
    const host = new FieldSource(1).host(address);
    const left = fieldSite(host, { dir: direction(0, 1 - 1e-9, 0.31) });
    const right = fieldSite(host, { dir: direction(0, 1 + 1e-9, 0.31) });
    for (const id of ['ground.localFe', 'ground.density', 'ground.radiation', 'ground.radarPermittivity', 'ground.fertility']) {
      const a = readField(fieldOf(id), left) as number;
      const b = readField(fieldOf(id), right) as number;
      expect(Number.isFinite(a), id).toBe(true);
      expect(Math.abs(a - b), id).toBeLessThan(1e-5);
    }
    expect(readField(fieldOf('ground.rock'), left)).toEqual(readField(fieldOf('ground.rock'), right));
  }, 240000);
});
