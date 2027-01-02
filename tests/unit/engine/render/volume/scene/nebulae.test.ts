import { afterEach, expect, it, vi } from 'vitest';
import { visibleBands } from '../../../../../../src/core/physics/matter/substances/paint';
import { succeeded } from '../../../../../../src/core/result';
import { channelsOf } from '../../../../../../src/engine/render/picture/bands';
import { GalaxyNebulae } from '../../../../../../src/engine/render/volume/scene/nebulae';
import { flightFrames } from '../../../../../../src/universe/time/scene-frames';
import { NONE } from '../../../../../../src/universe/common';
import { valueOf } from '../../../../names/value';
import { simulateDeadlines } from '../../../run/jobs/turn';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('asks for the nebulae of each galaxy once, however many are in view', async () => {
  const asked: string[] = [], frame = flightFrames(1).scene;
  const queue = { request: (_: unknown, job: string, wish: { address?: string }) => { asked.push(`${job}/${wish.address ?? ''}`); return Promise.resolve(job === 'stir' ? { words: new Uint32Array(4) } : { result: succeeded([]) }); } };
  const nebulae = new GalaxyNebulae({ seed: 1, how: NONE } as never, () => {}, queue as never), channels = valueOf(channelsOf(visibleBands));
  const eye = { at: { frame, cell: [0, 0, 0], offset: [0, 0, 0] }, time: 0n, focalPx: 600 };
  const homes = Array.from({ length: 26 }, (_, i) => ({ address: 'galaxy ' + i, galaxy: { frame }, radiusM: 1, distanceM: 1, camera: { width: 960, height: 600 } }));
  for (let turn = 0; turn < 4; turn++) {
    for (const home of homes) nebulae.of(home as never, eye as never, [], 0, channels, 'bands');
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  const whole = asked.filter(name => name.startsWith('nebulae/'));
  expect(whole).toHaveLength(homes.length);
  expect(new Set(whole).size).toBe(homes.length);
});

it('asks for the gas of a planetary nebula and the front of a region by what each is, before the census has come and after', async () => {
  const frames = flightFrames(1), frame = frames.scene, channels = valueOf(channelsOf(visibleBands)), eye = { at: { frame, cell: [0, 0, 0], offset: [0, 0, 0] }, time: 0n, focalPx: 600, frames };
  const near = { atPc: [0, -10, 0], radiusPc: 1, seed: 7, hAlphaErgPerS: 1e36 };
  const children = [{ ...near, address: 'ball', oIii5007ErgPerS: 1e36 }, { ...near, address: 'region', ionisingPhotonsPerS: 1e49 }];
  for (const census of [false, true]) {
    const asked: string[] = [];
    const queue = { request: (_: unknown, job: string, wish: { seed?: number; nebula?: { address: string } }) => {
      if (job === 'filled' || job === 'front') asked.push(`${job} ${wish.nebula?.address ?? 'ball'}`);
      return job === 'stir' ? Promise.resolve({ words: new Uint32Array(4) }) : job === 'nebulae' && census ? Promise.resolve({ result: succeeded(children) }) : new Promise(() => {});
    } };
    const nebulae = new GalaxyNebulae({ seed: 1, how: NONE } as never, () => {}, queue as never), camera = { width: 960, height: 600, inclDeg: 90, azimDeg: 0, mode: 'fly', flyPos: [0, 0, 0], lookDirection: [0, -1, 0], upDirection: [0, 0, 1] };
    for (let turn = 0; turn < 3; turn++) {
      nebulae.of({ address: 'galaxy', galaxy: { frame }, radiusM: 1, distanceM: 1, camera } as never, eye as never, children as never, 0, channels, 'bands', frame);
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    expect(asked.sort()).toEqual(['filled ball', 'front region']);
  }
});

it('asks again for the whole list and its light after a failure, and not before a pause', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  simulateDeadlines();
  const asked: string[] = [], failing = new Set(['nebulae', 'nebula-light']), frame = flightFrames(1).scene;
  let woken = 0;
  const queue = { request: (_: unknown, job: string) => {
    asked.push(job);
    if (failing.has(job)) return Promise.reject(Error('no memory'));
    return Promise.resolve(job === 'stir' ? { words: new Uint32Array(4) } : { result: succeeded(job === 'nebulae' ? [{ address: 'region', atPc: [0, -10, 0], radiusPc: 1, seed: 7, hAlphaErgPerS: 1e36 }] : new Float32Array(3)) });
  } };
  const nebulae = new GalaxyNebulae({ seed: 1, how: NONE } as never, () => { woken++; }, queue as never), channels = valueOf(channelsOf(visibleBands));
  const home = { address: 'galaxy', galaxy: { frame }, radiusM: 1, distanceM: 1, camera: { width: 960, height: 600 } }, eye = { at: { frame, cell: [0, 0, 0], offset: [0, 0, 0] }, time: 0n, focalPx: 600 };
  const count = async (job: string, ms: number) => {
    const before = asked.filter(name => name === job).length;
    for (let turn = 0; turn < 10; turn++) { nebulae.of(home as never, eye as never, [], 0, channels, 'bands'); await vi.advanceTimersByTimeAsync(ms / 10); }
    return asked.filter(name => name === job).length - before;
  };
  expect(await count('nebulae', 900)).toBe(1);
  const before = woken;
  await vi.advanceTimersByTimeAsync(200);
  expect(woken).toBeGreaterThan(before);
  failing.delete('nebulae');
  expect(await count('nebulae', 500)).toBe(1);
  expect(asked.filter(name => name === 'nebula-light')).toHaveLength(1);
  failing.clear();
  expect(await count('nebula-light', 1500)).toBe(1);
  expect(nebulae.all('galaxy')).toHaveLength(1);
});
