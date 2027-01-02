import { makePage, makePageSteps } from '../../../../../../../src/kinds/land/planet/land/page';
import { CELLS, STORE } from '../../../../../../../src/core/math/geometry/cube';
import { world } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { SIDE } from '../../../../../../../src/kinds/land/planet/land/ground/under';
import { samplePatch } from '../../../../../../../src/kinds/land/planet/land/ground/patch';
import { reliefSteps } from '../../../../../../../src/kinds/land/planet/land/page/relief';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { solarSystemRecord } from '../../../../../../../src/universe/systems/laid/solar';
import { surfaceToday } from '../../../../../../../src/session/star-systems/surface';
import { arraysToGive } from '../../../../../../../src/engine/run/memory/buffers';
import { THROUGH_MS } from '../../../../../../../src/engine/run/jobs/crew';
import { slices } from '../../../../../../../src/engine/run/memory/slices';
import { planetPlan } from '../../../../../../../src/kinds/land/planet/requests';
import { groundJobs, pageOf } from '../../../../../../../src/kinds/land/planet/land/page/work';

const sol = solarSystemRecord();
const { land, radiusM } = surfaceToday(sol, sol.bodies.find(body => body.id === 'Moon')!);

// source: Node 22.14, pageSteps before sharing the work of the Moon's heights, including the margin, soils and sky
const original = [
  [3, '4f649317cfe42cf99a5b1270c271c44c0c185d981144247d9b87fedd1f334946'],
  [7, 'e09f31d71c935f0bf9e0e6c0fc97a7f73dae8f943fc4b639cbcf3891e53ff3a9'],
  [11, 'f958a7f5ef8f1373f8e2e4356471509a105ec1c6db74b90a93e5764e3f11df34'],
  [15, '73b779b9d50905aeb6a2f511f3df29cf55955cd70fec5d609cb6fbcdcf495133'],
] as const;

it.each(original)('keeps every byte of the lunar page at level %i', (level, expected) => {
  const middle = 2 ** (level - 1);
  const { page } = pageOf({ land: land!, radiusM, face: 0, level, i: middle - 2, j: middle - 1 });
  const hash = createHash('sha256');
  for (const buffer of arraysToGive(page)) hash.update(new Uint8Array(buffer));
  hash.update(JSON.stringify(page, (_, value) => ArrayBuffer.isView(value) ? 'length' in value ? value.length : value.byteLength : value));
  expect(hash.digest('hex')).toBe(expected);
});

it('makes a sheet of relief in one piece', () => { expect('steps' in groundJobs.relief || 'sliceMs' in groundJobs.relief).toBe(false); });

it.each(['page', 'deep'] as const)('can drop a lunar %s job during the grid', async job => {
  let clock = 0;
  const data = { land: land!, radiusM, face: 0, level: 11, i: 1022, j: 1023 };
  const run = slices([{ id: planetPlan.id, jobs: groundJobs }], undefined, () => clock += THROUGH_MS / 2);
  expect(groundJobs[job].sliceMs()).toBe(THROUGH_MS);
  let result = await run({ id: 1, source: planetPlan.id, job, data, slices: true });
  for (let i = 0; i < 8; i++) {
    expect(result?.reply).toHaveProperty('paused', true);
    result = await run({ id: 1, step: 'resume' });
  }
  expect(result?.reply).toHaveProperty('paused', true);
  expect(await run({ id: 1, step: 'drop' })).toBeUndefined();
});

it('pauses inside a dry sheet and composes each slope sample only once', () => {
  const mars = surfaceToday(sol, sol.bodies.find(body => body.id === 'Mars')!);
  const tile = { face: 0, level: 11, i: 1022, j: 1023 };
  const ground = world(mars.land!, mars.radiusM);
  const patch = samplePatch(ground, tile, SIDE);
  let samples = 0, pauses = 0;
  const run = reliefSteps({ ...ground, changeM: () => { samples++; return 0; } }, tile, SIDE, patch);
  while (!run.next().done) pauses++;
  expect(samples).toBe((STORE + 2) ** 2);
  expect(pauses).toBeGreaterThan(STORE);
});

it('can pause two neighbours while their parent opens without changing either edge', () => {
  const level = 15, i = 2 ** (level - 1) - 2, j = i + 1;
  const moon = world(land!, radiusM);
  const left = makePageSteps(moon, 0, level, i, j);
  const right = makePageSteps(moon, 0, level, i + 1, j);
  let a = left.next(), b = right.next();
  for (let n = 0; n < STORE; n++) {
    expect(a.done || b.done).toBeFalsy();
    a = left.next();
    b = right.next();
  }
  const parent = makePage(moon, 0, level - 1, i >> 1, j >> 1);
  while (!b.done) b = right.next();
  while (!a.done) a = left.next();
  const alone = world(land!, radiusM);
  expect(a.value).toEqual(makePage(alone, 0, level, i, j));
  expect(b.value).toEqual(makePage(alone, 0, level, i + 1, j));
  expect(parent).toEqual(makePage(alone, 0, level - 1, i >> 1, j >> 1));
  for (let y = 1; y <= CELLS + 1; y++) {
    const x = a.value.midM + a.value.height[2 * (y * STORE + CELLS + 1)]!;
    const next = b.value.midM + b.value.height[2 * (y * STORE + 1)]!;
    expect(Math.abs(x - next)).toBeLessThan(0.001);
  }
});
