import { airOf } from '../../../../../../src/session/star-systems/scene';
import { molar, rayleigh } from '../../../../../../src/makers/land/planet-sites/living/record';
import { atmosphere } from '../../../../../../src/universe/systems/air/atmosphere';
import { expect, it } from 'vitest';
import { columnAt } from '../../../../../../src/makers/land/planet-sites/living/column';
import { livingPlanet } from '../../../../../../src/makers/land/planet-sites/living/of-body';
import { crustOf, nutrients } from '../../../../../../src/makers/land/terrain-processes/history/crust';
import { parentRock } from '../../../../../../src/makers/land/terrain-processes/history/minerals';
import { atomicMassU, elements, inventory, totalMass } from '../../../../../../src/universe/elements';
import { makeSystem } from '../../../../../../src/universe/systems/make';
import { seawater } from '../../../../../../src/universe/systems/air/seawater';

it('accounts for salt, carbon and dissolved oxygen at the cost of the solid reservoirs', () => {
  const water = inventory(() => 0), rock = inventory(() => 0), mantle = inventory(() => 0);
  water.O = .89; water.H = .11;
  rock.Na = .005; rock.Cl = .01; rock.Ca = .04;
  mantle.O = 1; mantle.C = 1;
  const at = (co2: number, o2: number, temperatureK = 298) =>
    seawater(water, rock, mantle, { co2, o2 }, 101325, temperatureK, 4.6)!;
  const clear = at(.0004, .21);
  for (const e of elements) {
    expect(clear.sea[e] + clear.crust[e] + clear.mantle[e]).toBeCloseTo(water[e] + rock[e] + mantle[e], 14);
  }
  expect(clear.sea.Na / atomicMassU.Na).toBeCloseTo(clear.sea.Cl / atomicMassU.Cl, 14);
  expect(clear.solution.saltGKg).toBeCloseTo(1000 * (clear.sea.Na + clear.sea.Cl) / totalMass(clear.sea), 12);
  expect(clear.solution.pH).toBeGreaterThan(at(.04, .21).solution.pH);
  expect(clear.solution.oxygenMgKg).toBeGreaterThan(at(.0004, .21, 310).solution.oxygenMgKg);
  expect(at(.0004, 0).solution.oxygenMgKg).toBe(0);
  rock.Cl = 0;
  expect(at(.0004, .21).solution.saltGKg).toBe(0);
});

it('carries the same planet into the air column and the weathered rock', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const system = makeSystem({ seed, mass: 1, age: 4.6, metals: 0, stars: 1, crowd: 8 });
    const b = system.bodies.find(body => body.kind === 'planet' && body.make === 'sea');
    if (!b) continue;
    const p = livingPlanet(system, b), mix = b.mix!;
    expect(p.crust).toEqual(mix.layers.crust);
    expect(p.solution!.saltGKg).toBeGreaterThan(0);
    expect(p.gases).toEqual(mix.gases);
    const base = columnAt(p, 0)!, high = columnAt(p, 10000)!;
    expect(base.pressurePa).toBe(b.air);
    expect(high.h2o).toBeLessThan(base.h2o);
    expect(high.pressurePa).toBeLessThan(base.pressurePa);
    for (const { pressurePa, ...shares } of [base, high]) {
      expect(pressurePa).toBeGreaterThan(0);
      expect(Object.values(shares).reduce((a, b) => a + b)).toBeCloseTo(1, 14);
    }
    const rock = crustOf(p.crust!)!;
    expect(Object.values(rock.minerals).reduce((sum, x) => sum + x, rock.unassigned)).toBeCloseTo(1, 13);
    const noIron = { ...p.crust!, Fe: 0 };
    expect(crustOf(noIron)!.minerals.magnetite).toBe(0);
    expect(parentRock(p.crust, {})).not.toEqual(parentRock(noIron, {}));
    expect(nutrients(rock.shares, 283, 0).calcium).toBe(0);
    expect(nutrients(rock.shares, 283, 1).magnesium).toBeCloseTo(rock.shares.Mg, 13);
    expect(nutrients(rock.shares, 298, 1).calcium).toBeGreaterThan(rock.shares.Ca);
    return;
  }
  throw Error('Check why a solar sample has no sea worlds');
});

it('uses the available carbon and nitrogen for a dry world and its scattering', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const system = makeSystem({ seed, mass: 1, age: 4.6, metals: 0, stars: 1, crowd: 8 });
    const b = system.bodies.find(body => body.kind === 'planet' && body.make === 'rock' && body.air > 50 && body.air < 2e5);
    if (!b) continue;
    const { elements, gases, layers } = b.mix!;
    const scene = airOf(system, b)!;
    expect(scene.molarKg).toBe(molar(gases));
    expect(scene.rayleighM2).toBe(rayleigh(gases));
    expect(layers.air.C).toBeGreaterThan(0);
    const depleted = { ...elements, C: 0, N: elements.N + elements.C };
    const result = atmosphere(b, depleted, 0, inventory(() => 0));
    expect(result.gases.co2 ?? 0).toBe(0);
    expect(totalMass(result.air)).toBe(result.air.N);
    return;
  }
  throw Error('Check why a solar sample has no dry worlds with air');
});
