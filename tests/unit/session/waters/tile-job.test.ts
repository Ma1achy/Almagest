import { expect, it, vi } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import type { WorldAsk, WorldHost } from '../../../../src/engine/render/level/open-world';
import type { Eye } from '../../../../src/engine/render/level/world';
import { tileWaves } from '../../../../src/engine/render/waters/record';
import type { MadeWater, WaterAsk } from '../../../../src/engine/render/waters/requests';
import { waterTile, type Bed } from '../../../../src/engine/render/waters/tile';
import { openWaterWorld } from '../../../../src/engine/render/waters/world';
import { waterJobs } from '../../../../src/session/waters/tile-job';
import { NONE } from '../../../../src/universe/common';
import type { Answer, Spot } from '../../../../src/universe/address/faces';
import { seaCore } from '../../../../src/makers/land/sea/core';
import { valueOf } from '../../names/value';
import { radiusM, seaWorld } from '../../engine/render/waters/sea';

const address = '10/1/2/3/0>11/0/0/0/4>A1', page: Bed = { tile: { face: 0, level: 9, i: 100, j: 120 }, radiusM };
const sea = seaWorld(12);
const waters = { at: ({ direction, cellM }: Spot) => sea.at({ dir: direction, footprintM: cellM }, 0n) };

it('makes on a hand the very tile that the picture would make, whole after the way between the workers, and opens a world once', async () => {
  const of = vi.fn(async () => succeeded(waters)), take = async () => succeeded({ of });
  const { tile } = waterJobs((() => take) as never).jobs! as unknown as { tile: { run(ask: WaterAsk): Promise<Answer<MadeWater>> } };
  const ask: WaterAsk = { universe: { seed: 1, how: NONE }, address, ticks: '0', lit: false, page };
  const made = valueOf(await tile.run(ask)), here = valueOf(waterTile(page, waters as never));
  await tile.run({ ...ask, page: { ...page, tile: { ...page.tile, i: 101 } } });
  expect(structuredClone(made)).toEqual({ tile: here, corners: tileWaves(page, here) });
  expect(of).toHaveBeenCalledTimes(1);
});

it('asks the hands for the tiles in view, keeps the old one until the new one is there, and drops what is no longer seen', async () => {
  const asks: { ask: WaterAsk; signal: AbortSignal; give(made: MadeWater): void }[] = [];
  const request = (_plan: unknown, job: string, ask: WaterAsk, _reason: string, signal: AbortSignal) =>
    new Promise(give => { if (job === 'tile') asks.push({ ask, signal, give: made => { give(succeeded(made)); } }); });
  const wake = vi.fn(), host = { seed: 1, how: NONE, wake, take: async () => succeeded({ of: async () => succeeded(waters) }), jobs: () => ({ request }) } as unknown as WorldHost;
  const world = await openWaterWorld(host, vi.fn(), async () => succeeded(() => succeeded(null as never)));
  const request0 = { pictureBands: {}, debug: {}, time: 0n } as unknown as WorldAsk['request'], eye = { time: 0n, focalPx: 1000 } as unknown as Eye;
  const parent = (bed: Bed) => ({ pictureKey: address + '>ground 0/9/100/120', tile: page.tile, radiusM, frame: {}, patch: { distanceM: 2e4, radiusM: 1e4 }, picturePage: () => bed });
  const see = (...beds: Bed[]) => {
    world.begin!(request0);
    return beds.flatMap(bed => [...world.levels({ request: request0 } as WorldAsk).waters!.here(parent(bed) as never, eye as never) as Iterable<{ made: MadeWater }>]);
  };
  see(page);
  await vi.waitFor(() => expect(wake).toHaveBeenCalled());
  expect(see(page)).toEqual([]);
  expect(asks).toHaveLength(1);
  const made = (n: number) => ({ tile: { groundM: [], pointsM: [], corners: [] }, corners: [], n }) as unknown as MadeWater;
  asks[0]!.give(made(1));
  await vi.waitFor(() => expect(see(page)).toMatchObject([{ made: { n: 1 } }]));
  const finer = { ...page };
  expect(see(finer)).toMatchObject([{ made: { n: 1 } }]);
  expect(asks).toHaveLength(2);
  see();
  expect(asks[1]!.signal.aborted).toBe(false);
  see();
  expect(asks[1]!.signal.aborted).toBe(true);
});

it('has the pattern of the foam made before any foam is near, asks for it anew where it lacks, and never makes it in the picture', async () => {
  const asks: { job: string; reason: string; give(made: Float32Array): void }[] = [], wake = vi.fn(), here = vi.spyOn(seaCore, 'ask');
  const request = (_plan: unknown, job: string, _ask: unknown, reason: string) => new Promise(give => { asks.push({ job, reason, give: made => { give(made); } }); });
  const host = { seed: 1, how: NONE, wake, take: async () => succeeded({}), jobs: () => ({ request }) } as unknown as WorldHost;
  const world = await openWaterWorld(host, vi.fn(), vi.fn()), request0 = { pictureBands: {}, debug: {}, time: 0n } as unknown as WorldAsk['request'];
  const see = (foam: boolean) => {
    world.begin!(request0);
    if (foam) world.levels({ request: request0 } as WorldAsk).waters!.flat({ size: { distanceM: 1, radiusM: 1 }, tile: { corners: [{ reading: { wave: { foamShare: 1 } } }] } } as never, { focalPx: 100 } as never, {} as never, 0, 0);
  };
  see(false);
  see(false);
  expect(asks.map(({ job, reason }) => [job, reason])).toEqual([['lace', 'going'], ['surf', 'going']]);
  expect(world.late).toEqual([]);
  see(true);
  see(true);
  expect(asks.map(({ job, reason }) => [job, reason])).toEqual([['lace', 'going'], ['surf', 'going'], ['lace', 'screen']]);
  expect(world.late).toEqual(['foam']);
  for (const { give } of asks) give(new Float32Array(4));
  await vi.waitFor(() => expect(wake).toHaveBeenCalled());
  see(true);
  expect(world.late).toEqual([]);
  expect(world.faults).toEqual([]);
  expect(asks).toHaveLength(3);
  expect(here).not.toHaveBeenCalled();
  here.mockRestore();
});
