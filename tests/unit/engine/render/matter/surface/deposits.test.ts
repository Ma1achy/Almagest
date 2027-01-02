import { afterEach, expect, it, vi } from 'vitest';
import { Passing } from '../../../../../../src/engine/run/level/passing';
import { failed, succeeded } from '../../../../../../src/core/result';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import { depositPages, pageReadings, type DepositPages } from '../../../../../../src/engine/render/matter/surface/deposits';
import { DEPOSIT_WORDS, HEADER, SOIL_NODES, SOIL_WORDS } from '../../../../../../src/engine/render/matter/surface/soil';
import { Waves, WAVES_APART_S } from '../../../../../../src/engine/run/level/waves';
import { groundRows } from '../../../../../../src/engine/render/matter/surface/ground';
import type { Spot } from '../../../../../../src/universe/address/faces';

afterEach(() => { vi.restoreAllMocks(); });

// source: passing.ts, a frame counts for a tenth of a second at most and an arrival takes four tenths
const FRAME_MS = 100;
function clock() {
  let nowMs = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  const waves = new Waves(), tick = (ms = FRAME_MS) => { nowMs += ms; waves.frame(new Passing(nowMs / 1000)); };
  return { waves, tick };
}

it('keeps the seed of the same soil across palettes of different widths and order', () => {
  const world = { seed: 4, gravity: 9.8, ageGyr: 1, air: true, rainMm: 3 };
  const one = groundRows(['shingle','soil'], world);
  const two = groundRows(['soil','snow','shingle'], world);
  expect(one[0]).toBeTruthy();
  expect(one[0]).toEqual(two[2]);
  expect(one[1]).toEqual(two[0]);
  expect(one[2]).toEqual(two[3]);
  expect(one[1]).not.toEqual(groundRows(['soil'], { ...world, seed: 5 })[0]);
});

it('samples shared corners at their footprint, reuses unchanged rows, and passes on failed readings', () => {
  const { soil } = new FlatScene();
  const batch = { address: '', names: ['soil'], ranges: [], firstPage: 0, pages: 2, vertices: 96, frame: 0 };
  for (let x = 0; x < 2; x++) {
    const index = soil.next();
    soil.words.set([0,2,x,1], index + 4);
  }
  const missing = failed({ kind: 'part-not-in-yet', what: 'waters' });
  const sample = vi.fn(({ direction, cellM }: Spot) => ({
    minerals: missing, waters: missing, transport: succeeded({ by: 'wind' as const, velocityMS: direction }),
    climate: succeeded({ soilWetness: direction[0], kelvin: 280, annualRunoffMYr: 1, snowCover: 0, windMS: direction, sunlightWm2: cellM }),
  }));
  const write = depositPages(sample, new Waves());
  expect(write(soil, batch, 800).ok).toBe(true);
  expect(sample).toHaveBeenCalledTimes(2 * SOIL_NODES);
  expect(sample.mock.calls[4]).toEqual(sample.mock.calls[SOIL_NODES]);
  expect(sample.mock.calls[0]![0].cellM).toBe(100);
  const start = SOIL_WORDS - SOIL_NODES * DEPOSIT_WORDS;
  const at = start + 4 * DEPOSIT_WORDS;
  expect(soil.floats[at + 5]).toBe(280);
  expect(soil.floats.slice(at, at + DEPOSIT_WORDS)).toEqual(soil.floats.slice(start + SOIL_WORDS, start + SOIL_WORDS + DEPOSIT_WORDS));
  soil.clean();
  expect(write(soil, batch, 800).ok).toBe(true);
  expect(soil.changed).toBe(false);
  expect(sample).toHaveBeenCalledTimes(2 * SOIL_NODES);
  soil.floats[at + 7] = 54;
  expect(write(soil, batch, 800).ok).toBe(true);
  expect(sample.mock.calls[2 * SOIL_NODES + 4]![0].heightM).toBe(54);
  const read = pageReadings(sample);
  const page = { tile: { face: 0, level: 2, i: 0, j: 1 }, names: batch.names, pointsM: [], radiusM: 800, shares: new Float32Array(0) };
  const rows = soil.words.subarray(HEADER, SOIL_WORDS);
  const measured = read(page, rows);
  expect(measured).toEqual(succeeded(soil.floats.slice(start, SOIL_WORDS)));
  const calls = sample.mock.calls.length;
  expect(read(page, rows)).toEqual(measured);
  expect(sample).toHaveBeenCalledTimes(calls);
  const fault = failed({ kind: 'not-loaded', face: 'minerals', why: 'missing data' });
  expect(depositPages(() => ({ minerals: fault, climate: missing, waters: missing, transport: missing }), new Waves())(soil, batch, 800)).toEqual(fault);
});

it('retains moisture on exposed sand between swashes', () => {
  const missing = failed({ kind: 'part-not-in-yet', what: 'minerals' });
  const read = pageReadings(({ direction }) => ({
    minerals: missing, transport: missing, climate: missing,
    waters: succeeded({ surfacePresent: false, liquid: null, flowVectorBodyMS: direction, depthM: 0, waterTableM: 0,
      bodyKind: 'sea' as const, highWaterM: 1, tidalRangeM: 1, significantHeightM: 0.4,
      shoreWetnessShare: 0.75, swashDepthM: 0, saltGKg: 35, riverDischargeM3S: 0 }),
  }));
  const page = { tile: { face: 0, level: 2, i: 0, j: 1 }, names: ['sand'], pointsM: [], radiusM: 800, shares: new Float32Array(0) };
  const got = read(page, new Uint32Array(SOIL_WORDS));
  expect(got.ok && got.value[4]).toBe(0.75);
});

it('applies worker deposits to the tile that requested them, and lets them stand until those of its new heights are there', async () => {
  const { soil } = new FlatScene();
  const batch = { address: 'body', names: ['soil'], ranges: [], firstPage: 0, pages: 1, vertices: 96, frame: 0 };
  const start = soil.next();
  soil.words.set([0, 2, 0, 1], start + 4);
  const at = start + SOIL_WORDS - SOIL_NODES * DEPOSIT_WORDS;
  const wake = vi.fn(), settled = () => new Promise(done => setTimeout(done));
  const request = vi.fn(async (_tile: unknown, _radiusM: number, fields: Float32Array) => {
    fields[5] = fields[7]! + 270;
    return succeeded(fields);
  });
  const { waves, tick } = clock(), pages = depositPages({ request }, waves), write = () => { tick(); return pages(soil, batch, 800, wake); };
  const passed = () => { for (let i = 0; i < 4; i++) expect(write()).toEqual(succeeded(true)); };
  expect(write()).toEqual(succeeded(true));
  soil.floats[at + 7] = 5;
  await settled();
  expect(write()).toEqual(succeeded(true));
  expect([soil.floats[at + 5], soil.floats[at + 7]]).toEqual([270, 5]);
  await settled();
  tick(1000 * WAVES_APART_S);
  passed();
  expect(write()).toEqual(succeeded(false));
  expect(soil.floats[at + 5]).toBe(275);
  expect(wake).toHaveBeenCalledTimes(2);
  soil.words[start + 6] = 1;
  expect(write()).toEqual(succeeded(true));
  expect(request).toHaveBeenCalledTimes(3);
});

it('lets a page whose deposits are never made lie there with its own soil, gives the others theirs, and asks again later', async () => {
  const { soil } = new FlatScene();
  const batch = { address: 'body', names: ['soil'], ranges: [], firstPage: 0, pages: 2, vertices: 96, frame: 0 };
  const starts = [soil.next(), soil.next()];
  starts.forEach((start, page) => soil.words.set([0, 2, page, 1], start + 4));
  const killed = failed({ kind: 'not-loaded', face: 'substances', why: 'Error: no answer after 20000 ms' } as const), { waves, tick } = clock();
  let kills = true;
  const request = vi.fn(async (tile: { i: number }, _radiusM: number, fields: Float32Array) => {
    if (kills && tile.i === 0) return killed;
    fields[5] = 270;
    return succeeded(fields);
  });
  const write = depositPages({ request }, waves), at = (page: number) => starts[page]! + SOIL_WORDS - SOIL_NODES * DEPOSIT_WORDS + 5;
  const turn = async () => { tick(); const said = write(soil, batch, 800); await Promise.resolve(); await Promise.resolve(); return said; };
  for (let i = 0; i < 7; i++) await turn();
  expect(await turn()).toEqual(killed);
  expect([soil.floats[at(0)], soil.floats[at(1)]]).toEqual([0, 270]);
  kills = false;
  tick(31_000);
  for (let i = 0; i < 5; i++) await turn();
  expect(await turn()).toEqual(succeeded(false));
  expect(soil.floats[at(0)]).toBe(270);
});

it('lets what is laid on shown ground pass in over the time of an arrival, and not in one frame', async () => {
  const { soil } = new FlatScene(), batch = { address: 'body', names: ['soil'], ranges: [], firstPage: 0, pages: 1, vertices: 96, frame: 0 };
  const start = soil.next(), at = start + SOIL_WORDS - SOIL_NODES * DEPOSIT_WORDS;
  soil.words.set([0, 2, 0, 1], start + 4);
  let wet = .8;
  const sample = { request: async (_: unknown, _radiusM: number, fields: Float32Array) => { fields[4] = wet; fields[5] = 280; return succeeded(fields); } };
  const { waves, tick } = clock(), kept: DepositPages = new Map(), settled = () => new Promise(done => setTimeout(done));
  const shown = (stamp: string) => { tick(); const waits = depositPages(sample, waves, kept, stamp)(soil, batch, 800); return [+soil.floats[at + 4]!.toFixed(3), waits.ok && waits.value]; };
  expect(shown('one')).toEqual([0, true]);
  await settled();
  expect([0, 1, 2, 3, 4].map(() => shown('one'))).toEqual([[0, true], [.2, true], [.4, true], [.6, true], [.8, false]]);
  expect(soil.floats[at + 5]).toBe(280);
  wet = .4;
  tick(1000 * WAVES_APART_S);
  expect(shown('two')).toEqual([.8, true]);
  await settled();
  expect([0, 1, 2, 3, 4].map(() => shown('two'))).toEqual([[.8, true], [.7, true], [.6, true], [.5, true], [.4, false]]);
});

it('gathers what comes one by one into waves, so that most frames have nothing that passes', async () => {
  const { soil } = new FlatScene(), batch = { address: 'body', names: ['soil'], ranges: [], firstPage: 0, pages: 12, vertices: 96, frame: 0 };
  const starts = Array.from({ length: batch.pages }, () => soil.next()), { waves, tick } = clock(), settled = () => new Promise(done => setTimeout(done));
  starts.forEach((start, page) => soil.words.set([0, 4, page, 1], start + 4));
  const write = depositPages({ request: async (_: unknown, _radiusM: number, fields: Float32Array) => { fields[4] = 1; return succeeded(fields); } }, waves);
  let drawnAnew = 0, frames = 0;
  for (let waits = true; waits && frames < 200; frames++) {
    tick(FRAME_MS / 5);
    soil.clean();
    const said = write(soil, batch, 800);
    waits = !said.ok || said.value;
    drawnAnew += Number(soil.changed);
    await settled();
  }
  expect(starts.map(start => soil.floats[start + SOIL_WORDS - SOIL_NODES * DEPOSIT_WORDS + 4])).toEqual(starts.map(() => 1));
  expect(frames).toBeLessThan(200);
  expect(drawnAnew).toBeLessThanOrEqual(2 * 21);
});
