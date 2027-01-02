import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import type { WorldAsk, WorldHost } from '../../../../src/engine/render/level/open-world';
import type { Eye } from '../../../../src/engine/render/level/world';
import type { MadeWater, WaterAsk } from '../../../../src/engine/render/waters/requests';
import { lightLasts } from '../../../../src/engine/render/waters/tile';
import { openWaterWorld } from '../../../../src/engine/render/waters/world';
import { waterJobs } from '../../../../src/session/waters/tile-job';
import type { Answer, Spot } from '../../../../src/universe/address/faces';
import { NONE } from '../../../../src/universe/common';
import { SECOND } from '../../../../src/universe/time/clock';
import { radiusM, seaWorld } from '../../engine/render/waters/sea';

const address = '10/1/2/3/0>11/0/0/0/4>A1', tile = { face: 0, level: 9, i: 100, j: 120 }, sea = seaWorld(12);
const waters = { at: ({ direction, cellM }: Spot) => sea.at({ dir: direction, footprintM: cellM }, 0n) };
const made = (n: number) => ({ tile: { groundM: [], pointsM: [], corners: [] }, corners: [], n }) as unknown as MadeWater;
const settled = () => new Promise(done => { setTimeout(done, 0); });

async function opened() {
  const hears: ((at: string[]) => void)[] = [];
  const asks: { ticks: string; signal: AbortSignal; answer(given: Answer<MadeWater>): void }[] = [];
  const request = (_plan: unknown, job: string, ask: WaterAsk, _reason: string, signal: AbortSignal) => new Promise(answer => { if (job === 'tile') asks.push({ ticks: ask.ticks, signal, answer }); });
  const take = async (name: string) => name === 'waters' ? succeeded({ of: async () => succeeded({ ...waters }), moved: (hear: (at: string[]) => void) => { hears.push(hear); return () => {}; } }) : failed({ kind: 'no-plug', face: name });
  const world = await openWaterWorld({ seed: 1, how: NONE, wake() {}, take, jobs: () => ({ request }) } as unknown as WorldHost, vi.fn(), async () => succeeded(() => succeeded(null as never)));
  const see = (time: bigint, inView = true) => {
    const request0 = { pictureBands: {}, debug: {}, time } as unknown as WorldAsk['request'];
    world.begin!(request0);
    return inView ? [...world.levels({ request: request0 } as WorldAsk).waters!.here({ pictureKey: address + '>ground 0/9/100/120', tile, radiusM, frame: {}, patch: { distanceM: 2e4, radiusM: 1e4 }, picturePage: () => ({ tile, radiusM }) } as never, { time, focalPx: 1000 } as unknown as Eye) as Iterable<{ made: MadeWater }>].map(cell => (cell.made as unknown as { n: number }).n) : [];
  };
  return { asks, world, see, happens: () => { for (const hear of hears) hear([address]); } };
}

it('lets a tile on its way land though the clock runs on, and asks for the newest moment alone behind it', async () => {
  const { asks, see } = await opened();
  let time = 0n;
  await vi.waitFor(() => { see(time); expect(asks).toHaveLength(1); });
  for (let n = 0; n < 6; n++) {
    see(time += 200n * SECOND);
    await settled();
  }
  expect(asks.map(({ signal }) => signal.aborted)).toEqual([false]);
  asks[0]!.answer(succeeded(made(1)));
  await settled();
  expect(see(time)).toEqual([1]);
  expect(asks.map(({ ticks }) => ticks)).toEqual(['0', String(time)]);
  see(time, false);
  see(time, false);
  expect(asks[1]!.signal.aborted).toBe(true);
  asks[1]!.answer(succeeded(made(2)));
  await settled();
  expect(see(time)).toEqual([1]);
});

it('forgets that a tile was refused once it has left the view', async () => {
  const { asks, world, see } = await opened();
  await vi.waitFor(() => { see(0n); expect(asks).toHaveLength(1); });
  asks[0]!.answer(failed({ kind: 'not-loaded', face: 'waters', why: 'no hand' }));
  await settled();
  see(0n);
  expect(world.faults).toHaveLength(1);
  see(0n, false);
  see(0n, false);
  see(0n);
  expect(world.faults).toEqual([]);
});

it('opens the waters of a hand anew after an opening that failed, and once for all who ask meanwhile', async () => {
  let fails = true;
  const of = vi.fn(async () => { await settled(); if (fails) throw new Error('a lost connection'); return succeeded(waters); });
  const { tile: job } = waterJobs((() => async () => succeeded({ of })) as never).jobs! as unknown as { tile: { run(ask: WaterAsk): Promise<Answer<MadeWater>> } };
  const ask: WaterAsk = { universe: { seed: 1, how: NONE }, address, ticks: '0', lit: false, page: { tile, radiusM } };
  expect((await Promise.all([job.run(ask), job.run(ask)])).map(({ ok }) => ok)).toEqual([false, false]);
  expect(of).toHaveBeenCalledTimes(1);
  fails = false;
  expect((await Promise.all([job.run(ask), job.run(ask)])).map(({ ok }) => ok)).toEqual([true, true]);
  expect((await job.run(ask)).ok).toBe(true);
  expect(of).toHaveBeenCalledTimes(2);
});

it('makes a tile again once its light has changed or something has happened to its waters, and not for each second', async () => {
  const { asks, see, happens } = await opened(), last = async (time: bigint) => { for (let n = 0; n < 3; n++) { see(time); await settled(); } return asks.length; };
  await vi.waitFor(() => { see(0n); expect(asks).toHaveLength(1); });
  asks[0]!.answer(succeeded(made(1)));
  await settled();
  for (const second of [2n, 9n, 60n]) expect(await last(second * SECOND)).toBe(1);
  expect(await last(200n * SECOND)).toBe(2);
  asks[1]!.answer(succeeded(made(2)));
  await settled();
  happens();
  expect(await last(201n * SECOND)).toBe(3);
});

it('keeps the light of a tile the shorter the nearer the Sun stands to its edge', () => {
  const at = (sin: number) => lightLasts({ pointsM: [[0, 0, 7]], corners: [{ light: { sun: [Math.sqrt(1 - sin * sin), 0, sin] } }] } as never) / SECOND;
  expect([at(0), at(.5), at(1), at(-1)]).toEqual([15n, 90n, 165n, 165n]);
});
