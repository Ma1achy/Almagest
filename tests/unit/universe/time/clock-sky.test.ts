import { valueOf } from '../../names/value';
import { expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { makeDefaultObs, ensureParamDefaults } from '../../../../src/engine/render/camera/defaults';
import { HOME, Universe, type Host } from '../../../../src/session/universe';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/galaxies';
import type { ProceduralGalaxyParams } from '../../../../src/makers/cosmos/galaxy/types';
import { commonIn, NONE } from '../../../../src/universe/common';
import { drawnSeed, galaxySeed } from '../../../../src/universe/address/index';
import { UniverseClock, steps, YEAR_S } from '../../../../src/universe/time/clock';
import { nowIn, TODAY } from '../../../../src/universe/time/now';
import { keyOf } from '../../../../src/universe/sky/index';
import type { Call } from '../../../../src/universe/web/pool';
import type { Cone, FarEntries } from '../../../../src/universe/interface';
import { entries, fake, KEPT } from '../fake';
import { openCatalogue, addressRow, pickRows } from '../../../../src/universe/catalogue/index';
import { placeEntry } from '../../../../src/universe/time/light';
import { join } from '../../../../src/universe/web/pool';

const past = steps(-1e9 * YEAR_S);
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const setup = (delay = false) => {
  const clock = new UniverseClock(), calls: Call[] = [], queue: (() => void)[] = [];
  const h: Host = {
    clock, camera: defaultCamera(640, 400), obs: { ...makeDefaultObs(), universeAt: keyOf(HOME) },
    params: ensureParamDefaults(structuredClone(PRESETS.spiral) as ProceduralGalaxyParams),
    qualityTier: 'desktop_96k', markDirty() {}, markModelDirty() {}, setCameraMode() {},
    renderer: { universe: null, canPrepare: false, sceneState: () => 'shown' },
  };
  const u = new Universe(h, () => {
    const w = fake(calls), send = w.postMessage.bind(w);
    w.postMessage = (message: unknown) => {
      const m = message as Call;
      if (m.method !== 'look' && m.method !== 'stream') return send(m);
      calls.push(m);
      const answer = () => {
        const cone = m.args[0] as Cone, e = entries();
        e.eta.fill(cone.etaNow);
        e.eta[1] = cone.etaNow - 17;
        const rows = cone.axis[0]! > 0 ? [0, 1] : [0, 1, 2];
        const more = m.method === 'stream';
        w.onmessage?.({ data: { id: m.id, value: pickRows(e, rows), more } });
        if (more) w.onmessage?.({ data: { id: m.id } });
      };
      if (delay) queue.push(answer); else queueMicrotask(answer);
    };
    return w;
  }, 1);
  return { u, h, clock, calls, queue, settle: async () => {
    for (let i = 0; i < 35; i++) { u.tick(0); queue.shift()?.(); await flush(); }
    return u.targets(10);
  } };
};

it('discards old replies and requests the same settled cone after a seek, a turn and a long wait', async () => {
  const slow = setup(true), fresh = setup();
  const timer = vi.spyOn(performance, 'now'); let ms = 0;
  timer.mockImplementation(() => (ms += 61000));
  try {
    for (const x of [slow, fresh]) await x.u.open(keyOf(HOME));
    slow.u.tick(0);
    for (const x of [slow, fresh]) { x.clock.now = past; x.h.camera.azDeg = 100; }
    await fresh.settle();
    expect(await slow.settle()).toEqual(fresh.u.targets(10));
    const eta = nowIn(NONE, past).eta;
    expect(slow.u.now.eta).toBe(eta);
    expect(slow.u.last.magnitude).toBe(32);
    expect(slow.u.last.magnitude).toBe(fresh.u.last.magnitude);
    expect((slow.calls.filter(c => c.method === 'stream').at(-1)!.args[0] as Cone).etaNow).toBe(eta);
    expect((slow.calls.filter(c => c.method === 'look').at(-1)!.args[0] as Cone).etaNow).toBe(eta);
    expect(slow.calls.some(c => c.method === 'record' && c.args[1] === eta)).toBe(true);
    slow.clock.now = 0n; await slow.settle();
    expect(slow.u.now).toBe(TODAY);
    expect(slow.u.last.magnitude).toBe(32);
    expect(slow.u.last.magnitude).toBe(fresh.u.last.magnitude);
  } finally { timer.mockRestore(); slow.u.close(); fresh.u.close(); }
});

it('opens a row at the epoch its light left, even inside the former near cut', async () => {
  const x = setup(); x.h.camera.inclDeg = 90; x.h.camera.azDeg = -90;
  await x.u.open(keyOf(HOME)); await x.settle();
  await x.u.record({ galaxy: KEPT[1]!.at });
  expect(x.calls.at(-1)!.args[1]).toBe(TODAY.eta - 17);
  x.u.close();
});

it('refuses wraps before host generation and packing and uses the same seed rule for named addresses', () => {
  const sky = openCatalogue();
  for (const x of [2 ** 31, -(2 ** 31) - 1]) {
    expect(sky.recordNow({ level: 12, cell: [x, 0, 0], path: [0] }, TODAY.eta)).toMatchObject({ ok: false, error: { kind: 'cell', message: expect.stringMatching(/outside/i) } });
    expect(sky.hosts(12, [0, Math.floor(x / 64), 0])).toMatchObject({ ok: false, error: { kind: 'cell', message: expect.stringMatching(/outside/i) } });
    expect(placeEntry(new DataView(new ArrayBuffer(64)), 0, [0, 0, x], [0, 0, 0], 0, 1)).toMatchObject({ ok: false, error: { kind: 'cell', message: expect.stringMatching(/outside/i) } });
  }
  expect(drawnSeed(1, HOME) % 2 ** 32).toBe(galaxySeed(1, HOME));
});

it('breaks equal light and name ties by full address across worker order', () => {
  const e = entries(); e.name.fill(1);
  const keys = (a: FarEntries) => Array.from({ length: a.count }, (_, i) => keyOf(addressRow(a, i)));
  const a = pickRows(e, [0]), b = pickRows(e, [1]);
  expect(keys(join([a, b], true))).toEqual(keys(join([b, a], true)));
});

it('rebuilds real galaxy records by age and returns to the same bits', () => {
  const sky = openCatalogue(), at = (t: bigint) => valueOf(sky.recordNow(HOME, nowIn(commonIn({}), t).eta));
  const present = at(0n), then = at(past);
  expect(then.galaxy.stars).not.toBe(present.galaxy.stars);
  expect(at(0n)).toEqual(present);
});

it('keeps the original slot at emission and resolves its surviving host after a merger', () => {
  const sky = openCatalogue(), eta = nowIn(NONE, past * 8n).eta;
  const origin = valueOf(sky.recordNow(HOME, eta)).place;
  const rows = sky.around(origin, 2, { etaNow: eta, s: 0, origin }, 1e10);
  for (let i = 0; i < rows.count; i++) {
    const a = addressRow(rows, i);
    if (a.path.length < 2) continue;
    const after = valueOf(sky.recordNow(a, TODAY.eta, true));
    if (after.address.path.length === a.path.length) continue;
    expect(valueOf(sky.recordNow(a, eta)).address).toEqual(a);
    expect(sky.recordNow(a, TODAY.eta)).toMatchObject({ ok: false, error: { kind: 'merged', address: a } });
    expect(after.address).toEqual({ ...a, path: a.path.slice(0, after.address.path.length) });
    expect(after).toEqual(valueOf(sky.recordNow(after.address, TODAY.eta)));
    return;
  }
  throw new Error('Expected at least one merger in the sample');
});

it('measures steady clock and settled sky CPU time without issuing another request', async () => {
  const x = setup();
  await x.u.open(keyOf(HOME)); x.clock.now = past; await x.settle();
  const frames = 10000, calls = x.calls.length;
  const startMs = performance.now();
  for (let i = 0; i < frames; i++) x.clock.pass(1 / 60, 1);
  const splitMs = performance.now();
  for (let i = 0; i < frames; i++) x.u.tick(1 / 60);
  const endMs = performance.now();
  expect(x.calls.length).toBe(calls);
  expect(x.clock.now).toBe(past + BigInt(Math.round(frames * 2 ** 32 / 60)));
  console.log('CPU ms per frame', { clock: (splitMs - startMs) / frames, settledSky: (endMs - splitMs) / frames });
  x.u.close();
});
