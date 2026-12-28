import { expect, it } from 'vitest';
import { birthGas } from '../../../../../../src/makers/cosmos/galaxy/physics/birth-gas';
import { ISM_OFFSET } from '../../../../../../src/makers/cosmos/galaxy/physics/abundances';
import { clusterGas } from '../../../../../../src/makers/cosmos/galaxy/physics/cluster-gas';
import { galaxyInput } from '../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model';
import { GalaxyPotential } from '../../../../../../src/makers/cosmos/galaxy/physics/potential';
import { drawnParams } from '../../../../../../src/makers/cosmos/galaxy/catalogue/census-drawn';
import { MILKY_WAY } from '../../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { oh12 } from '../../../../../../src/makers/cosmos/galaxy/physics/gas/light/metallicity';
import { lineAbundance } from '../../../../../../src/makers/cosmos/galaxy/physics/gas/light/line-abundance';
import { nebularLines } from '../../../../../../src/makers/cosmos/galaxy/physics/gas/light/nebula';
import { sampleSpace } from '../../../../../../src/universe/census/population';
import { solar } from '../../../../../../src/universe/time/solar';
import { atomsPerH, elements, inventory, totalMass, type Inventory } from '../../../../../../src/universe/elements';
import { birthDisc, discAt } from '../../../../../../src/universe/systems/orbits/birth-disc';
import { escapedShare } from '../../../../../../src/universe/systems/air/escape';
import { makeSystem } from '../../../../../../src/universe/systems/make';
import { EARTH_KG } from '../../../../../../src/universe/systems/record';
import { photosphere } from '../../../../../../src/kinds/cosmos/star/sun/photosphere';
import { starLight } from '../../../../../../src/kinds/cosmos/star/sun/light';
import { readSystem } from '../../../../../../src/session/star-systems/system';
import { specIn } from '../../../../../../src/universe/common';

function closed(mix: Inventory) {
  expect(elements.every(e => mix[e] >= 0 && Number.isFinite(mix[e]))).toBe(true);
  expect(totalMass(mix)).toBeCloseTo(1, 13);
}

it('keeps current oxygen and stellar metals and integrates only births before the requested age in 100 census galaxies', () => {
  const sample = sampleSpace(0, 100, 1, 10, 14.5, false);
  expect(sample).toHaveLength(100);
  const distance = ({ galaxy: g }: typeof sample[number]) => Math.hypot(Math.log(g.stars / MILKY_WAY.stellarMassMsun),
    Math.log(g.discScale / MILKY_WAY.thinDisc.scaleLengthKpc), Math.log(g.sfr / MILKY_WAY.sfrMsunPerYr));
  const analogue = sample.slice().sort((a, b) => distance(a) - distance(b))[0]!;
  for (const row of sample) {
    const g = row.galaxy, before = [g.oxygen, g.metals];
    const params = drawnParams(g), profiles = new GalaxyPotential(galaxyInput(params, true)).profiles!;
    expect([g.oxygen, g.metals]).toEqual(before);
    for (const radius of [0, profiles.rd, profiles.r25]) {
      const now = birthGas(profiles, radius)!, first = birthGas(profiles, radius, params.births![0]!.oldGyr - .001)!;
      closed(now.elements);
      closed(first.elements);
      expect(now.oh).toBeCloseTo(oh12(profiles, radius), 12);
      expect(12 + Math.log10(atomsPerH(now.elements, 'O'))).toBeCloseTo(now.oh + ISM_OFFSET, 12);
      expect(first.delayed + first.winds).toBe(0);
      for (const e of ['Fe', 'Ni', 'N', 'C'] as const) {
        expect(now.elements[e] / now.elements.O).toBeGreaterThan(first.elements[e] / first.elements.O);
      }
    }
    if (row === analogue) {
      const local = birthGas(profiles, MILKY_WAY.r0Kpc, 4.6)!.elements;
      const offsets = inventory(e => Math.log10(local[e] / solar[e]));
      console.log('Nearest by stellar mass, scale and birth rate', g.stars, g.discScale, g.sfr, offsets);
      // source: three times the cluster scatter in cluster-gas, comparison in dex
      for (const e of elements) expect(Math.abs(offsets[e]), e).toBeLessThan(.15);
      const cloud = clusterGas(profiles, 8.2, 4.6, 42)!;
      expect(cloud).not.toEqual(clusterGas(profiles, 8.2, 4.6, 43));
      expect(cloud).toEqual(clusterGas(profiles, 8.2, 4.6, 42));
    }
  }
}, 120000);

it('freezes rock, then water, then CO and preserves every atom in each annulus', () => {
  const disc = birthDisc(1, 4.6, solar);
  const young = birthDisc(1, .001, solar);
  expect(young.massKg).toBeGreaterThan(disc.massKg);
  expect(young.waterLineAu).toBeGreaterThan(disc.waterLineAu);
  const fronts = [disc.rockLineAu, disc.waterLineAu, disc.coLineAu];
  for (const [i, radius] of fronts.entries()) {
    const before = discAt(disc, radius * .999), at = discAt(disc, radius);
    expect(at.temperatureK).toBeCloseTo([1400, 170, 20][i]!, 10);
    expect(before.surfaceKgM2).toBeGreaterThan(at.surfaceKgM2);
    expect(at.pressurePa).toBeGreaterThan(0);
    const frozen = [disc.rock, disc.water, disc.co][i]!;
    for (const e of elements) {
      expect(at.solid[e] - before.solid[e]).toBeCloseTo(frozen[e], 14);
      expect(at.solid[e] + at.gas[e]).toBeCloseTo(solar[e], 14);
      expect(at.solid[e] >= 0 && at.gas[e] >= 0).toBe(true);
    }
  }
  const loss = escapedShare(1, 1, 1, 1);
  expect(escapedShare(2, 1, 1, 1)).toBeLessThan(loss);
  expect(escapedShare(1, 1, 2, 1)).toBeGreaterThan(loss);
  expect(escapedShare(1, 1, 1, 2)).toBeGreaterThan(loss);
});

it('leaves no large or wet worlds at very low iron and carries metal changes through a saved star', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const star = makeSystem({ seed, stars: 1, mass: .8, age: 12, metals: -3 });
    for (const world of star.bodies.filter(b => b.kind === 'planet')) {
      expect(world.mass).toBeLessThan(EARTH_KG);
      expect(world.mix!.water).toBeLessThan(5e-5);
    }
  }
  const spec = { seed: 2, mass: 1, age: 4.6, metals: 0, elements: solar, at: [0, 0, 0] };
  const saved = readSystem(JSON.parse(JSON.stringify(spec)))!;
  expect(saved.elements).toEqual(solar);
  expect(readSystem({ ...spec, elements: { ...solar, H: -1 } })).toBeNull();
  const changed = specIn(saved, { imagined: 0, peoples: 0, metals: -.5 });
  closed(changed.elements!);
  expect(atomsPerH(changed.elements!, 'Fe') / atomsPerH(solar, 'Fe')).toBeCloseTo(10 ** -.5, 13);
});

it('uses the inherited donors and helium in the surface job and the cloud nitrogen in the line grid', () => {
  const richer = { ...solar, He: solar.He + .01, H: solar.H - .01 - solar.Na, Na: solar.Na * 2 };
  const a = photosphere(solar), b = photosphere(richer);
  expect(b.sodium).toBeGreaterThan(2 * a.sodium);
  expect(b.helium).toBeGreaterThan(a.helium);
  const surface = (mix: Inventory) => starLight.jobs.surface.run({ teff: 5500, logg: 4.4, feh: 0, elements: mix });
  expect(surface(solar).light).not.toEqual(surface(richer).light);
  const lines = (mix: Inventory) => nebularLines({ oh: 8.69, ageYr: 2e6, log10U: -3, neCm3: 10, q: 1e50,
    abundance: lineAbundance(8.69, mix) });
  const normal = lines(solar), twice = lines({ ...solar, N: 2 * solar.N, He: solar.He - solar.N });
  expect(twice.NII6584 / normal.NII6584).toBeCloseTo(2, 12);
  expect(twice.OIII5007).toBe(normal.OIII5007);
});
