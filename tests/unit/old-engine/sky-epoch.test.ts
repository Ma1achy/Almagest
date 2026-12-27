import { expect, it } from 'vitest';
import { defaultCamera } from '../../../src/core/camera';
import { PRESETS } from '../../../src/makers/galaxy/galaxy-presets';
import type { ProceduralGalaxyParams } from '../../../src/makers/galaxy/types';
import { CatalogueView } from '../../../src/session/catalogue-view';
import { ensureParamDefaults, makeDefaultObs } from '../../../src/session/defaults';
import { HOME, moved, Universe, type Host } from '../../../src/session/universe';
import { pickRows } from '../../../src/universe/catalogue';
import { steps, UniverseClock, YEAR_S } from '../../../src/universe/clock';
import { NONE } from '../../../src/universe/common';
import type { Address, Cone } from '../../../src/universe/interface';
import { nowIn, TODAY } from '../../../src/universe/now';
import type { Call, Post } from '../../../src/universe/pool';
import { keyOf } from '../../../src/universe/sky';
import { entries, record } from '../universe-fake';

const past = steps(-1e9 * YEAR_S);
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
function session() {
  const clock = new UniverseClock(), calls: Call[] = [];
  const host: Host = {
    clock, camera: defaultCamera(640, 400), obs: { ...makeDefaultObs(), enableDeepField: true },
    params: ensureParamDefaults(structuredClone(PRESETS.spiral) as ProceduralGalaxyParams),
    qualityTier: 'desktop_96k', markDirty() {}, markModelDirty() {}, setCameraMode() {},
    renderer: { bare: false, universe: null, canPrepare: false, sceneState: () => 'shown' },
  };
  const worker: Post = { onmessage: null, postMessage(m) { calls.push(m as Call); } };
  const u = new Universe(host, () => worker, 1);
  const take = (method: string) => {
    const i = calls.findIndex(c => c.method === method);
    expect(i, method).toBeGreaterThanOrEqual(0);
    return calls.splice(i, 1)[0]!;
  };
  const reply = (call: Call, value?: unknown, more = false) => worker.onmessage!({ data: { id: call.id, value, more } });
  const stage = async (eta: number, shiftMpc = 0) => {
    const ask = take('record');
    expect(ask.args[1]).toBe(eta);
    const result = record(ask.args[0] as Address);
    reply(ask, { ...result, eta, place: moved(result.place, [shiftMpc, 0, 0]) });
    await flush();
  };
  const cone = (method: string, eta: number) => {
    const call = take(method);
    expect((call.args[0] as Cone).etaNow).toBe(eta);
    return call;
  };
  const rows = (eta: number, ...ids: number[]) => {
    const e = pickRows(entries(), ids);
    e.eta.fill(eta);
    return e;
  };
  return { u, clock, stage, cone, reply, rows };
}

it('clears a catalogue view with its old picture and asks the new survey for its own tiles', async () => {
  const { u, clock, stage, cone, reply, rows } = session();
  const opening = u.open(keyOf(HOME));
  await stage(TODAY.eta); await opening;
  const watch = u.watch = new CatalogueView(keyOf(HOME), 11);
  u.tick(0);
  const answer = async (eta: number) => {
    const query = cone('survey', eta);
    reply(query, { survey: { cells: [], field: new Float32Array(), faint: rows(eta, 2), ranks: new Map() } }, true);
    reply(query); await flush();
    expect(watch.ready).toBe(true);
  };
  await answer(TODAY.eta);
  const then = nowIn(NONE, past);
  clock.now = past; u.tick(0); await stage(then.eta); u.tick(0);
  expect(watch.ready).toBe(true);
  const stream = cone('stream', then.eta);
  reply(stream, rows(then.eta, 1), true); reply(stream); await flush();
  u.tick(0);
  expect(u.now).toBe(then);
  expect(watch.ready).toBe(false);
  u.tick(0);
  await answer(then.eta);
  u.close();
});
