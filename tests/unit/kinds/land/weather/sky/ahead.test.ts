import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../../src/core/result';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import { Jobs, type Crew } from '../../../../../../src/engine/run/jobs/queue';
import { skiesAhead } from '../../../../../../src/kinds/land/weather/sky/ahead';
import type { AirRequest, SkyRequest } from '../../../../../../src/kinds/land/weather/sky/jobs';
import { AIR_STRIPS } from '../../../../../../src/kinds/land/weather/sky/globe';
import { SHARPNESS } from '../../../../../../src/kinds/land/weather/sky/plan';
import { NONE } from '../../../../../../src/universe/common';
import { steps } from '../../../../../../src/universe/time/clock';

const up: Vector3 = [0, 0, 1], east: Vector3 = [1, 0, 0], address = 'a>b>c', moment = steps(43200);

const missing = failed({ kind: 'part-not-in-yet' as const, what: 'waters' });
function opened(answer: (request: SkyRequest) => object, answers = true) {
  const sent: SkyRequest[] = [];
  let read = 0;
  const run: Crew['run'] = async (_, job, data) => {
    if (job === 'sky-air') { read++; return { result: answers ? succeeded({ row: (data as AirRequest).strip }) : missing }; }
    if (job === 'sky-ready') return { isReady: true };
    sent.push(data as SkyRequest);
    return { result: answer(data as SkyRequest) };
  };
  let wake!: () => void;
  const woken = () => new Promise<void>(resolve => { wake = resolve; });
  const skies = skiesAhead({ seed: 1, how: NONE }, new Jobs({ run, size: 1, stop() {} }), () => wake());
  return { sent, skies, woken, read: () => read };
}

it('sharpens one sky step by step and leaves the last standing while the next is laid', async () => {
  const { sent, skies, woken, read } = opened(({ seen }) => succeeded(seen)), here = { up, ahead: up, set: 0 };
  expect(skies.need(address, moment, here, 100)).toBeUndefined();
  for (let sharp = 0; sharp < SHARPNESS.length; sharp++) {
    expect(skies.late).toHaveLength(1);
    await woken();
    expect(skies.need(address, moment, here, 100)).toEqual(succeeded({ ...here, sharp }));
  }
  expect(skies.late).toEqual([]);
  const beside = { up: east, ahead: east, set: 0 };
  expect(skies.need(address, moment, beside, 100)).toEqual(succeeded({ ...here, sharp: SHARPNESS.length - 1 }));
  await woken();
  expect(skies.need(address, moment, beside, 100)).toEqual(succeeded({ ...beside, sharp: 2 }));
  await woken();
  expect(sent.map(({ seen }) => seen.sharp)).toEqual([0, 1, 2, 3, 2, 3]);
  expect(read()).toBe(AIR_STRIPS);
  expect(sent.map(({ air }) => air?.length)).toEqual(sent.map(() => AIR_STRIPS));
});

it('keeps a refusal and does not ask again until something has moved', async () => {
  const { sent, skies, woken } = opened(() => missing), here = { up, ahead: up, set: 0 };
  skies.need(address, moment, here, 100);
  await woken();
  expect(skies.need(address, moment, here, 100)).toEqual(missing);
  expect(skies.late).toEqual([]);
  expect(sent).toHaveLength(1);
  skies.moved();
  expect(skies.need(address, moment, here, 100)).toBeUndefined();
});

it('keeps a sky while the eye is turned from it, when its world moves and when its successor is lost', async () => {
  let lost = false;
  const { skies, woken } = opened(({ seen }) => lost ? failed({ kind: 'not-loaded', face: 'clouds', why: 'lost hand' }) : succeeded(seen)), here = { up, ahead: up, set: 0 };
  skies.need(address, moment, here, 100);
  await woken();
  for (let frame = 0; frame < 2; frame++) skies.begin();
  expect(skies.need(address, moment, here, 100)).toEqual(succeeded({ ...here, sharp: 0 }));
  lost = true;
  skies.moved();
  const next = woken();
  expect(skies.need(address, moment, here, 100)?.ok).toBe(true);
  await next;
  expect(skies.need(address, moment, here, 100)?.ok).toBe(true);
});

it('lays no sky over a world whose weather is refused, and says why', async () => {
  const { sent, skies, woken } = opened(({ seen }) => succeeded(seen), false), here = { up, ahead: up, set: 0 };
  skies.need(address, moment, here, 100);
  await woken();
  expect(skies.need(address, moment, here, 100)).toEqual(missing);
  expect(sent).toHaveLength(0);
});
