import { expect, it } from 'vitest';
import { groundCauses } from '../../../../../src/kinds/land/planet/living/ground/changes';
import { gridOf } from '../../../../../src/makers/land/climate';
import { globeOf } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { geologySoon } from '../../../../../src/makers/land/terrain/geology';
import { livingPlanet } from '../../../../../src/makers/land/planet-sites/living/of-body';
import { wet } from '../../../../../src/makers/land/planet-sites/wet';
import { buildWorldProfile, placeMatter } from '../../../../../src/makers/land/minerals';
import type { GroundAt } from '../../../../../src/makers/land/minerals/world-profile';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { valueOf } from '../../../names/value';
import { insideInputFromBody, solveInside } from '../../../../../src/makers/cosmos/interiors/face';
import { worldPast } from '../../../../../src/makers/cosmos/interiors/past/history';
import { surfacePast } from '../../../../../src/makers/cosmos/interiors/past/surface';
import { spaceAtOf } from './space';
import { facesFor } from '../../../../../src/session/plug/faces';
import ages from '../../../../../src/session/ages/plug';
import births from '../../../../../src/universe/births/plug';
import interiors from '../../../../../src/makers/cosmos/interiors/plug';
import deep from '../../../../../src/session/deep-field/plug';
import climates from '../../../../../src/session/world-fields/climate/plug';
import { NONE } from '../../../../../src/universe/common';
import type { PastAsked } from '../../../../../src/makers/cosmos/interiors/past/record';

const worlds: PastAsked[] = [];
for (let seed = 1; worlds.length < 200; seed++) {
  const system = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 });
  const planets = system.bodies.filter(body => body.kind === 'planet').slice(0, 200 - worlds.length);
  worlds.push(...planets.map(body => ({ system, body })));
}

it.each(Array.from({ length: 8 }, (_, i) => i * 25))('keeps 25 seeded worlds consistent starting at world %i', async start => {
  const count = { age: 0, heat: 0, tectonics: 0, water: 0, pressure: 0, warmth: 0, aqueousOre: 0 };
  const unequal = (a: number, b: number) => Math.abs(a - b) > 1e-8 * Math.max(1, Math.abs(a), Math.abs(b));
  const batch = worlds.slice(start, start + 25);
  for (const world of batch) {
    const { system, body } = world;
    const past = valueOf(await worldPast(world, spaceAtOf(world)));
    const dated = valueOf(surfacePast(past, 0n));
    const { now } = dated;
    const inside = valueOf(solveInside(insideInputFromBody(system, body)));
    const planet = livingPlanet(system, body);
    if (unequal(now.ageGyr, planet.age)) count.age++;
    if (unequal(now.heatWm2, inside.heat.surfaceFluxWm2)) count.heat++;
    if (now.tectonics !== inside.heat.tectonicRegime) count.tectonics++;
    if ((now.sea === 'liquid') !== wet(planet)) count.water++;
    if (unequal(now.airPa, planet.pressure)) count.pressure++;
    if (unequal(now.warmthK, planet.warmth)) count.warmth++;
    if (!wet(planet)) {
      let groundAt: GroundAt | undefined;
      if (body.make === 'sea') {
        valueOf(await geologySoon());
        const globe = globeOf(planet, body.radius);
        groundAt = direction => groundCauses(planet, globe, direction);
      }
      const profile = valueOf(buildWorldProfile({ ...world, moment: 0n, groundAt, past: dated }));
      expect(profile.ageGyr).toBeCloseTo(now.ageGyr);
      expect(profile.pressurePa).toBeCloseTo(now.airPa);
      expect(profile.warmthK).toBeCloseTo(now.warmthK);
      if (!dated.formerSeas.length) {
        const dir = [1, 0, 0] as const;
        const rock = valueOf(placeMatter(profile, { dir, ground: groundAt?.(dir), temperatureK: planet.warmth, rainMYr: 0, runoffMYr: 0 }));
        if (rock.ores.deposits.some(ore => ore.kind === 'evaporite-salt')) count.aqueousOre++;
      }
    }
  }
  expect(batch).toHaveLength(25);
  expect(count).toEqual({ age: 0, heat: 0, tectonics: 0, water: 0, pressure: 0, warmth: 0, aqueousOre: 0 });
  if (process.env.WORLD_AUDIT === '1') console.log(JSON.stringify({ start, count }));
}, 120_000);

it('uses the dated warmth as the reference for the climate of the reported sea world', async () => {
  const take = facesFor([ages, births, interiors, deep, climates], { seed: 1, how: NONE })({
    id: 'world-agreement', name: 'World agreement', ticket: 'test', reads: ['worldPast', 'climate', 'crust'],
  });
  const asked = { address: '10/35/-9/-16/0>9/0/1/1/69>A1', moment: 0n };
  const history = valueOf(await valueOf(await take('worldPast')).of(asked));
  const then = valueOf(history.at(0n));
  const climate = valueOf(await valueOf(await take('climate')).of(asked));
  expect(climate.referenceWarmthK).toBe(then.warmthK);
  const crust = valueOf(await valueOf(await take('crust')).of(asked));
  const recipe = crust.surface!;
  const globe = globeOf(recipe.planet!, recipe.radiusM);
  expect(crust.grid).toBe(globe.crust);
  const solved = globe.seasonal.solution;
  const grid = gridOf(solved.cellsAFace);
  expect(climate.meanSeaLevelK).toBe(grid.mean(solved.meanSeaLevelK));
  const openOceanShare = Math.max(...solved.seaIce.map(ice => grid.mean(solved.seaMask.map((sea, i) => sea * (1 - ice[i]!)))));
  expect(openOceanShare).toBeGreaterThan(0);
  if (process.env.WORLD_AUDIT === '1') console.log(JSON.stringify({ address: asked.address, warmthK: then.warmthK, sea: then.sea, climateK: climate.meanSeaLevelK,
    pressurePa: then.airPa, heatWm2: then.heatWm2, openOceanShare, events: valueOf(history.events()).map(({ moment, ...event }) => event) }));
}, 120_000);
