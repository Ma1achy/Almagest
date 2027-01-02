import { expect, it, vi } from 'vitest';
import { Jobs, type Crew } from '../../../../../src/engine/run/jobs/queue';
import { bricksAhead } from '../../../../../src/kinds/land/weather/columns/ahead';
import { fillVolume, type Fill } from '../../../../../src/kinds/land/weather/columns/fill';
import { cloudJobs, type BrickRequest } from '../../../../../src/kinds/land/weather/columns/jobs';
import plug from '../../../../../src/kinds/land/weather/plug';
import { pluggedJobs } from '../../../../../src/session/plug/jobs';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { NONE } from '../../../../../src/universe/common';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { steps, written } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

const address = '10/263/248/270/0>0/0/0/0/24222>C5';
const universe = { seed: 11, how: NONE };
const moment = steps(43200);
const box: Fill = { leastM: [100, 0, 0], mostM: [200, 100, 100], centreM: [150, 50, 50], edgeM: 100, side: 1 };

it('queues each dated box once, rejects stale results and reports crew failures', async () => {
  const sent: BrickRequest[] = [];
  const run: Crew['run'] = async (_, _job, data) => {
    sent.push(data as BrickRequest);
    if (sent.length === 2) throw new Error('lost hand');
    return { result: { ok: true, value: undefined }, fillMs: 3 };
  };
  const jobs = new Jobs({ run, size: 1, stop() {} });
  let wake!: () => void;
  const woken = () => new Promise<void>(resolve => { wake = resolve; });
  const ahead = bricksAhead(universe, jobs, () => wake());
  const need = (at = moment) => ahead.need('cell', address, at, box, 2);
  const first = woken();
  expect(need()).toBeUndefined();
  expect(need()).toBeUndefined();
  expect(ahead.late).toEqual(['cell']);
  await first;
  expect(sent).toHaveLength(1);
  expect(sent[0]!.ticks).toBe(written(moment));
  expect(need()?.fillMs).toBe(3);
  const second = woken();
  ahead.moved();
  expect(need()?.fillMs, 'what was made before the world moved stands meanwhile').toBe(3);
  await second;
  expect([...ahead.held.values()].map(({ made }) => made?.result)).toMatchObject([{ ok: false, error: { kind: 'not-loaded', why: 'Error: lost hand' } }]);
  expect(need()?.fillMs, 'and when its successor is lost').toBe(3);
  expect(need(moment + 1n)?.fillMs).toBe(3);
  jobs.stop();
});

it('shows the brick made before in a place until the new one there has come, and keeps a good one before a failed one', async () => {
  let turn = 0;
  const jobs = new Jobs({ size: 1, stop() {}, run: async () => { if (++turn === 2) throw new Error('lost hand'); return { result: { ok: true, value: undefined }, fillMs: turn }; } });
  let told = 0;
  const ahead = bricksAhead(universe, jobs, () => { told++; }), need = (side: number) => ahead.need('cell', address, moment, { ...box, side }, 2);
  const done = () => { const before = told; return vi.waitFor(() => { expect(told).toBeGreaterThan(before); }); };
  expect(need(1)).toBeUndefined();
  await done();
  expect(need(1)?.fillMs).toBe(1);
  expect(need(2)?.fillMs, 'the coarse brick stands in').toBe(1);
  await done();
  expect(need(2)?.fillMs, 'the good one stays before a failed one').toBe(1);
  expect(need(4)?.fillMs).toBe(1);
  await done();
  expect(need(4)?.fillMs).toBe(3);
  ahead.moved();
  expect(need(4)?.fillMs, 'a world that moved keeps its clouds until the new ones are there').toBe(3);
  jobs.stop();
});

it('keeps the clouds that the eye has turned from, and lets the longest rested go when there are too many', async () => {
  const jobs = new Jobs({ size: 1, stop() {}, run: async () => ({ result: { ok: true, value: undefined }, fillMs: 1 }) });
  const ahead = bricksAhead(universe, jobs, () => {}), need = (name: string) => ahead.need(name, address, moment, { ...box, centreM: [Number(name), 0, 0] }, 2);
  need('0');
  await vi.waitFor(() => { expect(need('0')).toBeDefined(); });
  for (let frame = 0; frame < 2; frame++) ahead.begin();
  expect(need('0'), 'two frames away and back').toBeDefined();
  for (let other = 1; other <= 300; other++) { need(String(other)); await vi.waitFor(() => { expect(need(String(other))).toBeDefined(); }); ahead.begin(); }
  ahead.begin();
  expect(ahead.held.size).toBe(128);
  expect(need('0')).toBeUndefined();
  jobs.stop();
});

it('lights a cloud in the bands of the picture, and again when the picture is seen in others', async () => {
  const sent: BrickRequest[] = [], jobs = new Jobs({ size: 1, stop() {}, run: async (_, _job, data) => { sent.push(data as BrickRequest); return { result: { ok: true, value: undefined }, fillMs: 1 }; } });
  const ahead = bricksAhead(universe, jobs, () => {}), eyeM = [0, 0, 0] as const, redder = { ...visibleBands, z: 0.1 };
  for (const bands of [visibleBands, structuredClone(visibleBands), redder]) ahead.need('cell', address, moment, { ...box, eyeM: [...eyeM], bands }, 2);
  await vi.waitFor(() => { expect(sent).toHaveLength(2); });
  expect(sent.map(({ box: { bands } }) => bands!.z)).toEqual([0, 0.1]);
  const lit: unknown[] = [], clouds = { volume: (...[, , bands]: unknown[]) => { lit.push(bands); return { ok: true, value: undefined }; } };
  fillVolume(clouds as never, sent[1]!.box);
  expect(fillVolume(clouds as never, { ...box, eyeM: [...eyeM] })).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  expect(lit).toEqual([redder]);
  jobs.stop();
});

it('opens the cloud plug in the crew and fills the same generated atmosphere', async () => {
  const take = facesFor(plugs, universe)(plug);
  const clouds = valueOf(await atPlace(take, 'clouds', { address, moment }));
  const { surfaceM } = valueOf(clouds.column({ direction: [1, 0, 0], cellM: 50 }));
  const region: Fill = { ...box, leastM: [surfaceM, 0, 0], mostM: [surfaceM + 100, 100, 100],
    centreM: [surfaceM + 50, 50, 50], eyeM: [surfaceM + 200, 50, 50], side: 2 };
  const request = { ...universe, address, ticks: written(moment), revision: 0, box: region };
  const source = cloudJobs.id, job = 'brick';
  const run = valueOf((await pluggedJobs([plug])(source, job))!);
  const made = await run({ source, job, data: request, id: 1 });
  expect(made?.reply).toMatchObject({ made: { result: fillVolume(clouds, region), fillMs: expect.any(Number) } });
  expect((await cloudJobs.jobs.brick.run({ ...request, ticks: 'oops' })).result)
    .toMatchObject({ ok: false, error: { kind: 'outside-law' } });
}, 120000);
