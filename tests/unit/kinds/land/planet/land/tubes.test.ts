import { scheduler } from 'node:timers/promises';
import { expect, it } from 'vitest';
import { finestLevel } from '../../../../../../src/core/math/geometry/cube';
import { add, dot, len, sub, unit } from '../../../../../../src/core/math/vec';
import { Space } from '../../../../../../src/engine/simulate/solid/space';
import { STAND, STEPS, STILL, step, visitor } from '../../../../../../src/engine/simulate/solid/visitor';
import { hollow } from '../../../../../../src/kinds/land/planet/land/passages';
import { groundHeight, sheet, world } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { bare } from '../../../../../../src/makers/land/terrain/history/state';
import { STONES } from '../../../../../../src/makers/land/terrain/history/stone';
import { drainedFlow } from '../../../../../../src/makers/land/terrain/landforms/water/channels/passage';
import { deposits, type District } from '../../../../../../src/makers/land/terrain/landforms/erosion/deposits';

// source: OURS, each seed is a land of its own, so the ten are walked in two halves, by the odd seeds and by the even ones
it.each([1, 2])('walks into five exposed tubes on seeded terrain with a basalt flow, from seed %i on', async first => {
  const radiusM = 3_389_500;
  const entered = new Set<number>();
  for (let seed = first; seed <= 512 && entered.size < 5; seed += 2) {
    const site = deposits({ seed, centre: [1, 0, 0], gradient: [0, -0.5, 0], heightM: 0, hollow: 0, ageYr: 1e6,
      exposure: { state: bare(), rock: STONES.basalt, rate: { sum: 0 }, weather: {} },
      material: { minerals: STONES.basalt.of, matter: { coatShare: 0 }, formation: { nearVent: true, meltFraction: 0.8 } },
      water: { surfacePresent: false }, air: { windMS: [0, 0, 0] } } as unknown as District);
    const flow = site.parts[0]!;
    if (flow.widthM > 24) continue;
    await scheduler.yield();
    const terrain = world({ seed, gravity: 3.71, inside: seed, oldestGyr: 3.9, reliefSites: [site] }, radiusM);
    const heightM = groundHeight(terrain, finestLevel(radiusM));
    const tube = drainedFlow(site.centre, radiusM, flow, heightM);
    if (!tube) continue;
    expect(tube.form).toBe('lava tube');
    expect(tube.cause).toMatchObject({ kind: 'drained lava', crustAgeGyr: flow.ageGyr, thicknessM: flow.reliefM });
    const relief = {
      radiusM, most: 23000, least: -12000, top: () => 23000,
      heights(face: number, level: number, x: number, y: number, n: number) {
        return sheet(terrain, face, level, x, y, n + 1, n + 1).h;
      },
    };
    const space = new Space({ relief, caves: [hollow(tube)] });
    const forward = unit(sub(tube.b, tube.a));
    const walker = visitor(add(tube.a, site.centre, STAND - tube.radiusM), forward);
    for (let second = 0; second < 9; second++) {
      for (let i = 0; i < STEPS; i++) step({ space, gravity: terrain.gravity }, walker, { ...STILL, ahead: 1 });
      const advanceM = dot(sub(walker.eye, tube.a), forward);
      if (advanceM > tube.radiusM && len(walker.eye) < radiusM + heightM(unit(walker.eye))) {
        entered.add(flow.seed);
        break;
      }
    }
  }
  console.log('Tubes entered', [...entered]);
  expect(entered.size).toBe(5);
}, 120000);
