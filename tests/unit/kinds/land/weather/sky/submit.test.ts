import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../../src/core/result';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import { Jobs, type Crew } from '../../../../../../src/engine/run/jobs/queue';
import { skiesAhead } from '../../../../../../src/kinds/land/weather/sky/ahead';
import type { SkyChip } from '../../../../../../src/kinds/land/weather/sky/submit';
import { NONE } from '../../../../../../src/universe/common';
import { steps } from '../../../../../../src/universe/time/clock';
import { raw } from './raw';

function flight(enabled: number, failure?: 'first' | 'throw') {
  const laid: string[] = [], released: number[] = [];
  const run: Crew['run'] = async (_, job) => {
    if (job === 'rain') return succeeded(undefined);
    if (job === 'sky-air') return { result: succeeded({ radiusM: 6371000 }) };
    laid.push(job);
    return { result: succeeded(job === 'sky' ? raw(64).record : raw(64)) };
  };
  let wake!: () => void, started!: (signal: AbortSignal) => void, count = 0;
  const second = new Promise<AbortSignal>(resolve => { started = resolve; });
  const chip: SkyChip = {
    async laySky(ask, move, signal) {
      const id = ++count;
      if (failure === 'throw') throw Error('opening failed');
      structuredClone(ask, { transfer: move });
      if (id === 2) {
        started(signal);
        await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }));
      }
      return { id, result: failure === 'first' || id === 3 ? failed({ kind: 'chip', why: 'Page 2 spread' }) : succeeded(undefined) };
    },
    releaseSky(id) { released.push(id); },
  };
  const jobs = new Jobs({ run, size: 1, stop() {} });
  const skies = skiesAhead({ seed: 1, how: { ...NONE, systems: { 'cloud-volumes.chipColumns': enabled } } },
    jobs, () => wake(), async () => succeeded('as made'), () => chip);
  const up: Vector3 = [1, 0, 0], view = { eyeKm: up, ahead: up, halfAngleCos: 1 };
  const ask = (seconds: number) => skies.need('a>b>c', steps(seconds), { up, ahead: up, set: 2 }, 100, { radiusKm: 6371, pixelKm: 0.01, view });
  return { ask, skies, laid, released, second, woken: () => new Promise<void>(resolve => { wake = resolve; }) };
}

it('withdraws the previous date, ignores a late success and keeps the last sky through a refused sheet', async () => {
  const { ask, skies, second, woken, released, laid } = flight(1);
  expect(ask(0)).toBeUndefined();
  await woken();
  const first = ask(0);
  expect(first?.ok && first.value?.resident?.[0]?.id).toBe(1);
  const signal = await second;
  expect(ask(600)).toBe(first);
  expect(signal.aborted).toBe(true);
  await woken();
  expect(ask(600)).toBe(first);
  expect(skies.fault('a>b>c')).toEqual({ kind: 'not-loaded', face: 'clouds', why: 'Page 2 spread' });
  expect(skies.fault('a>b>c')).toBeUndefined();
  expect(skies.late).toEqual(['a>b>c sky']);
  skies.begin();
  expect(released).toEqual([2, 3]);
  await woken();
  expect(laid).toEqual(['sky-inputs', 'sky-inputs', 'sky-inputs', 'sky']);
  const hand = skies.held.get('a>b>c')!.stands;
  expect(hand?.ok && hand.value?.resident === undefined).toBe(true);
  skies.begin();
  expect(released).toEqual([2, 3, 1]);
});

it('asks the hand for the page when chip columns are off', async () => {
  const { ask, woken, laid } = flight(0);
  ask(0);
  await woken();
  expect(laid).toEqual(['sky']);
});

it('passes along a refusal to open the light for a sky', async () => {
  const { openSkyJobs } = await import('../../../../../../src/kinds/land/weather/sky/jobs');
  const fault = failed({ kind: 'part-not-in-yet', what: 'sunlight' });
  const jobs = openSkyJobs(async () => succeeded({ *skyReady() { return fault; } } as unknown as import('../../../../../../src/engine/render/volume/clouds/gives').Clouds));
  expect(await jobs['sky-ready'].run({ seed: 1, how: NONE, ticks: '0', revision: 0, address: 'a>b>c' })).toEqual(fault);
});

it('names a chip failure once and gets the same first sketch from the hand even if opening throws', async () => {
  for (const failure of ['first', 'throw'] as const) {
    const { ask, skies, laid, woken } = flight(1, failure);
    ask(0);
    await woken();
    expect(skies.fault('a>b>c')).toEqual({ kind: 'not-loaded', face: 'clouds',
      why: failure === 'throw' ? 'Error: opening failed' : 'Page 2 spread' });
    expect(skies.fault('a>b>c')).toBeUndefined();
    expect(ask(0)).toBeUndefined();
    await woken();
    expect(skies.held.get('a>b>c')?.sharp).toBe(0);
    expect(laid).toEqual(['sky-inputs', 'sky']);
  }
});

it('keeps both routes through a missing picture and a changed bearing until three seconds away', async () => {
  for (const lever of [0, 1]) {
    const { ask, skies } = flight(lever);
    ask(0);
    const signal = skies.held.get('a>b>c')!.asked!.stop.signal;
    skies.begin([], 0);
    skies.begin([], 1);
    expect(signal.aborted).toBe(false);
    skies.need('a>b>c', steps(0), { up: [0, 0, 1], ahead: [0, 1, 0], set: 2 }, 100, { radiusKm: 6371, pixelKm: 0.01 });
    expect(signal.aborted).toBe(false);
    skies.begin([], 3);
    skies.begin([], 4);
    skies.begin([], 6);
    expect(signal.aborted).toBe(false);
    skies.begin([], 7);
    expect(signal.aborted).toBe(true);
  }
});
