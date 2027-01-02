import { expect, it, vi } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import type { WorldAsk, WorldHost } from '../../../../src/engine/render/level/open-world';
import type { Eye } from '../../../../src/engine/render/level/world';
import { tileWaves } from '../../../../src/engine/render/waters/record';
import type { MadeWater, WaterAsk } from '../../../../src/engine/render/waters/requests';
import { waterChangesPx, waterTile, type Bed } from '../../../../src/engine/render/waters/tile';
import { openWaterWorld } from '../../../../src/engine/render/waters/world';
import { holdsNoLiquid } from '../../../../src/makers/land/waters/liquids';
import { waterJobs } from '../../../../src/session/waters/tile-job';
import { NONE } from '../../../../src/universe/common';
import type { Answer, Spot } from '../../../../src/universe/address/faces';
import { seaCore } from '../../../../src/makers/land/sea/core';
import { direction, nodeAt, STORE } from '../../../../src/core/math/geometry/cube';
import { len, scale, sub, unit } from '../../../../src/core/math/vec';
import { BOUNDS_WORDS } from '../../../../src/engine/render/ground/relief';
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
  const at = (upM: number): Bed => ({ ...page, pointsM: Array.from({ length: 25 }, () => [radiusM + upM, 0, 0]) }), finer = at(0);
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

it('asks nobody for the water of a world that holds no liquid anywhere', async () => {
  const asks: string[] = [], request = (_plan: unknown, job: string) => { asks.push(job); return new Promise(() => {}); };
  const of = vi.fn(async () => succeeded({ ...waters, holdsNone: true })), wake = vi.fn();
  const world = await openWaterWorld({ seed: 1, how: NONE, wake, take: async () => succeeded({ of }), jobs: () => ({ request }) } as unknown as WorldHost, vi.fn(), async () => succeeded(() => succeeded(null as never)));
  const request0 = { pictureBands: {}, debug: {}, time: 0n } as unknown as WorldAsk['request'];
  const see = () => {
    world.begin!(request0);
    return [...world.levels({ request: request0 } as WorldAsk).waters!.here({ pictureKey: address + '>ground 0/9/100/120', tile: page.tile, radiusM, frame: {}, patch: { distanceM: 2e4, radiusM: 1e4 }, picturePage: () => page } as never, { time: 0n, focalPx: 1000 } as never) as Iterable<object>];
  };
  see();
  await vi.waitFor(() => expect(wake).toHaveBeenCalled());
  expect(see()).toEqual([]);
  expect(asks.filter(job => job === 'tile')).toEqual([]);
  expect(world.late).toEqual([]);
});

it('finds no liquid on a world without water and air, but on one whose day side may melt or whose air rains methane', () => {
  const moon = { warmthK: 250, pressurePa: 0, waterShare: 0, gases: {} };
  expect(holdsNoLiquid(moon)).toBe(true);
  expect(holdsNoLiquid({ ...moon, waterShare: .01 })).toBe(false);
  expect(holdsNoLiquid({ ...moon, warmthK: 700 })).toBe(false);
  expect(holdsNoLiquid({ ...moon, warmthK: 94, pressurePa: 1.5e5, gases: { ch4: .05 } })).toBe(false);
});

it('ranks a water tile by what it changes: whole where none stands, by its own corners where a wider one shows water, and behind the ground where that one is dry', () => {
  const wider = (wet: (x: number, y: number) => boolean) => ({ corners: Array.from({ length: 25 }, (_, n) => ({ clearanceM: wet(n % 5, Math.floor(n / 5)) ? 3 : -3 })) }) as never;
  expect(waterChangesPx(80, { i: 2, j: 2 })).toBe(80);
  expect(waterChangesPx(80, { i: 2, j: 2 }, wider(() => true))).toBeCloseTo(80 * Math.SQRT2 / 4, 9);
  expect(waterChangesPx(80, { i: 2, j: 2 }, wider(() => false))).toBeLessThan(1);
  const east = wider(x => x > 2);
  expect(waterChangesPx(80, { i: 2, j: 3 }, east)).toBeLessThan(1);
  expect(waterChangesPx(80, { i: 3, j: 2 }, east)).toBeGreaterThan(10);
});

it('keeps a tile while the ground it stands on moves by less than is seen, takes one on its way though the ground passes on, and asks anew only for ground that has moved', async () => {
  const asks: { signal: AbortSignal; give(made: MadeWater): void }[] = [];
  const request = (_plan: unknown, job: string, _ask: WaterAsk, _reason: string, signal: AbortSignal) => new Promise(give => { if (job === 'tile') asks.push({ signal, give: made => { give(succeeded(made)); } }); });
  const wake = vi.fn(), world = await openWaterWorld({ seed: 1, how: NONE, wake, take: async () => succeeded({ of: async () => succeeded(waters) }), jobs: () => ({ request }) } as unknown as WorldHost, vi.fn(), async () => succeeded(() => succeeded(null as never)));
  const request0 = { pictureBands: {}, debug: {}, time: 0n } as unknown as WorldAsk['request'];
  const at = (upM: number): Bed => ({ ...page, pointsM: Array.from({ length: 25 }, () => [radiusM + upM, 0, 0]) });
  const see = (bed: Bed) => {
    world.begin!(request0);
    return [...world.levels({ request: request0 } as WorldAsk).waters!.here({ pictureKey: address + '>ground 0/9/100/120', tile: page.tile, radiusM, frame: {}, patch: { distanceM: 2e4, radiusM: 1e4 }, picturePage: () => bed } as never, { time: 0n, focalPx: 1000 } as never) as Iterable<object>];
  };
  see(at(0));
  await vi.waitFor(() => expect(wake).toHaveBeenCalled());
  for (let n = 1; n <= 10; n++) see(at(n));
  expect([asks.length, asks[0]!.signal.aborted]).toEqual([1, false]);
  asks[0]!.give({ tile: { groundM: [], pointsM: [], corners: [] }, corners: [] } as unknown as MadeWater);
  await vi.waitFor(() => expect(see(at(0))).toHaveLength(1));
  // a tenth of a pixel from 10 km is a metre here
  for (let n = 0; n < 10; n++) see(at(1 + n % 2 * .9));
  expect(asks).toHaveLength(1);
  see(at(12));
  expect(asks).toHaveLength(2);
});

it('tells a hand the lowest place of a page, so that it finds the bay between dry corners as the picture would', async () => {
  const asks: WaterAsk[] = [], request = (_plan: unknown, job: string, ask: WaterAsk) => new Promise(() => { if (job === 'tile') asks.push(ask); });
  const of = async () => succeeded(bay), take = async () => succeeded({ of }), wake = vi.fn(), low = [20, 30] as const;
  const way = direction(0, nodeAt(9, 64 * 100 + low[0]), nodeAt(9, 64 * 120 + low[1])), wet = ({ direction: d }: Spot) => len(sub(unit([...d]), way)) < 1e-9;
  const bay = { at: (spot: Spot) => { const found = waters.at(spot); return found.ok ? succeeded({ ...found.value, surfacePresent: wet(spot), surfaceLevelM: 0, stillLevelM: 0, bedHeightM: wet(spot) ? -40 : 200 }) : found; } };
  const relief = new Float32Array(BOUNDS_WORDS + STORE * STORE).fill(200);
  relief[BOUNDS_WORDS + (low[1] + 1) * STORE + low[0] + 1] = -40;
  relief[0] = -40;
  const pointsM = Array.from({ length: 25 }, (_, n) => scale(direction(0, nodeAt(9, 64 * 100 + n % 5 * 16), nodeAt(9, 64 * 120 + Math.floor(n / 5) * 16)), radiusM + 200)), bed: Bed = { ...page, pointsM, relief };
  const world = await openWaterWorld({ seed: 1, how: NONE, wake, take, jobs: () => ({ request }) } as unknown as WorldHost, vi.fn(), async () => succeeded(() => succeeded(null as never)));
  const request0 = { pictureBands: {}, debug: {}, time: 0n } as unknown as WorldAsk['request'];
  const see = () => { world.begin!(request0); return [...world.levels({ request: request0 } as WorldAsk).waters!.here({ pictureKey: address + '>ground 0/9/100/120', tile: page.tile, radiusM, frame: {}, patch: { distanceM: 2e4, radiusM: 1e4 }, picturePage: () => bed } as never, { time: 0n, focalPx: 1000 } as never) as Iterable<object>]; };
  see();
  await vi.waitFor(() => { see(); expect(asks).toHaveLength(1); });
  expect('relief' in asks[0]!.page).toBe(false);
  const { tile } = waterJobs((() => take) as never).jobs! as unknown as { tile: { run(ask: WaterAsk): Promise<Answer<MadeWater>> } };
  const made = valueOf(await tile.run({ ...structuredClone(asks[0]!), lit: false }));
  expect(made.tile.corners).toHaveLength(26);
  expect(made.tile.corners.at(-1)!.clearanceM).toBeCloseTo(40, 3);
  expect(made.tile).toEqual(valueOf(waterTile(bed, bay as never)));
});
