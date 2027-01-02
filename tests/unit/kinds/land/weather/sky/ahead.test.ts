import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../../src/core/result';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import { jobKey, Jobs, type Crew } from '../../../../../../src/engine/run/jobs/queue';
import { skiesAhead } from '../../../../../../src/kinds/land/weather/sky/ahead';
import type { AirRequest, SkyRequest } from '../../../../../../src/kinds/land/weather/sky/jobs';
import { AIR_STRIPS } from '../../../../../../src/kinds/land/weather/sky/globe';
import { SHARPNESS } from '../../../../../../src/kinds/land/weather/sky/plan';
import { NONE } from '../../../../../../src/universe/common';
import { steps, YEAR_STEPS } from '../../../../../../src/universe/time/clock';

const up: Vector3 = [0, 0, 1], east: Vector3 = [1, 0, 0], address = 'a>b>c', moment = steps(43200), near = { radiusKm: 6371, pixelKm: 0.01 };

const missing = failed({ kind: 'part-not-in-yet' as const, what: 'waters' });
function opened(answer: (request: SkyRequest) => object, answers = true, kept?: Jobs['kept'], edits = 'as made') {
  const sent: SkyRequest[] = [];
  const airAsks: AirRequest[] = [];
  let read = 0;
  const run: Crew['run'] = async (_, job, data) => {
    if (job === 'sky-air') {
      const request = data as AirRequest;
      airAsks.push(request);
      read++;
      return { result: answers ? succeeded({ row: request.strip, radiusM: 6371000 }) : missing };
    }
    if (job === 'sky-ready') return succeeded(undefined);
    if (job === 'rain') return succeeded(undefined);
    if (job === 'sky-footprint') return succeeded(new Float32Array([1]));
    if (job === 'sky-trace') return succeeded({ indices: new Float32Array([1]), values: new Float32Array([1]) });
    if (job === 'sky-rows') return succeeded({ flowKmH: up });
    sent.push(data as SkyRequest);
    return { result: answer(data as SkyRequest) };
  };
  let wake!: () => void;
  const woken = () => new Promise<void>(resolve => { wake = resolve; });
  const queue = new Jobs({ run, size: 1, stop() {} });
  if (kept) queue.kept = kept;
  const skies = skiesAhead({ seed: 1, how: NONE }, queue, () => wake(), async () => succeeded(edits));
  return { sent, skies, woken, airAsks, read: () => read };
}

it('sharpens one sky step by step and leaves the last standing while the next is laid', async () => {
  const { sent, skies, woken, read } = opened(({ seen }) => succeeded(seen)), here = { up, ahead: up, set: 0 };
  expect(skies.need(address, moment, here, 100, near)).toBeUndefined();
  for (let sharp = 0; sharp < SHARPNESS.length; sharp++) {
    expect(skies.late).toHaveLength(1);
    await woken();
    expect(skies.need(address, moment, here, 100, near)).toEqual(succeeded({ ...here, sharp }));
  }
  expect(skies.late).toEqual([]);
  const beside = { up: east, ahead: east, set: 0 };
  expect(skies.need(address, moment, beside, 100, near)).toEqual(succeeded({ ...here, sharp: SHARPNESS.length - 1 }));
  await woken();
  expect(skies.need(address, moment, beside, 100, near)).toEqual(succeeded({ ...beside, sharp: 2 }));
  await woken();
  expect(sent.map(({ seen }) => seen.sharp)).toEqual([0, 1, 2, 3, 2, 3]);
  expect(read()).toBe(AIR_STRIPS);
  expect(sent.map(({ air }) => air?.length)).toEqual([undefined, ...sent.slice(1).map(() => AIR_STRIPS)]);
});

it('keeps a refusal and does not ask again until something has moved', async () => {
  const { sent, skies, woken } = opened(() => missing), here = { up, ahead: up, set: 0 };
  skies.need(address, moment, here, 100, near);
  await woken();
  expect(skies.need(address, moment, here, 100, near)).toEqual(missing);
  expect(skies.late).toEqual([]);
  expect(sent).toHaveLength(1);
  skies.moved([address]);
  expect(skies.need(address, moment, here, 100, near)).toBeUndefined();
});

it('leaves the last good step standing after a refusal and asks again at the next date', async () => {
  const here = { up, ahead: up, set: 0 }, later = steps(43800);
  for (const failsAt of [0, 1]) {
    let refusing = true;
    const { sent, skies, woken } = opened(({ seen }) => refusing && seen.sharp === failsAt ? missing : succeeded(seen));
    const ask = (at = moment) => skies.need(address, at, here, 100, near);
    for (let step = 0; step <= failsAt; step++) { ask(); await woken(); }
    const standing = failsAt === 0 ? missing : succeeded({ ...here, sharp: 0 });
    expect(ask()).toEqual(standing);
    expect(skies.late).toEqual([]);
    expect(skies.fault(address)).toEqual(missing.error);
    expect(sent).toHaveLength(failsAt + 1);
    refusing = false;
    const next = woken();
    expect(ask(later)).toEqual(failsAt === 0 ? undefined : standing);
    expect(skies.late).toEqual([address + ' sky']);
    await next;
    expect(sent.at(-1)?.ticks).not.toEqual(sent[0]?.ticks);
    expect(skies.fault(address)).toBeUndefined();
  }
});

it('keeps a sky while the eye is turned from it, when its world moves and when its successor is lost', async () => {
  let lost = false;
  const { skies, woken } = opened(({ seen }) => lost ? failed({ kind: 'not-loaded', face: 'clouds', why: 'lost hand' }) : succeeded(seen)), here = { up, ahead: up, set: 0 };
  skies.need(address, moment, here, 100, near);
  await woken();
  for (let frame = 0; frame < 2; frame++) skies.begin();
  expect(skies.need(address, moment, here, 100, near)).toEqual(succeeded({ ...here, sharp: 0 }));
  lost = true;
  skies.moved([address]);
  const next = woken();
  expect(skies.need(address, moment, here, 100, near)?.ok).toBe(true);
  await next;
  expect(skies.need(address, moment, here, 100, near)?.ok).toBe(true);
});

it('lays no sky over a world whose weather is refused, and says why', async () => {
  const { sent, skies, woken } = opened(() => missing, false), here = { up, ahead: up, set: 0 };
  skies.need(address, moment, here, 100, near);
  await woken();
  expect(skies.need(address, moment, here, 100, near)).toEqual(missing);
  expect(sent.map(({ seen }) => seen.sharp)).toEqual([0]);
});

it('an edit overtakes a shelf read before it can ask for air under the edited revision', async () => {
  let release!: () => void;
  const shelf = new Promise<undefined>(resolve => { release = () => resolve(undefined); });
  const { skies, woken, airAsks, sent } = opened(({ seen }) => succeeded(seen), true,
    (_, __, request) => (request as SkyRequest).revision === 0 ? shelf : Promise.resolve(undefined));
  const here = { up, ahead: up, set: 0 };
  skies.need(address, moment, here, 100, near);
  await woken();
  skies.need(address, moment, here, 100, near);
  skies.moved([address]);
  release();
  await shelf;
  const next = woken();
  skies.need(address, moment, here, 100, near);
  await next;
  expect(airAsks.filter(({ revision }) => revision === 1)).toHaveLength(AIR_STRIPS);
  expect(sent.map(({ revision }) => revision)).toEqual([0, 1]);
});

it('names a kept sky and its strips by the edits of their world, so that a later visit to an edited one finds no sky from before', async () => {
  const names = async (edits: string) => {
    const asked: string[] = [];
    const { skies, woken, sent, airAsks } = opened(({ seen }) => succeeded(seen), true, async (plan, job, data) => { asked.push(jobKey(plan, job, data)); return undefined; }, edits), here = { up, ahead: up, set: 0 };
    skies.need(address, moment, here, 100, near);
    await woken();
    const next = woken();
    skies.need(address, moment, here, 100, near);
    await next;
    expect([...sent, ...airAsks].every(({ changes, revision }) => changes === edits && revision === 0)).toBe(true);
    return asked;
  };
  const made = await names('as made'), edited = await names('1/2');
  expect(made.length).toBeGreaterThan(0);
  expect(edited).toHaveLength(made.length);
  expect(edited.filter(name => made.includes(name))).toEqual([]);
});

it('counts an edit for its own world alone, also while no sky of it is held', async () => {
  const { sent, skies, woken } = opened(({ seen }) => succeeded(seen)), here = { up, ahead: up, set: 0 }, other = 'a>b>d', third = 'a>b>e';
  void woken();
  for (const world of [address, other]) skies.need(world, moment, here, 100, near);
  expect(skies.moved([third])).toBe(false);
  expect(skies.moved([other])).toBe(true);
  for (const world of [address, other, third]) skies.need(world, moment, here, 100, near);
  await new Promise(done => { setTimeout(done); });
  const last = new Map(sent.map(({ address: world, revision }) => [world, revision]));
  expect([address, other, third].map(world => last.get(world))).toEqual([0, 1, 1]);
});

it('shares rain for the same climate and stops strips only once their dated sky loses its reader', async () => {
  const air: AbortSignal[] = [], rain: string[] = [];
  const request: Jobs['request'] = (plan, job, data, _, signal) => {
    if (job === 'rain') rain.push(jobKey(plan, job, data));
    if (job === 'sky-air' && signal) air.push(signal);
    return new Promise(() => {});
  };
  const skies = skiesAhead({ seed: 1, how: NONE }, { request, hands: 1, kept: async () => undefined }, () => {}, async () => succeeded('as made'));
  const here = { up, ahead: up, set: 0 };
  const ask = (at = moment, seen = here) => skies.need(address, at, seen, 100, near);
  ask();
  await Promise.resolve();
  const old = air.slice();
  expect(old).toHaveLength(AIR_STRIPS);
  ask(moment, { ...here, up: east });
  await Promise.resolve();
  expect(air).toEqual(old);
  expect(old.some(signal => signal.aborted)).toBe(false);
  ask(steps(43800));
  await Promise.resolve();
  expect(rain).toEqual([rain[0], rain[0]]);
  expect(old.every(signal => signal.aborted)).toBe(true);
  const later = air.slice(old.length);
  expect(later).toHaveLength(AIR_STRIPS);
  expect(later.some(signal => signal.aborted)).toBe(false);
  skies.begin([], 0);
  skies.begin([], 1);
  expect(later.some(signal => signal.aborted)).toBe(false);
  skies.begin([], 4);
  expect(later.every(signal => signal.aborted)).toBe(true);
  ask(1001n * YEAR_STEPS);
  await Promise.resolve();
  expect(rain[2]).not.toEqual(rain[1]);
});

it('lets a first sky stand without any air replies while the next sky waits for them', async () => {
  const sent: SkyRequest[] = [], jobsInOrder: string[] = [];
  const firstForms: (boolean | undefined)[] = [];
  let wake!: () => void;
  const woken = new Promise<void>(resolve => { wake = resolve; });
  const run: Crew['run'] = async (...call) => {
    const [, job, data] = call;
    jobsInOrder.push(job);
    if (job === 'sky-air') return new Promise(() => {});
    if (job === 'sky') {
      const sky = data as SkyRequest;
      firstForms.push(call[13]);
      sent.push(sky);
      return { result: succeeded(sky.seen) };
    }
    return succeeded(undefined);
  };
  const jobs = new Jobs({ size: AIR_STRIPS + 2, run, stop() {} });
  const skies = skiesAhead({ seed: 1, how: NONE }, jobs, wake, async () => succeeded('as made'));
  const here = { up, ahead: up, set: 3 }, ask = () => skies.need(address, moment, here, 500, { radiusKm: 6371, pixelKm: 8 });
  try {
    ask();
    await woken;
    expect(jobsInOrder[0]).toBe('sky');
    expect(firstForms).toEqual([true]);
    expect(sent[0]?.air).toBeUndefined();
    expect(ask()).toMatchObject({ value: { sharp: 0 } });
    await Promise.resolve();
    expect(jobsInOrder.filter(job => job === 'sky-air')).toHaveLength(AIR_STRIPS);
    expect(sent.map(({ seen }) => seen.sharp)).toEqual([0]);
  } finally { jobs.stop(); }
});

it('lays a far sky no finer than its pixels, goes finer on the way in and lets a fine one go on the way out', async () => {
  const { sent, skies, woken } = opened(({ seen }) => succeeded(seen)), here = { up, ahead: up, set: 3 };
  const rests = async (pixelKm: number) => {
    const from = sent.length;
    for (let turn = 0; turn < 9; turn++) { const next = woken(); skies.need(address, moment, here, 100, { radiusKm: 6371, pixelKm }); if (!skies.late.length) break; await next; }
    return [...new Set(sent.slice(from).map(({ seen }) => seen.texelKm))];
  };
  expect(await rests(1000)).toEqual([512]);
  expect(sent.length).toBeLessThan(SHARPNESS.length);
  expect(await rests(600)).toEqual([]);
  expect(await rests(1900)).toEqual([]);
  expect(await rests(100)).toEqual([64]);
  expect(await rests(1000)).toEqual([512]);
  expect(skies.need(address, moment, here, 100, { radiusKm: 6371, pixelKm: 1000 })).toMatchObject({ value: { texelKm: 512 } });
});

it('sharpens a large disc through a quarter and half the side, skips them for a small disc and keeps the pixel scale for the billows', async () => {
  for (const pixelKm of [3, 240]) {
    const { sent, skies, woken } = opened(({ seen }) => succeeded(seen));
    const here = { up, ahead: up, set: 3, roomy: true };
    const ask = () => skies.need(address, moment, here, 500, { radiusKm: 6371, pixelKm });
    const large = pixelKm === 3;
    for (let step = 0; step < (large ? 4 : 2); step++) {
      const next = woken();
      ask();
      await next;
    }
    ask();
    expect(skies.late).toEqual([]);
    expect(sent.filter(r => !r.share).map(({ seen }) => seen.sharp)).toEqual([0, large ? 3 : 2]);
    expect(sent.map(r => r.assembly?.pages[0]!.size)).toEqual(large ? [undefined, 472, 944, 1888] : [undefined, undefined]);
    expect(sent.every(({ seen }) => seen.texelKm! >= 2)).toBe(true);
  }
});

it('lays the two pages over a low orbit by many hands, and after a move begins at half their cells beside the sky that stands', async () => {
  const { sent, skies, woken } = opened(({ seen }) => succeeded(seen)), here = { up, ahead: east, set: 2 }, wide = { radiusKm: 6371, pixelKm: 0.5 };
  const rest = async (at: typeof here) => { for (let turn = 0; turn < 9; turn++) { const next = woken(); skies.need(address, moment, at, 100, wide); if (!skies.late.length) return; await next; } };
  await rest(here);
  const first = sent.length, [sketch, ...laid] = sent.map(({ assembly }) => assembly?.pages.map(({ size }) => size) ?? []);
  expect(sketch).toEqual([]);
  expect(laid).toHaveLength(3);
  for (let i = 1; i < laid.length; i++) laid[i]!.forEach((size, n) => { expect(size / laid[i - 1]![n]!).toBeCloseTo(2, 1); });
  await rest({ ...here, up: east, ahead: up });
  expect(sent.slice(first).map(({ assembly }) => assembly!.pages[0]!.size)).toEqual(laid.slice(1).map(([size]) => size));
});

it('asks for the whole coarse disc first on a new date even with an older fine disc standing', async () => {
  const { sent, skies, woken } = opened(({ seen }) => succeeded(seen));
  const ask = (at: bigint) => skies.need(address, at, { up, ahead: up, set: 3 }, 500, { radiusKm: 6371, pixelKm: 8 });
  ask(moment);
  await woken();
  ask(moment);
  await woken();
  const old = ask(moment);
  expect(ask(steps(43800))).toBe(old);
  await woken();
  expect(sent.map(request => request.seen.sharp)).toEqual([0, 3, 0]);
});
