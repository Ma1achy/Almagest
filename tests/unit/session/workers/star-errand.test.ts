import { expect, it } from 'vitest';
import type { Jobs } from '../../../../src/engine/run/jobs/queue';
import { sendDraw } from '../../../../src/session/galaxy/draw';
import { crewStar, rootAhead } from '../../../../src/session/workers/stars';
import { WORLDS } from '../../../../src/makers/land/planet-sites/living/record';
import { NONE } from '../../../../src/universe/common';
import { TODAY } from '../../../../src/universe/time/now';

it.each([['a faint star', '12/-4/-6/-1/16384', ['record', 'region-share', 'made', 'stellarRoot', 'star']], ['a member of a cluster', '1/9/0/0/2147483650', ['record', 'star']]])('names %s in all work that is asked for its sake', async (_, star, all) => {
  const question = { seed: 1, how: NONE, address: '10/35/-9/-16/0>' + star, moment: 0n }, asked = new Map<string, unknown>();
  const answers: Record<string, object> = {
    record: { ok: true, value: { record: { address: { level: 10, cell: [35, -9, -16], path: [0] }, eta: 1 }, params: {} } }, 'region-share': { result: { ok: true, value: [null] } },
    made: { data: {}, bright: new Float32Array() }, stellarRoot: { ok: true, value: {} }, star: { ok: true, value: { star: {}, unitPc: 1 } },
  };
  const jobs = { kept: async () => undefined, know() {}, request: async (_source: object, job: string, data: { question?: { address: string } }, errand: string | { of: string }) => {
    asked.set(job, typeof errand === 'string' ? data.question?.address : errand.of);
    return answers[job];
  } };
  expect(await crewStar(jobs as unknown as Jobs, question)).toMatchObject({ ok: true });
  expect([...asked.keys()].sort()).toEqual([...all].sort());
  expect(new Set(asked.values())).toEqual(new Set([question.address]));
});

it('asks for nothing but the record of the galaxy and the star where the root is kept', async () => {
  const question = { seed: 1, how: NONE, address: '10/35/-9/-16/0>12/-4/-6/-1/16384', moment: 0n }, asked: [string, object][] = [];
  const root = { rest: {} }, record = { address: {}, eta: 1 };
  const jobs = { kept: async (_: object, job: string) => job === 'stellarRoot' ? { ok: true, value: root } : undefined, know() {}, request: async (_: object, job: string, data: object) => {
    asked.push([job, data]);
    return job === 'record' ? { ok: true, value: { record, params: {} } } : { ok: true, value: { star: {}, unitPc: 1 } };
  } };
  expect(await crewStar(jobs as unknown as Jobs, question)).toMatchObject({ ok: true });
  expect(asked.map(([job]) => job)).toEqual(['record', 'star']);
  expect(asked[1]![1]).toEqual({ question, record, root });
});

it('makes the root of a galaxy ahead behind all else, once, and for no galaxy of a design', async () => {
  const asked: [string, unknown][] = [], keys: unknown[] = [];
  let kept: object | undefined;
  const answers: Record<string, object> = {
    record: { ok: true, value: { record: { address: { level: 10, cell: [35, -9, -16], path: [0] }, eta: 1 }, params: {} } }, 'region-share': { result: { ok: true, value: [null] } },
    made: { data: {}, bright: new Float32Array() }, stellarRoot: { ok: true, value: {} },
  };
  const jobs = { kept: async (_: object, job: string, data: { question: object }) => { keys.push([job, data.question]); return kept; }, know() {}, request: async (_: object, job: string, _data: object, reason: unknown) => { asked.push([job, reason]); return answers[job]; } } as unknown as Jobs;
  const ahead = (address: string, eta = TODAY.eta) => rootAhead(jobs, { seed: 1, how: NONE, address }, eta);
  expect(await ahead('10/35/-9/-16/0')).toMatchObject({ ok: true });
  expect(new Set(asked.map(([job]) => job))).toEqual(new Set(['record', 'region-share', 'made', 'stellarRoot']));
  expect(new Set(asked.map(([, reason]) => reason))).toEqual(new Set(['search']));
  expect(keys).toEqual([['stellarRoot', { seed: 1, how: NONE, address: '10/35/-9/-16/0', moment: 0n }]]);
  const before = asked.length;
  kept = { ok: true, value: {} };
  for (const address of ['10/35/-9/-16/0', 'a design']) expect(await ahead(address)).toMatchObject({ ok: true });
  expect(await ahead('10/35/-9/-16/0', 1)).toMatchObject({ ok: true });
  expect(asked).toHaveLength(before);
});

it.each(['charter', 'crust', 'globe'] as const)('asks the frame worker for the %s of a world in the name of that world', async part => {
  const reasons: unknown[] = [], replies: unknown[] = [], of = '10/35/-9/-16/0>9/0/1/1/69>A1';
  const jobs = { peek: () => undefined, know() {}, request: async (_: object, _job: string, _data: object, reason: unknown) => { reasons.push(reason); return { air: {}, globe: {}, weather: {} }; } } as unknown as Jobs;
  const port = { postMessage(reply: unknown) { replies.push(reply); }, close() {} } as unknown as MessagePort;
  const world = { part, planet: WORLDS.wet, radiusM: 6e6 };
  await sendDraw({ seed: 1 }, jobs, { draw: { world: { ...world, of } }, port });
  expect(reasons.length).toBeGreaterThan(0);
  for (const reason of reasons) expect(reason).toEqual({ reason: 'screen', of });
  reasons.length = 0;
  await sendDraw({ seed: 1 }, jobs, { draw: { world }, port });
  for (const reason of reasons) expect(reason).toBe('screen');
  expect(replies).toMatchObject([{ ok: true }, { ok: true }]);
});
