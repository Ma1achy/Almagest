import { expect, it } from 'vitest';
import { CELLS, faceOf } from '../../../../../../../src/core/math/geometry/cube';
import { add, scale, unit, type Vector3 } from '../../../../../../../src/core/math/vec';
import { byName, childOf } from '../../../../../../../src/core/random/chain';
import { FIELDS, sheet, world, type World } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { Traces } from '../../../../../../../src/makers/land/planet-sites/land/ground/traces';

const worlds = () => Array.from({ length: 12 }, (_, i) => {
  const seed = childOf(7, 'world', i);
  return world({ seed, inside: seed, gravity: 3.71, oldestGyr: 3.9 }, 3_389_500);
});

function sample(terrain: World, direction: Vector3, level: number) {
  const { face, u, v } = faceOf(direction), half = CELLS * 2 ** (level - 1);
  const traces = new Traces(4);
  const x = (u + 1) * half, y = (v + 1) * half;
  const actual = sheet({ ...terrain, traces }, face, level, x - 1, y - 1, 3, 3);
  return { baseM: actual.m[4 * FIELDS]!, forms: traces.forms };
}

it('reports the same generated shield and its exact height contribution through both plate samplers', () => {
  const terrain = worlds().find(world => world.inside.shields.length > 0)!;
  const [first, ...shields] = terrain.inside.shields, seed = byName(terrain.seed, 'land', 'shield volcano/0');
  const without = { ...terrain, inside: { ...terrain.inside, shields } };
  const at = (level: number) => {
    const own = sample(terrain, first!.at, level);
    const base = sample(without, first!.at, level);
    const source = own.forms.find(form => form.id === 'shield volcano' && form.seed === seed);
    expect(source).toBeDefined();
    expect(source!.parts![0]!.widthM).toBeCloseTo(2 * first!.radius * terrain.radiusM, 8);
    expect(source!.parts![0]!.heightChangeM).toBeCloseTo(own.baseM - base.baseM, 8);
    return source!.seed;
  };
  expect(at(4)).toBe(at(10));
});

it('finds more than thirty shaped features by following generated tectonic and impact records', () => {
  const found = new Map<string, number>();
  for (const terrain of worlds()) {
    const directions = [...terrain.inside.swells.map(part => part.at), ...terrain.inside.shields.map(part => part.at),
      ...terrain.basins.slice(0, 3).map(crater => unit(crater.c))];
    const rift = terrain.inside.rift;
    if (rift) {
      const midway = (rift.begins + rift.ends) / 2;
      directions.push(unit(add(scale(rift.from, Math.cos(midway)), rift.ahead, Math.sin(midway))));
    }
    for (const direction of directions) for (const form of sample(terrain, direction, 4).forms) {
      const heightChangeM = form.parts?.[0]?.heightChangeM;
      expect(form.why).not.toBe('');
      expect(heightChangeM).toBeTypeOf('number');
      expect(heightChangeM).not.toBe(0);
      found.set(`${terrain.seed}/${form.id}/${form.seed}`, heightChangeM!);
    }
  }
  expect(found.size).toBeGreaterThan(30);
  const kinds = new Set([...found.keys()].map(key => key.split('/')[1]));
  expect(kinds).toEqual(new Set(['uplift swell', 'shield volcano', 'rift valley', 'impact crater', 'lava tongue']));
  console.log('Generated features', found.size, 'across', kinds.size, 'kinds');
});

it('keeps one generated rift at four dates and measures the actual extension at each date', () => {
  const terrain = worlds().find(w => w.inside.rift)!;
  const rift = terrain.inside.rift!;
  const halfway = (rift.begins + rift.ends) / 2;
  const direction = unit(add(scale(rift.from, Math.cos(halfway)), rift.ahead, Math.sin(halfway)));
  const read = (elapsedGyr: number) => {
    const dated = { ...terrain, elapsedGyr };
    const here = sample(dated, direction, 6);
    const uncut = sample({ ...dated, inside: { ...dated.inside, rift: null } }, direction, 6);
    const valley = here.forms.find(f => f.id === 'rift valley')!;
    expect(valley.parts![0]!.heightChangeM).toBeCloseTo(here.baseM - uncut.baseM, 8);
    return { seed: valley.seed, ...valley.parts![0]! };
  };
  const dates = [-0.6, -0.4, -0.2, 0];
  const valley = dates.map(read);
  expect(new Set(valley.map(v => v.seed)).size).toBe(1);
  expect(new Set(valley.map(v => v.widthM)).size).toBe(1);
  for (let i = 1; i < dates.length; i++) {
    expect(valley[i]!.ageGyr).toBeGreaterThan(valley[i - 1]!.ageGyr!);
    expect(valley[i]!.heightChangeM).toBeLessThan(valley[i - 1]!.heightChangeM!);
  }
  console.log(terrain.seed, direction, valley.map(v => v.heightChangeM));
  expect(dates.reverse().map(read)).toEqual(valley.reverse());
});
