import { expect, it } from 'vitest';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';

async function begun(wishes: readonly (readonly [name: string, estimateMs: number, errorPx: number])[]) {
  const order: string[] = [];
  const jobs = new Jobs({ size: 1, stop() {}, run: async (_, job) => { order.push(job); return {}; } });
  const source = { id: 'ground', jobs: { held: { estimateMs: 50 }, ...Object.fromEntries(wishes.map(([name, estimateMs]) => [name, { estimateMs }])) } };
  const first = jobs.request(source, 'held', {}, 'frame'), rest = wishes.map(([name, , px]) => jobs.request(source, name, {}, 'screen', undefined, () => px));
  await Promise.all([first, ...rest]);
  jobs.stop();
  return order.slice(1);
}

it('makes what has no cover yet first, the widest gap before the narrower, whatever it costs', async () => {
  expect(await begun([['grain', 11, 3], ['near', 400, 60], ['far', 100, 40]])).toEqual(['near', 'far', 'grain']);
});

it('then makes what mends the most of the picture in each millisecond, not what is shortest nor what is most wrong', async () => {
  expect(await begun([['short', 30, 1.2], ['dear', 600, 9], ['worth', 60, 6]])).toEqual(['worth', 'short', 'dear']);
});

it('begins the piece with the longest way behind it first and lets it go through, though the crew keeps a hand for short work', async () => {
  const begun: { job: string; through: boolean }[] = [];
  const jobs = new Jobs({ size: 2, ahead: () => false, stop() {}, run: (_, job, ...rest) => { begun.push({ job, through: !!rest[9] }); rest[9]?.(() => undefined); return new Promise(() => undefined); } });
  const source = { id: 'world', jobs: { short: { estimateMs: 2 }, sheet: { estimateMs: 80 }, globe: { estimateMs: 2700, opens: 2000 }, air: { estimateMs: 6400, opens: 700 } } };
  const ask = (job: string, px: number) => { void jobs.request(source, job, {}, 'screen', undefined, () => px).catch(() => undefined); };
  ask('short', 20);
  ask('sheet', 60);
  ask('globe', 4);
  ask('air', 4);
  expect(begun).toEqual([{ job: 'sheet', through: false }, { job: 'globe', through: true }]);
  jobs.stop();
});

it('puts the search for a visited star before far tiles that are wrong by many pixels, and lays none of those behind it in its own hand', async () => {
  const begun: string[] = [], answers: (() => void)[] = [];
  const jobs = new Jobs({ size: 1, available: () => begun.length === answers.length && !held, behind: () => true, stop() {}, run: (_, job) => { begun.push(job); held = true; return new Promise(done => { answers.push(() => { held = false; done({}); }); }); } });
  let held = false;
  const source = { id: 'web', jobs: { tile: { estimateMs: 40 }, record: { estimateMs: 40, opens: 18_000 } } };
  const ask = (job: string, n: number, px: number) => { void jobs.request(source, job, { n }, 'screen', undefined, () => px).catch(() => undefined); };
  ask('tile', 0, 20);
  ask('tile', 1, 20);
  const before = begun.length;
  ask('record', 0, 0);
  ask('tile', 2, 20);
  expect(begun).toHaveLength(before);
  answers[0]!();
  await new Promise(done => { setTimeout(done, 0); });
  answers[1]?.();
  await new Promise(done => { setTimeout(done, 0); });
  expect(begun.slice(before)[0]).toBe('record');
  jobs.stop();
});

it('begins what a press asked for while the longest works of the picture it leaves hold their hands', async () => {
  const begun: string[] = [];
  // source: an arrival on the twin (1 January 2027), every hand had short pieces lying before it and the star of the press waited .7 s
  const jobs = new Jobs({ size: 3, hands: 3, available: () => begun.length < 2, stop() {}, run: (_, job, ...rest) => { begun.push(job); rest[9]?.(() => undefined); return new Promise(() => undefined); } });
  const source = { id: 'sky', jobs: { galaxy: { estimateMs: 5000, opens: 12_000 }, tile: { estimateMs: 90 }, star: { estimateMs: 400 } } };
  const ask = (job: string, n: number, reason: 'screen' | 'pressed') => { void jobs.request(source, job, { n }, reason, undefined, () => 40).catch(() => undefined); };
  ask('galaxy', 0, 'screen');
  ask('galaxy', 1, 'screen');
  ask('galaxy', 2, 'screen');
  ask('star', 0, 'pressed');
  expect(begun).toContain('star');
  jobs.stop();
});

it('leaves what is asked about an expected place behind what is seen, until that place is pressed', async () => {
  const begun: string[] = [], answers: (() => void)[] = [];
  const jobs = new Jobs({ size: 1, hands: 1, available: () => begun.length === answers.length && !held, stop() {}, run: (_, job, data) => { begun.push(job + (data as { n?: number }).n); held = true; return new Promise(done => { answers.push(() => { held = false; done({}); }); }); } });
  let held = false;
  const source = { id: 'sky', jobs: { tile: { estimateMs: 90 }, land: { estimateMs: 60 } } };
  const ask = (job: string, data: object) => { void jobs.request(source, job, data, 'screen', undefined, () => 4).catch(() => undefined); };
  const next = async () => { answers[begun.length - 1]!(); await new Promise(done => { setTimeout(done, 0); }); };
  ask('tile', { n: 0 });
  jobs.expect('galaxy>star>A1');
  ask('land', { n: 9, address: 'galaxy>star>A1' });
  for (const n of [1, 2, 3]) ask('tile', { n });
  await next();
  expect(begun).toEqual(['tile0', 'tile1']);
  jobs.pressed();
  await next();
  expect(begun).toEqual(['tile0', 'tile1', 'land9']);
  jobs.stop();
});
