import { expect, it, vi } from 'vitest';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../src/core/result';
import { galaxyJobs } from '../../../../src/engine/render/web/galaxy-work';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { keepWork } from '../../../../src/engine/run/memory/shelf';
import { readStar } from '../../../../src/search/distance/service';
import { shareDraws, visitFor } from '../../../../src/search/distance/galaxy';
import type { DrawMessage } from '../../../../src/session/galaxy/draw';
import { galaxyIn } from '../../../../src/session/galaxy/frame';
import { OpenGalaxies } from '../../../../src/session/galaxy/galaxies';
import { startOf } from '../../../../src/session/galaxy/start';
import { BareSession } from '../../../../src/session/index';
import { HOME } from '../../../../src/universe/address/home';
import { openCatalogue } from '../../../../src/universe/catalogue/index';
import { NONE } from '../../../../src/universe/common';
import { valueOf } from '../../names/value';

it('sends a shared draw once and keeps the stellar budget under the exact date and galaxy', async () => {
  const seed = 1, galaxy = '10/35/-9/-16/0';
  const stored = new Map<string, object>();
  keepWork({ through: vi.fn(), share: vi.fn(), take: async name => stored.get(name),
    give: (name, data) => { stored.set(name, structuredClone(data)); } });
  const draw = { bright: new Float32Array([1]) };
  const supply = vi.fn(({ port }: DrawMessage) => {
    port.postMessage(succeeded(draw));
    port.close();
  });
  const close = shareDraws({ postMessage: supply } as unknown as Worker, seed, NONE);
  const sent: { id: number; prior?: number; draw?: unknown; root?: unknown }[] = [];
  const root = { positions: { atPc: new Float64Array(), extentPc: 0 }, rest: { count: 1, massSun: 1, lightLsunR: 1 } };
  const transfers: number[] = [];
  class Reader {
    onmessage!: (event: { data: unknown }) => void;
    postMessage(data: typeof sent[number] & { address: string; saveRoot: boolean }, transfer: ArrayBuffer[] = []) {
      transfers.push(transfer.length);
      sent.push(structuredClone(data, { transfer }));
      const answer = failed({ kind: 'nothing-there', address: data.address, what: 'star' });
      this.onmessage({ data: { id: data.id, answer, root: data.saveRoot ? root : undefined } });
    }
  }
  vi.stubGlobal('Worker', Reader);
  try {
    for (const moment of [0n, 0n, 1n]) {
      const reply = await readStar({ seed, how: NONE, address: galaxy + '>9/0/1/1/69', moment });
      expect(reply).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
    }
    expect(supply).toHaveBeenCalledTimes(1);
    expect(transfers).toEqual([1, 0, 0]);
    expect(sent[0]!.draw).toStrictEqual(draw);
    expect(sent[1]!.draw).toBeUndefined();
    expect(sent[1]!.prior).toEqual(sent[0]!.id);
    expect(sent[1]!.root).toStrictEqual(root);
    expect(sent[2]!.root).toBeUndefined();
    expect(stored.size).toBe(2);
  } finally { close(); keepWork(undefined); vi.unstubAllGlobals(); }
});

it('returns a named failure for outstanding requests when a visit closes', async () => {
  const close = shareDraws({ postMessage: vi.fn() } as unknown as Worker, 7, NONE);
  const pending = visitFor(7, NONE)!.hosts();
  close();
  expect(await pending).toMatchObject({ ok: false, error: { kind: 'not-loaded' } });
  expect(visitFor(7, NONE)).toBeUndefined();
});

it('shares a pending galaxy lookup and delivers the record failure once it answers', async () => {
  let found!: () => void;
  const pending = new Promise<void>(done => { found = done; });
  const seek = vi.fn(async () => { await pending; return succeeded(HOME); });
  const fault = failed({ kind: 'record' as const, address: HOME, why: 'refused', message: 'Could not read the record.' });
  const read = vi.fn(async () => fault);
  const galaxies = new OpenGalaxies({ key: 'test', read, seek }, universeFrame());
  const wish = { start: startOf('spiral'), fromMpc: [0, 0, 0] as [number, number, number] };
  const first = galaxies.nearest(wish), second = galaxies.nearest(wish);
  expect(galaxies.sought).toHaveLength(1);
  expect(read).not.toHaveBeenCalled();
  found();
  expect(await Promise.all([first, second])).toEqual([fault, fault]);
  expect(galaxies.sought).toEqual([]);
  expect(seek).toHaveBeenCalledOnce();
  expect(read).toHaveBeenCalledOnce();
});

it('discards an addressed galaxy reply when the visit has left before it arrived', async () => {
  const failure = failed({ kind: 'record', message: 'Could not read the record.' });
  const inquire = vi.fn(async () => succeeded(failure));
  const session = { flat: { inquire } } as unknown as BareSession;
  const wish = { start: startOf('spiral'), fromMpc: [0, 0, 0] as [number, number, number] };
  let wanted = true;
  const answer = BareSession.prototype.axesNear.call(session, wish, () => wanted);
  wanted = false;
  expect(await answer).toBeUndefined();
  expect(inquire).toHaveBeenCalledOnce();
});

it('asks for the resident galaxy on screen with non-zero error before it has a standing epoch', () => {
  const root = universeFrame(), { frame, params, record } = valueOf(galaxyIn(openCatalogue({ seed: 1 }), root, HOME));
  const jobs = new Jobs({ size: 1, run: () => new Promise(() => {}), stop() {} });
  const galaxies = new OpenGalaxies({ key: 'test', read: vi.fn(), seek: vi.fn() }, root, jobs);
  galaxies.begin(frame.id);
  galaxies.hold(frame, params, record.eta);
  galaxies.make(10);
  const asked = jobs.list().filter(j => j.source === 'galaxy');
  expect(asked).toHaveLength(2);
  for (const call of asked) {
    expect(call.why).toBe('screen');
    expect(call.errorPx).toBeGreaterThan(0);
  }
  expect(asked.some(call => call.state === 'running')).toBe(true);
});

it('keeps work when a galaxy leaves the picture briefly at any frame rate', () => {
  const root = universeFrame(), { frame, params } = valueOf(galaxyIn(openCatalogue({ seed: 1 }), root, HOME));
  const jobs = new Jobs({ size: 1, run: () => new Promise(() => {}), stop() {} });
  const requests = vi.spyOn(jobs, 'request');
  let nowMs = 0;
  const galaxies = new OpenGalaxies({ key: 'test', read: vi.fn(), seek: vi.fn() }, root, jobs, () => {}, () => nowMs);
  galaxies.begin(frame.id);
  galaxies.hold(frame, params);
  galaxies.make(10);
  expect(requests.mock.calls).toHaveLength(2);
  const signals = requests.mock.calls.map(call => call[4]);
  for (let picture = 1; picture <= 72; picture++) {
    nowMs = picture * 1000 / 144;
    galaxies.begin();
    galaxies.make(10);
  }
  expect(signals.map(signal => signal?.aborted)).toEqual([false, false]);
  nowMs = galaxyJobs.jobs.made.estimateMs + 1;
  galaxies.begin();
  galaxies.make(10);
  expect(signals.map(signal => signal?.aborted)).toEqual([true, true]);
});
