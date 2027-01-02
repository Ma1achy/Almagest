import { expect, it } from 'vitest';
import type { Errand } from '../../../../../src/engine/run/jobs/priority';
import { READY, THROUGH_MS, workerCrew, type CrewMessage, type CrewPort } from '../../../../../src/engine/run/jobs/crew';
import { planetPlan } from '../../../../../src/kinds/land/planet/requests';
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

it('makes light that only grows sharper far off after every page that is wrong by more than a pixel, however many it is wrong by itself, and before those that are wrong by less', async () => {
  const order: string[] = [], jobs = new Jobs({ size: 1, stop() {}, run: async (_, job) => { order.push(job); return {}; } });
  const source = { id: 'sky', jobs: { held: { estimateMs: 50 }, sky: { estimateMs: 4500, sliceMs: () => 100 }, page: { estimateMs: 60 }, far: { estimateMs: 60 } } };
  const ask = (job: string, reason: 'frame' | 'finer' | 'screen' | 'going', px: number) => jobs.request(source, job, {}, reason, undefined, () => px);
  await Promise.all([ask('held', 'frame', 0), ask('sky', 'finer', 400), ask('page', 'screen', 2), ask('far', 'going', .5)]);
  jobs.stop();
  expect(order).toEqual(['held', 'page', 'sky', 'far']);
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

it('makes the first forms of a place that was pressed before whatever the view still lacks that is left, and nothing else of it', async () => {
  const order: string[] = [], jobs = new Jobs({ size: 1, stop() {}, run: async (_, job) => { order.push(job); return {}; } });
  const source = { id: 'sky', jobs: { held: { estimateMs: 50 }, matter: { estimateMs: 8000, first: true as const, sliceMs: () => 8 }, land: { estimateMs: 60, first: true as const }, crust: { estimateMs: 320 } } };
  const ask = (job: string, reason: 'frame' | 'screen', px: number, address?: string) => jobs.request(source, job, { address }, reason, undefined, () => px);
  const all = [ask('held', 'frame', 0), ask('matter', 'frame', 40), ask('crust', 'screen', 0, 'galaxy>star>Moon'), ask('land', 'screen', 0, 'galaxy>star>Moon')];
  jobs.press('galaxy>star>Moon>ground');
  await Promise.all(all);
  jobs.stop();
  expect(order).toEqual(['held', 'land', 'matter', 'crust']);
});

it('leaves the galaxy of a star that is only listed behind the picture, also when another star is pressed, and lifts it when that star is', async () => {
  const begun: string[] = [], answers: (() => void)[] = [], told: (string | undefined)[] = [];
  let held = false;
  const jobs = new Jobs({ size: 1, hands: 1, available: () => !held, stop() {}, run: (_, job, data) => { begun.push(job + (data as { n: number }).n); held = true; return new Promise(done => { answers.push(() => { held = false; done({}); }); }); } });
  const source = { id: 'sky', jobs: { tile: { estimateMs: 90 }, galaxy: { estimateMs: 60 } } };
  const ask = (job: string, n: number, why: Errand) => { void jobs.request(source, job, { n, address: 'galaxy' }, why, undefined, () => 4).catch(() => undefined); };
  const next = async () => { answers[begun.length - 1]!(); await new Promise(done => { setTimeout(done, 0); }); };
  jobs.tellExpected(address => { told.push(address); });
  ask('tile', 0, 'screen');
  jobs.expect('galaxy>star');
  ask('galaxy', 9, { reason: 'pressed', of: 'galaxy>star' });
  for (const n of [1, 2, 3]) ask('tile', n, 'screen');
  await next();
  jobs.pressed('galaxy>other>A1');
  await next();
  expect(begun).toEqual(['tile0', 'tile1', 'tile2']);
  jobs.pressed('galaxy>star>A1');
  await next();
  expect(begun).toEqual(['tile0', 'tile1', 'tile2', 'galaxy9']);
  expect(told).toEqual(['galaxy>star', undefined]);
  jobs.stop();
});

it('lets hands at rest begin long work only where it can be put aside', async () => {
  const begun: string[] = [];
  const jobs = new Jobs({ size: 4, stop() {}, run: async (_, job) => { begun.push(job); return {}; } });
  const source = { id: 'sky', jobs: { whole: { estimateMs: 6000 }, root: { estimateMs: 6000, inPieces: true as const } } };
  for (const job of ['whole', 'root']) void jobs.request(source, job, {}, 'search').catch(() => undefined);
  await new Promise(done => { setTimeout(done, 0); });
  expect(begun).toEqual(['root']);
  jobs.stop();
});
// source: a cold jump to Mars on the chip (1 January 2027), whose sky waited while the hands made far web, regions and nebulae
function sixHands() {
  const begun: string[] = [], pauses: (() => void)[] = [];
  const jobs = new Jobs({ size: 6, hands: 6, stop() {}, run: (_, job, ...rest) => { begun.push(job); return new Promise(() => { const pause = rest[5]; if (pause) pauses.push(() => { pause({ ready: () => true, resume() { begun.push(job); }, drop() {} }); }); }); } });
  const source = { id: 'sky', jobs: { web: { estimateMs: 40, sliceMs: () => 20 }, gas: { estimateMs: 12_000, sliceMs: () => 100 }, form: { estimateMs: 9000 }, page: { estimateMs: 60 }, air: { estimateMs: 300, first: true as const } } };
  const ask = (job: string, n: number, reason: 'frame' | 'finer' | 'screen' | 'going', px = 0) => { void jobs.request(source, job, { n }, reason, undefined, () => px).catch(() => undefined); };
  return { jobs, begun, pauses, ask, count: (job: string) => begun.filter(one => one === job).length };
}

it('leaves a third of the hands free of work that the picture can wait for, while anything it lacks is under way', () => {
  const { jobs, begun, ask } = sixHands();
  ask('page', 0, 'screen', 40);
  for (let n = 0; n < 8; n++) { ask('web', n, 'going'); ask('gas', n, 'finer', 400); }
  expect(begun).toHaveLength(5);
  ask('air', 0, 'screen', 400);
  expect(begun.at(-1)).toBe('air');
  jobs.stop();
});

it('gives work that cannot be put aside no more than two thirds of the hands, also while nothing else is asked for, and all hands to what can', () => {
  const whole = sixHands(), pieces = sixHands();
  for (let n = 0; n < 8; n++) { whole.ask('form', n, 'finer', 400); pieces.ask('gas', n, 'finer', 400); }
  expect([whole.begun.length, pieces.begun.length]).toEqual([4, 6]);
  whole.jobs.stop(); pieces.jobs.stop();
});

it('begins what the picture lacks when the first slice of a long work ends, and not that work again', () => {
  const { jobs, begun, pauses, ask, count } = sixHands();
  for (let n = 0; n < 6; n++) ask('gas', n, 'finer', 400);
  ask('page', 0, 'screen', 40);
  expect(count('page')).toBe(0);
  pauses[0]!();
  expect(begun).toHaveLength(7);
  expect(count('page')).toBe(1);
  pauses[1]!();
  expect(count('gas')).toBe(6);
  jobs.stop();
});

it('makes the first form of a kind before the fine forms of all others, however many pixels those are wrong by', async () => {
  const order: string[] = [], jobs = new Jobs({ size: 1, stop() {}, run: async (_, job) => { order.push(job); return {}; } });
  const source = { id: 'world', jobs: { held: { estimateMs: 50 }, page: { estimateMs: 60 }, air: { estimateMs: 300, first: true as const } } };
  const ask = (job: string, px: number) => jobs.request(source, job, {}, 'screen', undefined, () => px);
  await Promise.all([ask('held', 2), ask('page', 400), ask('air', 2)]);
  jobs.stop();
  expect(order).toEqual(['held', 'air', 'page']);
});

it('takes work that changes a hundredth of a pixel for work that no picture shows, as the far web behind daylight', () => {
  const { jobs, begun, ask, count } = sixHands();
  for (let n = 0; n < 8; n++) ask('web', n, 'going', .01);
  expect(count('web')).toBe(5);
  ask('air', 0, 'screen', 400);
  expect(begun.at(-1)).toBe('air');
  jobs.stop();
});

it('makes a first sky before a chain of fine ground pages that were asked for before it, also where it fills less than a pixel', async () => {
  for (const px of [400, .5]) {
    const order: string[] = [], jobs = new Jobs({ size: 1, stop() {}, run: async (_, job) => { order.push(job); return {}; } });
    const source = { id: 'world', jobs: { held: { estimateMs: 50 }, page: { estimateMs: 90, opens: 1000 }, air: { estimateMs: 300, first: true as const } } };
    const ask = (job: string, n: number, errorPx: number) => jobs.request(source, job, { n }, 'screen', undefined, () => errorPx);
    await Promise.all([ask('held', 0, 2), ask('page', 0, 200), ask('page', 1, 200), ask('page', 2, 200), ask('air', 0, px)]);
    jobs.stop();
    expect(order).toEqual(['held', 'air', 'page', 'page', 'page']);
  }
});

// source: a cold jump to the meadow on the twin (1 January 2027), four hands of the frame worker: two galaxies and two airs went through before the charter of the world began
it('begins the charter of a world when the next hand is free, though the longest ways hold all places they may have', () => {
  const begun: string[] = [], ends: (() => void)[] = [];
  const jobs = new Jobs({ size: 4, hands: 4, stop() {}, run: (_, job, ...rest) => { begun.push(job); rest[9]?.(() => undefined); return new Promise(done => { ends.push(() => { done({}); }); }); } });
  const source = { id: 'world', jobs: { galaxy: { estimateMs: 5000, opens: 12_000 }, air: { estimateMs: 6400, opens: 1500 }, stands: { estimateMs: 40 }, ...planetPlan.jobs } };
  const ask = (job: string, n: number, px = 0) => { void jobs.request(source, job, { n, planet: { seed: n }, radiusM: 1 }, 'screen', undefined, () => px).catch(() => undefined); };
  for (const n of [0, 1]) { ask('galaxy', n, 300); ask('air', n, 300); }
  ask('stands', 0, 3);
  expect(begun).toEqual(['galaxy', 'air', 'stands']);
  ask('charter', 0, 300);
  expect(begun.at(-1)).toBe('charter');
  jobs.stop();
});

it('begins the charter of another world at once while the first pages of three worlds fill the hands and the queue', async () => {
  const sent: string[] = [], waiting: (() => void)[] = [], hands = 4;
  const jobs = new Jobs(workerCrew(() => {
    const port: CrewPort = { terminate() {}, postMessage(call) {
      if (!('job' in call)) return;
      sent.push(call.job);
      waiting.push(() => { port.onmessage!({ data: { id: call.id, made: {}, ms: 2 } } as MessageEvent<CrewMessage>); });
    } };
    queueMicrotask(() => { port.onmessage?.({ data: READY } as MessageEvent<CrewMessage>); });
    return port;
  }, hands));
  const ask = (job: string, data: object, px: number) => { void jobs.request(planetPlan, job, data, 'screen', undefined, () => px).catch(() => undefined); };
  const next = async () => { waiting.shift()!(); await new Promise(done => { setTimeout(done, 0); }); };
  // source: MOST_ASKED of ground.ts, a world asks for no more pages at once
  for (let n = 0; n < 3 * 256; n++) ask('preview', { land: {}, face: 0, level: 9, i: n, j: 0 }, 900 - n);
  for (let n = 0; n < 2 * hands; n++) await next();
  const before = sent.length;
  ask('charter', { planet: { seed: 9 }, radiusM: 1 }, 4);
  expect(sent[before]).toBe('charter');
  jobs.stop();
});

it('lays the pages of a ground on a free hand first, and not on the one that makes the climate', async () => {
  const sent: string[][] = [];
  const jobs = new Jobs(workerCrew(() => {
    const own: string[] = [], port: CrewPort = { terminate() {}, postMessage(call) { if ('job' in call) own.push(call.job); } };
    sent.push(own);
    queueMicrotask(() => { port.onmessage?.({ data: READY } as MessageEvent<CrewMessage>); });
    return port;
  }, 4));
  const ask = (job: string, data: object) => { void jobs.request(planetPlan, job, data, 'screen', undefined, () => 300).catch(() => undefined); };
  ask('climate', { planet: { seed: 9 }, radiusM: 1 });
  await new Promise(done => { setTimeout(done, 0); });
  for (let n = 0; n < 8; n++) ask('preview', { land: {}, face: 0, level: 9, i: n, j: 0 });
  expect(sent[0]).toEqual(['climate']);
  expect(sent.slice(1).flat()).toHaveLength(8);
  jobs.stop();
});

it('leaves the hand where a begun page rests to that page, and gives it to a long unbroken work only when what rests can wait', async () => {
  for (const reason of ['screen', 'finer'] as const) {
    const sent: string[][] = [], ids: number[][] = [], ports: CrewPort[] = [];
    const jobs = new Jobs(workerCrew(() => {
      const own: string[] = [], called: number[] = [], port: CrewPort = { terminate() {}, postMessage(call) { if ('job' in call) { own.push(call.job); called.push(call.id); } else if ('step' in call) own.push(call.step); } };
      sent.push(own); ids.push(called); ports.push(port);
      queueMicrotask(() => { port.onmessage?.({ data: READY } as MessageEvent<CrewMessage>); });
      return port;
    }, 2));
    const plan = { id: 'sky', jobs: { page: { estimateMs: 400, sliceMs: () => 20 }, sheet: { estimateMs: 300 }, galaxy: { estimateMs: 5000, opens: 12_000 } } };
    const ask = (job: string, why: 'screen' | 'finer', px: number) => { void jobs.request(plan, job, {}, why, undefined, () => px).catch(() => undefined); };
    ask('page', reason, 40);
    ask('sheet', 'screen', 40);
    await new Promise(done => { setTimeout(done, 0); });
    ask('galaxy', 'screen', 300);
    const hand = sent.findIndex(own => own.includes('page'));
    ports[hand]!.onmessage!({ data: { id: ids[hand]![0]!, paused: true } } as MessageEvent<CrewMessage>);
    expect(sent[hand]).toEqual(['page', reason === 'screen' ? 'resume' : 'galaxy']);
    expect(sent[1 - hand]).toEqual(['sheet']);
    jobs.stop();
  }
});

// source: a cold jump to Mars on the twin (1 January 2027)
it('keeps no hand for short work that cannot begin, and gives it to the first form of the air and to a page', () => {
  const begun: string[] = [];
  const jobs = new Jobs({ size: 6, hands: 6, ahead: () => false, stop() {}, run: (_, job) => { begun.push(job); return new Promise(() => undefined); } });
  const source = { id: 'planet', jobs: { galaxy: { estimateMs: 6000 }, short: { estimateMs: 2 }, air: { estimateMs: 300, first: true as const }, page: { estimateMs: 60 } } };
  const ask = (job: string, n: number, px: number, reason: 'screen' | 'going' = 'screen') => { void jobs.request(source, job, { n }, reason, undefined, () => px).catch(() => undefined); };
  for (let n = 0; n < 5; n++) ask('short', n, .001, 'going');
  for (let n = 0; n < 3; n++) ask('galaxy', n, 4);
  ask('page', 0, 20);
  ask('air', 0, 346);
  expect(begun).toEqual(['galaxy', 'galaxy', 'galaxy', 'page', 'air']);
  jobs.stop();
});

it('makes a first sky before far web and gas that are asked for with the frame and lack less, and what no pixel shows last', async () => {
  const order: string[] = [], jobs = new Jobs({ size: 1, stop() {}, run: async (_, job) => { order.push(job); return {}; } });
  const source = { id: 'arrival', jobs: { held: { estimateMs: 50 }, sky: { estimateMs: 300, first: true as const }, web: { estimateMs: 40 }, gas: { estimateMs: 60 }, hidden: { estimateMs: 40 }, page: { estimateMs: 60 } } };
  const ask = (job: string, reason: 'frame' | 'screen', px: number) => jobs.request(source, job, {}, reason, undefined, () => px);
  await Promise.all([ask('held', 'frame', 0), ask('hidden', 'frame', .01), ask('web', 'frame', 1), ask('gas', 'frame', 40), ask('page', 'screen', 2), ask('sky', 'screen', 346)]);
  jobs.stop();
  expect(order[0]).toBe('held');
  expect(order[1]).toBe('sky');
  expect(order.at(-1)).toBe('hidden');
});

it('groups plate checkpoints on the worker and hands over as soon as short work may wait no longer', () => {
  for (const job of [planetPlan.jobs.charter, planetPlan.jobs.crust]) {
    expect(job.sliceMs()).toBe(THROUGH_MS);
  }
});
