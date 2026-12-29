import { succeeded } from '../../../../src/core/result';
import { expect, it } from 'vitest';
import { positionAt, universeFrame } from '../../../../src/core/physics/frames/coordinates';
import type { WebTile } from '../../../../src/engine/simulate/web/work';
import { EndlessWeb } from '../../../../src/session/web/stream';
import { NONE } from '../../../../src/universe/common';
import { COSMOLOGY } from '../../../../src/universe/time/epochs';
import { nowAt, TODAY } from '../../../../src/universe/time/now';
import { testRows } from '../../engine/simulate/web/tiles';
import { valueOf } from '../../names/value';

it('keeps the previous tile until its replacement arrives at the new epoch', async () => {
  const eye = positionAt(universeFrame(), [1, 1, 1]);
  const tile = { level: 6, cell: [0, 0, 0] as [number, number, number] };
  const replies: ((made: WebTile) => void)[] = [], signals: AbortSignal[] = [];
  const web = new EndlessWeb((_, signal) => new Promise(done => { signals.push(signal); replies.push(made => done(succeeded(made))); }),
    undefined, { reach: [0], hands: 1, most: 1 });
  const now = valueOf(nowAt({ ...NONE, began: 9 }));
  const present = { epoch: TODAY, nowS: 1 }, earlier = { epoch: now, nowS: 2 };
  web.look(eye, present);
  replies[0]!({ rows: testRows(tile, 1), places: new Float32Array(0) });
  await Promise.resolve();
  web.look(eye, present);
  expect(web.tree.count).toBe(1);
  web.look(eye, { ...present, nowS: 1.1 });
  expect(signals).toHaveLength(1);
  web.look(eye, earlier);
  expect(signals).toHaveLength(2);
  expect(web.tree.count).toBe(1);
  replies[1]!({ rows: testRows(tile, 2), places: new Float32Array(0) });
  await Promise.resolve();
  web.look(eye, earlier);
  expect(web.tree.count).toBe(2);
  web.destroy();
});

it('keeps the old marks through a one-step epoch change even when the last tile filled the budget', async () => {
  const eye = positionAt(universeFrame(), [1, 1, 1]);
  const tile = { level: 6, cell: [0, 0, 0] as [number, number, number] };
  const replies: ((made: WebTile) => void)[] = [];
  const web = new EndlessWeb(() => new Promise(done => { replies.push(made => done(succeeded(made))); }), undefined, { reach: [0], most: 2 });
  const put = (reply: number, count: number) => replies[reply]!({ rows: testRows(tile, count), places: new Float32Array(0) });
  web.look(eye);
  put(0, 3);
  await Promise.resolve();
  web.look(eye);
  web.tree.ensureBuilt();
  const before = web.tree.marksFor(web.tree.cellOf(web.tree.roots[0]!), 0).words.slice();

  const eta = TODAY.eta + 1, epoch = { eta, a: COSMOLOGY.a(eta) };
  web.look(eye, { epoch });
  expect(web.tree.count).toBe(3);
  web.tree.ensureBuilt();
  expect(web.tree.marksFor(web.tree.cellOf(web.tree.roots[0]!), 0).words).toEqual(before);

  put(1, 2);
  await Promise.resolve();
  web.look(eye, { epoch });
  expect(web.tree.count).toBe(2);
  web.destroy();
});

it('ignores tile deliveries from an epoch the clock has already left', async () => {
  const eye = positionAt(universeFrame(), [1, 1, 1]);
  const tile = { level: 6, cell: [0, 0, 0] as [number, number, number] };
  const requests: { signal: AbortSignal; done(made: WebTile): void }[] = [];
  const web = new EndlessWeb((_, signal) => new Promise(done => { requests.push({ signal, done: made => done(succeeded(made)) }); }),
    undefined, { reach: [0] });
  const now = valueOf(nowAt({ ...NONE, began: 9 })), look = { epoch: now };
  web.look(eye);
  web.look(eye, look);
  expect(requests[0]?.signal.aborted).toBe(true);
  requests[0]!.done({ rows: testRows(tile), places: new Float32Array(0) });
  await Promise.resolve();
  web.look(eye, look);
  expect(web.tree.count).toBe(0);
  web.destroy();
});

it('does not draw the present-day field stars before their births', async () => {
  const { firstStars } = await import('../../../../src/engine/render/web/galaxy-work');
  const { PRESETS } = await import('../../../../src/makers/cosmos/galaxy/presets/galaxies');
  const field = { ...PRESETS.spiral, irregularMode: 1 };
  const today = firstStars(field);
  const earlier = firstStars({ ...field, stellarTimeMyr: -13_500, catalogueClock: true });
  expect(today.places.length).toBeGreaterThan(0);
  expect(earlier.places.length).toBe(0);
});

it('uses the epoch census for the coarsest stand-ins', () => {
  const eye = positionAt(universeFrame(), [1, 1, 1]);
  const rule = {
    reach: [0],
    population: (epoch: typeof TODAY) => epoch.eta === TODAY.eta ? undefined :
      Array.from({ length: 13 }, () => ({ number: 0, lightSun: 0, forms: [] })),
  };
  const web = new EndlessWeb(() => new Promise(() => {}), undefined, rule);
  web.look(eye);
  const tile = [...web.sea.shown].find(tile => tile.covered !== 255)!;
  expect(web.sea.block(tile, 0, 0).lightSun).toBeGreaterThan(0);
  const now = valueOf(nowAt({ ...NONE, began: 2 }));
  web.look(eye, { epoch: now });
  expect(web.sea.block(tile, 0, 0).lightSun).toBe(0);
  web.destroy();
});
