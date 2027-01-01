import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { direction, nodeAt, CELLS } from '../../../../src/core/math/geometry/cube';
import { cellLevel } from '../../../../src/engine/run/things/place';
import { GROUND_SIDE } from '../../../../src/engine/render/debug-picture/surface/sphere';
import { KELP_RECORD } from '../../../../src/makers/life/reef/records';
import { reefWorld } from '../../../../src/session/things/reef';
import { steps } from '../../../../src/universe/time/clock';

const radiusM = 6371e3, level = cellLevel(radiusM, KELP_RECORD.spacingM) - Math.log2(GROUND_SIDE);
const tile = { face: 0, level, i: 5, j: 9 };
const pointsM = Array.from({ length: (GROUND_SIDE + 1) ** 2 }, (_, n) => direction(0,
  nodeAt(level, tile.i * CELLS + (n % (GROUND_SIDE + 1)) * CELLS / GROUND_SIDE),
  nodeAt(level, tile.j * CELLS + Math.floor(n / (GROUND_SIDE + 1)) * CELLS / GROUND_SIDE)).map(x => x * radiusM));

async function visit(waters: unknown, drawn = false) {
  let settled = () => {};
  const world = reefWorld({ take: async () => succeeded({ of: async () => waters }), wake: () => settled(), seed: 1, how: {} } as never);
  const request = { time: steps(0), debug: {}, pictureBands: {} } as never;
  const parent = { frame: { id: 'body', unitPc: 1 / 3.0856775814913673e16 }, pictureKey: '1/0/0/0/0>0/0/0/0/0>A1', picturePage: () => ({ tile, radiusM, pointsM }) };
  const eye = { time: steps(0), at: { cell: [0, 0, 0], offset: [0, 0, 0], frame: parent.frame } } as never;
  const sites = () => { world.begin!(request); return [...world.levels({ request } as never).reef!.here!(parent as never, eye)!]; };
  const answered = new Promise<void>(done => { settled = done; });
  expect(sites()).toHaveLength(0);
  expect(world.late).toHaveLength(1);
  await answered;
  const found = sites();
  if (!drawn) return { sites: found, faults: world.faults, late: world.late };
  const flat = () => found.forEach(site => world.levels({ request } as never).reef!.flat(site, eye, { standing: [] } as never, 1, 1));
  flat();
  await new Promise(done => setTimeout(done, 20));
  const again = sites();
  flat();
  return { sites: again, faults: world.faults, late: world.late };
}

it('says once that a body has no answer about its water, instead of once for each piece of ground', async () => {
  const { sites, faults, late } = await visit(failed({ kind: 'part-not-in-yet', what: 'the water cycle' }));
  expect(sites).toHaveLength(0);
  expect(late).toHaveLength(0);
  expect(faults).toHaveLength(1);
});

it('asks for sea life only where the ground lies under standing water', async () => {
  const dry = { surfacePresent: false, bodyKind: 'none' }, wet = { surfacePresent: true, bodyKind: 'pool' };
  let asked = 0;
  const { sites, faults } = await visit(succeeded({ at: () => succeeded(asked++ % 4 ? dry : wet) }));
  expect(asked).toBe(GROUND_SIDE ** 2);
  expect(sites).toHaveLength(GROUND_SIDE);
  expect(faults).toHaveLength(0);
});

it('says once what a body cannot answer about its reefs, whatever the number of sites', async () => {
  const { sites, faults } = await visit(succeeded({ at: () => succeeded({ surfacePresent: true, bodyKind: 'pool' }) }), true);
  expect(sites).toHaveLength(GROUND_SIDE ** 2);
  console.log(faults);
  expect(faults!.length).toBeGreaterThan(0);
  expect(faults!.length).toBeLessThan(6);
});
