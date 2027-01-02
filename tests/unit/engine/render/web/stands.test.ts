import { expect, it, vi } from 'vitest';
import { WebSea } from '../../../../../src/engine/render/web/sea';
import { prepareStands } from '../../../../../src/engine/render/waters/level';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { webTileJobs } from '../../../../../src/engine/simulate/web/work';
import { coarseWebField } from '../../../../../src/universe/web/coarse-field';

it('samples only visible web octants on the crew and keeps the same marks', async () => {
  const sea = new WebSea(1, 1);
  sea.put({ level: 4, cell: [1, 0, 0] });
  sea.put({ level: 4, cell: [-3, 0, 0] });
  const tile = [...sea.shown][0]!;
  tile.covered = 254;
  const frustum = { eyeMpc: [0, 0, 0] as [number, number, number], planes: [{ nx: 1, ny: 0, nz: 0, ax: 1, ay: 0, az: 0 }] };
  const alone = new WebSea(1, 1);
  alone.put({ level: 4, cell: [1, 0, 0] });
  const expected = alone.block([...alone.shown][0]!, 0, 2);
  const run = vi.fn(async (_source: string, job: string, data: unknown) => {
    expect(job).toBe('stands');
    return structuredClone(webTileJobs.jobs.stands.run(data as never));
  });
  const jobs = new Jobs({ size: 1, run, stop() {} });
  const sample = vi.spyOn(coarseWebField(1), 'sampleAt');
  try {
    expect((await prepareStands(sea, frustum, jobs)).ok).toBe(true);
    expect(sample).toHaveBeenCalledTimes(expected.count);
    sample.mockClear();
    expect(sea.block(tile, 0, 2).words).toEqual(expected.words);
    expect(sample).not.toHaveBeenCalled();
    await prepareStands(sea, frustum, jobs);
    expect(run).toHaveBeenCalledTimes(1);
  } finally { sample.mockRestore(); jobs.stop(); }
});

it('finishes the web needed to choose a frame before refining the previous frame on one hand', async () => {
  const sea = new WebSea(1, 1, undefined, true);
  sea.put({ level: 4, cell: [1, 0, 0] });
  const frustum = { eyeMpc: [0, 0, 0] as [number, number, number], planes: [] };
  const source = { id: 'test', jobs: { refine: { estimateMs: 40, run: () => ({}) } } };
  const calls: string[] = [];
  const jobs = new Jobs({ size: 1, stop() {}, async run(_, job, data) {
    calls.push(job);
    return job === 'stands' ? webTileJobs.jobs.stands.run(data as never) : {};
  } });
  try {
    const busy = jobs.request(source, 'refine', 1, 'screen');
    const previous = jobs.request(source, 'refine', 2, 'screen', undefined, () => 100);
    const frame = prepareStands(sea, frustum, jobs);
    const [,, result] = await Promise.all([busy, previous, frame]);
    expect(result.ok).toBe(true);
    expect(calls).toEqual(['refine', 'stands', 'refine']);
    await prepareStands(sea, frustum, jobs);
    expect(sea.waitingForSamples).toBe(false);
    calls.length = 0;
    sea.put({ level: 5, cell: [2, 0, 0] });
    const asked = jobs.request(source, 'refine', 3, 'screen'), next = jobs.request(source, 'refine', 4, 'screen', undefined, () => 100);
    const finer = prepareStands(sea, frustum, jobs);
    expect(sea.waitingForSamples).toBe(false);
    await Promise.all([asked, next, finer]);
    expect(calls).toEqual(['refine', 'refine', 'stands']);
  } finally { jobs.stop(); }
});

it('keeps a sampled parent while a crew cannot supply its finer web tile', async () => {
  const sea = new WebSea(1, 1, undefined, true);
  const frustum = { eyeMpc: [0, 0, 0] as [number, number, number], planes: [] };
  const parent = { level: 4, cell: [1, 0, 0] as [number, number, number] };
  const child = { level: 5, cell: [2, 0, 0] as [number, number, number] };
  let letWork = () => {};
  const run = vi.fn(async (_source: string, _job: string, ask: Parameters<typeof webTileJobs.jobs.stands.run>[0]) => {
    if (ask.tiles.some(tile => tile.level === child.level)) await new Promise<void>(done => { letWork = done; });
    return webTileJobs.jobs.stands.run(ask);
  });
  const jobs = new Jobs({ size: 1, run: (source, job, ask) => run(source, job, ask as never), stop() {} });
  try {
    sea.put(parent);
    await prepareStands(sea, frustum, jobs);
    const [coarse] = sea.shown;
    const previous = coarse!.samples;
    sea.put(child);
    const fine = [...sea.shown][1]!;
    const worked = prepareStands(sea, frustum, jobs);
    await prepareStands(sea, frustum, jobs);
    expect(sea.standsReady(fine)).toBe(false);
    expect(coarse!.covered & 1).toBe(0);
    expect(coarse!.samples).toBe(previous);
    expect(run).toHaveBeenCalledTimes(2);
    letWork();
    expect((await worked).ok).toBe(true);
    expect(sea.standsReady(fine)).toBe(true);
    expect(coarse!.covered & 1).toBe(1);
  } finally { letWork(); jobs.stop(); }
});

it('keeps stand frustum bounds until the samples or the frame change', () => {
  const sea = new WebSea(1, 1);
  sea.put({ level: 4, cell: [1, 0, 0] });
  const [tile] = sea.shown;
  const coarse = sea.box(tile!, 0);
  expect(sea.box(tile!, 0)).toBe(coarse);
  sea.block(tile!, 0, 0);
  const sampled = sea.box(tile!, 0);
  expect(sampled).not.toEqual(coarse);
  expect(sea.box(tile!, 0)).toBe(sampled);
  sea.rebase([1, 0, 0]);
  expect(sea.box(tile!, 0)).toEqual({ ...coarse, midX: coarse.midX - 1 });
});
