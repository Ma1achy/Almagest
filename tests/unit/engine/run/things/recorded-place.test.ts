import { expect, it } from 'vitest';
import { placeWorld } from '../../../../../src/kinds/land/planet/land/local-view';
import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';
import { cellsRound, placing } from '../../../../../src/engine/run/things/place';
import { heldGlobes, letGlobesGo } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { heldWorlds } from '../../../../../src/engine/run/fields/near';
import { direction } from '../../../../../src/core/math/geometry/cube';
import type { Vector3 } from '../../../../../src/core/math/vec';

it('places the herbs and trees of a designed place before anything of its world is made', () => {
  const world = placeWorld('here', 'meadow', 0n).spheres.find(s => s.land?.place)!, { land, radiusM, id: body, gravity = 0 } = world;
  const at = direction(...(land!.place!.at)), eyeM = at.map(x => x * (radiusM + land!.place!.level! + 1.7)) as Vector3;
  const ground = { body, frame: 'ground', radiusM, gravity, seed: land!.seed, land, eyeM }, jobs = placing(WORLD_KINDS).jobs!;
  letGlobesGo();
  let items = 0;
  for (const kind of WORLD_KINDS.filter(k => k.id === 'herb' || k.id === 'tree')) for (const [layer, l] of kind.place!.layers.entries()) {
    if (!l.early) continue;
    const near = cellsRound({ ...ground, highM: land!.place!.level }, l.cellM, Math.min(l.reachM, 3 * l.cellM)).slice(0, 4);
    for (const cell of near) {
      const own = { ...cell, layer };
      expect(l.early({ id: body, radiusM, gravity, land }, own)).toBe(true);
      items += (jobs.cell!.run({ whole: true, kind: kind.id, cell: own, ground, settings: { amount: 1, river: 0, sorts: 'oak' }, on: [kind.id] }) as { items: unknown[] }).items.length;
    }
  }
  expect(items).toBeGreaterThan(20);
  expect([heldGlobes().size, heldWorlds().size]).toEqual([0, 0]);
}, 60_000);
