import { expect, it } from 'vitest';
import { placeWorld } from '../../../../../src/kinds/land/planet/land/local-view';
import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';
import { cellsRound, placing } from '../../../../../src/engine/run/things/place';
import { heldGlobes, letGlobesGo } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { heldWorlds } from '../../../../../src/engine/run/fields/near';
import { direction } from '../../../../../src/core/math/geometry/cube';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { recordedPlace } from '../../../../../src/makers/land/local-ground/kept';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { animal } from '../../../../../src/kinds/life/animal/world';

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

it('places the recorded animal cast without opening the globe', () => {
  const maker = 'l-nest-film', { at, level: highM } = recordedPlace(maker), planet = WORLDS.wet, radiusM = 6.2e6;
  const land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: planet.age, planet, place: { maker, level: highM, at, heading: 0 } } as const;
  const eyeM = direction(...at).map(x => x * (radiusM + highM + 2)) as Vector3;
  const ground = { body: 'world', frame: 'ground', radiusM, gravity: planet.gravity, seed: planet.seed, land, eyeM, highM, early: true as const };
  const layer = animal.place!.layers[0]!, jobs = placing([animal]).jobs!;
  const sites = cellsRound(ground, layer.cellM, layer.reachM);
  const body = { id: ground.body, radiusM, gravity: ground.gravity, land };
  letGlobesGo();
  const items = sites.filter(cell => layer.early?.(body, cell)).flatMap(cell =>
    (jobs.cell!.run({ kind: animal.id, cell, ground, settings: {}, on: [] }) as { items: unknown[] }).items);
  expect(items.length).toBeGreaterThan(0);
  expect(heldGlobes().size).toBe(0);
});
