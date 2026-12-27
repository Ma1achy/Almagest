import { expect, it } from 'vitest';
import { atomicMassU as atom, elements, emptyInventory, inventory, totalMass } from '../../../../../src/universe/elements';
import { solar } from '../../../../../src/universe/time/solar';
import { birthDisc, discAt } from '../../../../../src/universe/systems/orbits/birth-disc';
import { Chance } from '../../../../../src/universe/systems/chance';
import { condensates, freezeK } from '../../../../../src/universe/systems/orbits/condensation';
import { lineKey } from '../../../../../src/universe/systems/discs/fronts';
import { gather } from '../../../../../src/universe/systems/orbits/gather';
import { ingredients, retain } from '../../../../../src/universe/systems/discs/ingredients';
import { supply } from '../../../../../src/universe/systems/orbits/supply';

const disc = birthDisc(1, 4.6, solar);

it('counts each named element once and gives each layer independent storage', () => {
  const empty = emptyInventory();
  expect(Object.keys(empty)).toEqual(elements);
  for (const e of elements) {
    const single = inventory(k => Number(k === e));
    expect(single[e]).toBe(1);
    expect(totalMass(single)).toBe(1);
    empty[e] = 1;
  }
  expect(totalMass(emptyInventory())).toBe(0);
});

it('moves each carrier across its own front without consuming the same atom twice', () => {
  expect(disc.sootLineAu).toBeGreaterThan(disc.rockLineAu);
  expect(disc.sootLineAu).toBeLessThan(disc.waterLineAu);
  expect(freezeK.soot).toBeGreaterThanOrEqual(400);
  expect(freezeK.soot).toBeLessThanOrEqual(500);
  for (const phase of condensates) {
    const radiusAu = disc[lineKey(phase)];
    const before = discAt(disc, .999 * radiusAu), at = discAt(disc, radiusAu);
    expect(at.temperatureK).toBeCloseTo(freezeK[phase], 10);
    expect(totalMass(at.solid)).toBeGreaterThan(totalMass(before.solid));
    for (const e of elements) {
      expect(at.solid[e] - before.solid[e]).toBeCloseTo(disc[phase][e], 14);
      expect(at.solid[e] + at.gas[e]).toBeCloseTo(solar[e], 14);
    }
  }
  expect(disc.rock.C + disc.rock.N + disc.rock.S).toBe(0);
  expect(disc.sulphideLineAu).toBeLessThan(disc.sootLineAu);
  expect(disc.co2.O / atom.O).toBeCloseTo(2 * disc.co2.C / atom.C, 14);
  expect(disc.ammonia.H / atom.H).toBeCloseTo(3 * disc.ammonia.N / atom.N, 14);
  expect(disc.nitrogen.N).toBeGreaterThan(.5 * solar.N);
  expect(disc.co.C + disc.co2.C).toBeGreaterThan(.5 * solar.C);
  const dry = discAt(disc, 1).solid;
  expect(dry.C / totalMass(dry)).toBeGreaterThan(.03);
  expect(dry.C / totalMass(dry)).toBeLessThan(.05);
});

it('respects the limiting reagent for FeS, CO, CO₂, methane, ammonia and water', () => {
  for (const mix of [{ ...solar, Fe: solar.Fe / 100 }, { ...solar, O: solar.O / 10 }, { ...solar, H: 1e-6 }]) {
    const d = birthDisc(1, 4.6, mix);
    const { solid, gas } = discAt(d, d.nitrogenLineAu);
    expect(solid.S / atom.S).toBeLessThanOrEqual(mix.Fe / atom.Fe);
    for (const e of elements) {
      expect(solid[e]).toBeGreaterThanOrEqual(0);
      expect(solid[e] + gas[e]).toBeCloseTo(mix[e], 14);
    }
  }
});

it('mixes a single outer column into the local column, even when both have organics', () => {
  const c = new Chance(1);
  const edges = [disc.waterLineAu, disc.ammoniaLineAu, disc.co2LineAu, disc.settlingAu];
  const tail = (au: number) => Math.exp(-au / disc.scaleAu);
  const donor = inventory(() => 0);
  for (let j = 1; j < edges.length; j++) {
    const a = edges[j - 1]!, b = edges[j]!, zone = discAt(disc, (a + b) / 2);
    const weight = (tail(a) - tail(b)) / (tail(disc.waterLineAu) - tail(disc.settlingAu));
    for (const e of elements) donor[e] += weight * zone.solid[e];
  }
  for (const orbitAu of [.1, 1]) {
    const local = discAt(disc, orbitAu).solid;
    for (const wet of [0, 1]) {
      const p = gather(disc, orbitAu, 'rocky', c, 0, wet);
      if (wet) expect(p.delivered).toBeGreaterThan(0);
      else expect(p.delivered).toBe(0);
      for (const e of elements) {
        const expected = (1 - p.delivered) * local[e] + p.delivered * donor[e];
        expect(p.grains[e] * p.solids).toBeCloseTo(expected, 14);
        expect(p.gas[e] * p.vapour + expected).toBeCloseTo(solar[e], 14);
      }
    }
  }
});

it('limits the outer supply and closes retained and lost mass against the actual input', () => {
  const c = new Chance(1);
  const outer = ingredients(c, 'icy', 0, 30, disc, 1, 1);
  const request = { ...outer, parentKg: disc.massKg };
  expect(supply(disc, [request])).toBeCloseTo(Math.exp(-disc.co2LineAu / disc.scaleAu)
    - Math.exp(-disc.settlingAu / disc.scaleAu), 14);
  for (const orbitAu of [.1, 1, 5, 30]) {
    const sample = ingredients(c, 'rocky', 0, orbitAu, disc, 1, 4);
    const mix = retain(sample, 4, orbitAu ** -2, 278 / Math.sqrt(orbitAu), 4.6);
    for (const e of elements) {
      const input = sample.grains[e] * (1 - sample.initialGas) + sample.gas[e] * sample.initialGas;
      expect((mix.elements[e] + mix.lostPerKg[e]) * (1 - mix.lost)).toBeCloseTo(input, 13);
    }
    expect(totalMass(mix.elements)).toBeCloseTo(1, 13);
    expect(totalMass(mix.lostPerKg) * (1 - mix.lost)).toBeCloseTo(mix.lost, 13);
  }
});

it('loses delivered organics and sulphur on a hot body even without metal segregation', () => {
  const sample = ingredients(new Chance(1), 'rocky', 0, .1, disc, 1, .001);
  const mix = retain(sample, .001, 100, 880, 4.6);
  expect(totalMass(mix.core)).toBe(0);
  for (const e of ['C', 'N', 'S'] as const) {
    expect(sample.grains[e]).toBeGreaterThan(0);
    expect(mix.elements[e]).toBe(0);
    expect(mix.lostPerKg[e]).toBeCloseTo(mix.gatheredPerKg[e], 14);
  }
});
