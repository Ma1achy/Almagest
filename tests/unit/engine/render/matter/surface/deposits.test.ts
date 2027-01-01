import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../../../src/core/result';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import { depositPages, pageReadings } from '../../../../../../src/engine/render/matter/surface/deposits';
import { DEPOSIT_WORDS, HEADER, SOIL_NODES, SOIL_WORDS } from '../../../../../../src/engine/render/matter/surface/soil';
import { groundRows } from '../../../../../../src/engine/render/matter/surface/ground';
import type { Spot } from '../../../../../../src/universe/address/faces';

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
  const write = depositPages(sample);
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
  expect(depositPages(() => ({ minerals: fault, climate: missing, waters: missing, transport: missing }))(soil, batch, 800)).toEqual(fault);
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
  const write = depositPages({ request });
  expect(write(soil, batch, 800, wake)).toEqual(succeeded(true));
  soil.floats[at + 7] = 5;
  await settled();
  expect(write(soil, batch, 800, wake)).toEqual(succeeded(true));
  expect([soil.floats[at + 5], soil.floats[at + 7]]).toEqual([270, 5]);
  await settled();
  expect(write(soil, batch, 800, wake)).toEqual(succeeded(false));
  expect(soil.floats[at + 5]).toBe(275);
  expect(wake).toHaveBeenCalledTimes(2);
  soil.words[start + 6] = 1;
  expect(write(soil, batch, 800, wake)).toEqual(succeeded(true));
  expect(request).toHaveBeenCalledTimes(3);
});

it('lets a page whose deposits are never made lie there with its own soil, gives the others theirs, and asks again later', async () => {
  const { soil } = new FlatScene();
  const batch = { address: 'body', names: ['soil'], ranges: [], firstPage: 0, pages: 2, vertices: 96, frame: 0 };
  const starts = [soil.next(), soil.next()];
  starts.forEach((start, page) => soil.words.set([0, 2, page, 1], start + 4));
  const killed = failed({ kind: 'not-loaded', face: 'substances', why: 'Error: no answer after 20000 ms' } as const), now = vi.spyOn(performance, 'now').mockReturnValue(1000);
  let kills = true;
  const request = vi.fn(async (tile: { i: number }, _radiusM: number, fields: Float32Array) => {
    if (kills && tile.i === 0) return killed;
    fields[5] = 270;
    return succeeded(fields);
  });
  const write = depositPages({ request }), at = (page: number) => starts[page]! + SOIL_WORDS - SOIL_NODES * DEPOSIT_WORDS + 5;
  const turn = async () => { const said = write(soil, batch, 800); await Promise.resolve(); await Promise.resolve(); return said; };
  await turn(); await turn();
  expect(await turn()).toEqual(killed);
  expect([soil.floats[at(0)], soil.floats[at(1)]]).toEqual([0, 270]);
  kills = false;
  now.mockReturnValue(1000 + 31_000);
  await turn();
  expect(await turn()).toEqual(succeeded(false));
  expect(soil.floats[at(0)]).toBe(270);
  now.mockRestore();
});
