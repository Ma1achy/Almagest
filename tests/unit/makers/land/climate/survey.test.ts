import { describe, expect, it } from 'vitest';
import { gridOf } from '../../../../../src/makers/land/climate';
import { globe } from '../../../../../src/makers/land/planet-sites/living/globe';
import { livingPlanet } from '../../../../../src/makers/land/planet-sites/living/of-body';
import { wet, WORLDS, type Planet } from '../../../../../src/makers/land/planet-sites/living/record';
import { makeSystem } from '../../../../../src/universe/systems/make';

function summary(planet: Planet, radiusM: number) {
  const { solution } = globe({ ...planet, rivers: false }, radiusM).seasonal;
  const grid = gridOf(solution.cellsAFace);
  const edge = (month: number, hemisphere: number) => {
    let extent = 0;
    for (let i = 0; i < grid.c; i++) {
      if (hemisphere * grid.lat[i]! > 0 && solution.seaMask[i]! > 0.5 && solution.seaIce[month]![i]! >= 0.15) {
        extent += grid.area[i]!;
      }
    }
    // source: NSIDC Sea Ice Index, extent at 15% concentration, expressed as an equal-area polar cap.
    return Math.asin(Math.max(0, 1 - extent / (2 * Math.PI))) * 180 / Math.PI;
  };
  return {
    warmthK: grid.mean(solution.meanTempK),
    rainMPerYear: grid.mean(solution.annualRainMYr),
    iceEdgeDeg: [edge(2, 1), edge(8, 1), edge(1, -1), edge(8, -1)],
  };
}

function seededWorlds() {
  const worlds = [];
  for (let seed = 1; worlds.length < 20 && seed <= 180; seed++) {
    const system = makeSystem({ seed, mass: seed % 3 ? 0.9 : 0.35, age: 4.5, metals: 0 });
    for (const body of system.bodies) {
      if (body.make !== 'sea') continue;
      const planet = livingPlanet(system, body);
      if (!wet(planet)) continue;
      worlds.push({ seed, body: body.id, planet, radiusM: body.radius });
      break;
    }
  }
  return worlds;
}

function verify(world: ReturnType<typeof summary>): void {
  expect(world.warmthK).toBeGreaterThan(0);
  expect(world.warmthK).toBeLessThan(Infinity);
  expect(world.rainMPerYear).toBeGreaterThanOrEqual(0);
  expect(world.rainMPerYear).toBeLessThan(Infinity);
  for (const edge of world.iceEdgeDeg) {
    expect(edge).toBeGreaterThanOrEqual(0);
    expect(edge).toBeLessThanOrEqual(90);
  }
}

describe('seeded climate survey', () => {
  const selected = seededWorlds();
  const worlds: ({ seed: number; body: string } & ReturnType<typeof summary>)[] = [];

  it('selects wet worlds from twenty distinct seeded systems', () => {
    expect(selected).toHaveLength(20);
  });

  it.each(selected)('measures warmth, rain and sea ice in system $seed', ({ seed, body, planet, radiusM }) => {
    const world = summary(planet, radiusM);
    verify(world);
    worlds.push({ seed, body, ...world });
  }, 60_000);

  it('measures the same fields for the Earth preset', () => {
    const earth = summary(WORLDS.wet, 6.371e6);
    verify(earth);
    if (process.env.CLIMATE_SURVEY === '1') console.log(JSON.stringify({ worlds, earth }));
  }, 60_000);
});
