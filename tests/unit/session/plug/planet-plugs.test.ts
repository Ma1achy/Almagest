import { expect, it } from 'vitest';
import { visibleBands } from '../../../../src/core/physics/matter/substances/paint';
import ring from '../../../../src/kinds/cosmos/ring/plug';
import giants from '../../../../src/kinds/land/planet/giants/plug';
import { ringPlan } from '../../../../src/kinds/cosmos/ring/jobs/plan';
import { giantPlan } from '../../../../src/kinds/land/planet/giants/jobs/work';
import { mayName } from '../../../../src/session/plug/worlds';

it.each([[giants, giantPlan], [ring, ringPlan]] as const)('names its levels and its jobs so that the page takes them', async (plug, plan) => {
  const world = await plug.world.open({ wake() {} } as never);
  const names = Object.keys(world.levels({ request: { pictureBands: visibleBands } as never, camera: undefined as never, bodies: null }));
  expect(names.length).toBeGreaterThan(0);
  expect(names.filter(name => !mayName(plug.id, name))).toEqual([]);
  expect(world.roots.every(root => names.includes(root))).toBe(true);
  const [source] = await plug.jobs();
  expect(source!.id).toBe(plan.id);
  expect(mayName(plug.id, plan.id)).toBe(true);
  for (const job of Object.keys(plan.jobs)) expect(source!.jobs[job as keyof NonNullable<typeof source>['jobs']], job).toHaveProperty('run');
});
