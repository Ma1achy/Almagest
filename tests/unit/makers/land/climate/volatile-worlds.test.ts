import { expect, it } from 'vitest';
import { atomsPerH, totalMass, type Inventory } from '../../../../../src/universe/elements';
import { solar } from '../../../../../src/universe/time/solar';
import { birthDisc } from '../../../../../src/universe/systems/orbits/birth-disc';
import { Chance } from '../../../../../src/universe/systems/chance';
import { ingredients, retain, type Sort } from '../../../../../src/universe/systems/discs/ingredients';
import { differentiate } from '../../../../../src/universe/systems/air/layers';
import { planet } from '../../../../../src/universe/systems/air/planet';
import { EARTH_KG, SUN_KG } from '../../../../../src/universe/systems/record';

const disc = birthDisc(1, 4.6, solar);

// source: solar luminosity and age as in systems/make. Solve only for the mass before losses.
function world(sort: Sort, orbitAu: number, finalEarth: number) {
  const c = new Chance(1), spec = { seed: 1, mass: 1, age: 4.6, metals: 0 };
  const make = (m: number) => {
    const sample = ingredients(c, sort, 0, orbitAu, disc, 1, m);
    return planet(c, { sort, own: 0, a: orbitAu, m, e: 0, sample }, 1, 'A', SUN_KG, 3.828e26, spec, 0, 0);
  };
  let body = make(finalEarth);
  for (let i = 0; i < 8; i++) body = make(finalEarth / (1 - body.mix!.lost));
  expect(body.mass / EARTH_KG / finalEarth).toBeCloseTo(1, 4);
  return body;
}

function compare(ours: number, reference: number, factor: number, name: string) {
  expect(Math.max(ours / reference, reference / ours), name).toBeLessThan(factor);
}

function bulk(ours: Inventory, percent: Partial<Inventory>, factor: number) {
  for (const el of Object.keys(percent) as (keyof Inventory)[]) compare(100 * ours[el], percent[el]!, factor, el);
}

it('matches eleven bulk Earth estimates within a factor of two at one AU', () => {
  const mix = world('rocky', 1, 1).mix!;
  // source: McDonough (2003) compositional model of Earth, rounded mass %, from memory.
  // C and N are poorly constrained bulk estimates, not direct measurements.
  bulk(mix.elements, { Fe: 32, O: 29.7, Si: 16.1, Mg: 15.4, Ca: 1.71, Al: 1.59,
    Ni: 1.82, Na: .18, S: .635, C: .073, N: .0025 }, 2);
  const { core, mantle, crust } = mix.layers;
  expect(core.S / totalMass(core)).toBeLessThan(.03);
  for (const e of ['C', 'N', 'S'] as const) {
    expect(core[e] / totalMass(core)).toBeGreaterThan(mantle[e] / totalMass(mantle));
    expect(crust[e]).toBeGreaterThan(0);
    expect(mix.lostPerKg[e]).toBeGreaterThan(0);
  }
});

it('checks the lower pressure, sulphur-rich Mars against a bulk Mars model', () => {
  // source: Mars mass and semimajor axis (NASA fact sheet), Wänke & Dreibus bulk model,
  // rounded from memory. Spread between models, particularly Na and S, motivates 2.5×.
  const mix = world('rocky', 1.524, .107).mix!;
  bulk(mix.elements, { Fe: 27, O: 33, Si: 17, Mg: 14, Ca: 1.4, Al: 1.3, Ni: 1.6, Na: .36, S: 3 }, 2.5);
});

it('checks an icy, Callisto-mass body at Jupiter against Galileo density and ice estimates', () => {
  // source: Galileo gravity and radius, Callisto ~1834 kg/m³, roughly half water by mass
  // in rock–ice interior models (from memory). No measured bulk C or N.
  const body = world('icy', 5.2, .018), mix = body.mix!;
  compare(body.mass / (4 * Math.PI * body.radius ** 3 / 3), 1834, 1.5, 'density');
  compare(mix.water, .5, 2, 'water');
  // source: CI carbon 3–5% of dry mass (task); primitive grains keep organics.
  expect(mix.elements.C / (1 - mix.water)).toBeGreaterThan(.03);
  expect(mix.elements.C / (1 - mix.water)).toBeLessThan(.05);
});

it('checks the Jovian envelope separately from its deep interior', () => {
  // source: Galileo He (von Zahn et al.), C/H and S/H (Wong et al.), Juno deep NH3
  // (~4e-4 per H2, Bolton et al.), from memory. Allow 4× for trace enrichment.
  const mix = world('giant', 5.2, 317.83).mix!;
  const air = mix.layers.air;
  compare(air.He / (air.He + air.H), .238, 1.25, 'He in H and He');
  compare(atomsPerH(air, 'C'), 1.19e-3, 4, 'C/H');
  compare(atomsPerH(air, 'N'), 2.04e-4, 4, 'N/H');
  compare(atomsPerH(air, 'S'), 4.45e-5, 4, 'S/H');
  expect(air.S).toBeGreaterThan(0);
  expect(mix.gas).toBeLessThan(totalMass(air));
});

it('withdraws the secondary atmosphere only once even when the same assembly is inspected twice', () => {
  const body = world('rocky', 1, 1);
  const sample = ingredients(new Chance(1), 'rocky', 0, 1, disc, 1, 1);
  const retained = retain(sample, 1, 1, 278, 4.6);
  const before = structuredClone(retained);
  const read = () => differentiate(body, retained, 4.6, { world: 1, light: 1 });
  const first = read();
  expect(first.layers.air.C).toBeGreaterThan(0);
  expect(first.layers.air.C + first.layers.mantle.C).toBeCloseTo(before.mantle.C, 14);
  expect(read()).toEqual(first);
  expect(retained).toEqual(before);
});
