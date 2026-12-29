import { expect, it, vi } from 'vitest';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, defaultCamera } from '../../src/core/camera';
import { PRESETS } from '../../src/engine/config';
import { galaxyScale } from '../../src/makers/galaxy/scene/units';
import type { ProceduralGalaxyParams } from '../../src/makers/galaxy/types';
import { fieldService } from '../../src/search/field-service';
import { FieldSource } from '../../src/search/field-site';
import { CatalogueView } from '../../src/session/catalogue-view';
import { ensureParamDefaults, makeDefaultObs } from '../../src/session/defaults';
import { HOME, moved, Universe, type Host } from '../../src/session/universe';
import { openCatalogue, pickRows, placeOf } from '../../src/universe/catalogue';
import { steps, UniverseClock, YEAR_S } from '../../src/universe/clock';
import { NONE } from '../../src/universe/common';
import { growth, zOfEta } from '../../src/universe/cosmology';
import type { FirstSky } from '../../src/universe/first-sky';
import { FADE_IN_MS } from '../../src/universe/found';
import { KNOTS, type Address, type Cone } from '../../src/universe/interface';
import { nowIn, TODAY } from '../../src/universe/now';
import type { Call, Post } from '../../src/universe/pool';
import { keyOf } from '../../src/universe/sky';
import { entries, KEPT, record } from './universe-fake';

const past = steps(-1e9 * YEAR_S);
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
function session(bare = false) {
  const clock = new UniverseClock(), calls: Call[] = [];
  const host: Host = {
    clock, camera: defaultCamera(640, 400), obs: { ...makeDefaultObs(), enableDeepField: true },
    params: ensureParamDefaults(structuredClone(PRESETS.spiral) as ProceduralGalaxyParams),
    qualityTier: 'desktop_96k', markDirty() {}, markModelDirty() {}, setCameraMode() {},
    renderer: { bare, universe: null, canPrepare: false, sceneState: () => 'shown' },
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
  const sky = () => {
    const c = host.camera;
    return u.sky({ width: c.width, height: c.height, position: cameraEye(c), rotation: cameraRotationMatrix(c),
      focal: cameraFocalPx(c), unitKpc: galaxyScale(host.params) }, [.62,.54,.45], 0, { reach2: 1e8 });
  };
  return { u, clock, host, calls, stage, cone, take, reply, rows, sky };
}

it.each([false, true])('settles the published rows without another picture, bare %s', async bare => {
  const { u, host, stage, cone, reply, rows, sky } = session(bare);
  host.obs.enableDeepField = false;
  host.camera.orbitDistance = 12;
  const timer = vi.spyOn(performance, 'now').mockReturnValue(0);
  try {
    const opening = u.open();
    await stage(TODAY.eta); await opening;
    reply(cone('look', TODAY.eta), rows(TODAY.eta, 1)); await flush();
    u.tick(0);
    const first = sky();
    expect(u.pictured!.magnitudeR[1]).toBeLessThan(u.shownTo);
    timer.mockReturnValue(FADE_IN_MS - 1);
    u.tick(0);
    expect(u.pending).toBe(!bare);
    timer.mockReturnValue(FADE_IN_MS);
    u.tick(0);
    expect(u.pending).toBe(false);
    const settled = sky();
    expect(settled).not.toBe(first);
    expect(sky()).toBe(settled);
  } finally { u.close(); timer.mockRestore(); }
});

it('keeps a picture through a seek and excludes late streams, companions, mean light and shipped rows', async () => {
  const x = session(), { u, clock, stage, cone, reply, rows, sky } = x;
  let ship!: (sky: FirstSky) => void;
  let ms = 0;
  const timer = vi.spyOn(performance, 'now').mockImplementation(() => ms);
  try {
    const opening = u.open(keyOf(HOME), undefined, () => new Promise(resolve => { ship = resolve; }));
    await stage(TODAY.eta); await opening;
    u.tick(0);
    const first = cone('stream', TODAY.eta), nearby = cone('look', TODAY.eta), mean = x.take('mean');
    reply(first, rows(TODAY.eta, 0, 1), true);
    reply(first); await flush();
    ms += FADE_IN_MS;
    u.tick(0);
    const old = cone('stream', TODAY.eta);
    reply(old, rows(TODAY.eta, 3), true);
    const before = sky(), shown = u.stage;
    expect(u.catalogue().list.map(s => s.key)).toEqual([keyOf(HOME), keyOf(KEPT[1]!.at)]);
    clock.now = -1n; u.tick(0);
    expect(x.calls.some(c => c.method === 'record')).toBe(false);
    clock.now = past; u.tick(0);
    expect(x.take('stop').args).toEqual([old.id]);
    const then = nowIn(NONE, past);
    await stage(then.eta);
    u.tick(0);
    const next = cone('stream', then.eta), companions = cone('look', then.eta);
    expect(sky()).toBe(before);
    expect(u.stage).toBe(shown);
    reply(next, rows(then.eta), true);
    u.tick(0);
    expect(sky()).toBe(before);
    reply(next, rows(then.eta - 4, 2), true);
    u.tick(0);
    expect(u.stage).toBe(shown);
    expect(sky()).toBe(before);
    reply(next); await flush();
    u.tick(0);
    expect(u.now).toBe(then);
    expect(u.stage.record?.eta).toBe(then.eta);
    expect(u.stage.params.stellarTimeMyr).toBeLessThan(0);
    expect(sky()).not.toBe(before);
    reply(old, rows(TODAY.eta, 3), true); reply(old);
    reply(nearby, entries());
    reply(mean, new Float32Array(8 * KNOTS.length).fill(1));
    ship({ from: shown.place, looks: [], entries: entries() });
    reply(companions, rows(then.eta, 0, 2));
    await flush();
    u.tick(0);
    expect(u.catalogue().list.map(s => [s.key, s.eta])).toEqual([[keyOf(HOME), then.eta], [keyOf(KEPT[2]!.at), then.eta - 4]]);
    expect(u.trouble).toBe('');
    const at = u.record({ galaxy: KEPT[2]!.at });
    await stage(then.eta - 4); await at;
    expect(x.calls.filter(c => c.method === 'mean')).toHaveLength(0);
  } finally { u.close(); timer.mockRestore(); }
});

it('shares a frame allowance with visible marker edits and drops staged rows on a seek', async () => {
  const { u, clock, host, stage, cone, reply, rows, sky } = session();
  host.obs.enableDeepField = false;
  const then = nowIn(NONE, past);
  let ms = 0;
  const timer = vi.spyOn(performance, 'now').mockImplementation(() => ms += .6);
  try {
    const opening = u.open();
    await stage(TODAY.eta); await opening;
    const before = sky(), visible = u.flatRows();
    reply(cone('look', TODAY.eta), rows(TODAY.eta, 3)); await flush();
    expect(u.search.pending).toBe(true);
    clock.now = past; u.tick(0);
    await stage(then.eta);
    let sent = false;
    visible.schedule((function* () { yield; sent = true; })());
    reply(cone('look', then.eta), rows(then.eta, 1)); await flush();
    expect(sent).toBe(false);
    u.tick(0);
    expect(sent).toBe(true);
    expect(u.flatRows()).toBe(visible);
    expect(sky()).toBe(before);
    u.tick(0);
    expect(u.now).toBe(TODAY);
    expect(u.catalogue().list).toHaveLength(1);
    const late = vi.fn();
    const edit = function* () { late(); };
    visible.schedule(edit());
    u.tick(0);
    expect(u.now).toBe(then);
    expect(u.flatRows()).not.toBe(visible);
    visible.schedule(edit());
    u.tick(0);
    expect(late).not.toHaveBeenCalled();
    expect(u.search.pending).toBe(false);
    expect(u.catalogue().list.map(s => s.key)).toEqual([keyOf(HOME), keyOf(KEPT[1]!.at)]);
  } finally { u.close(); timer.mockRestore(); }
});

it('can leave a pending seek, ignore its reply and renew a guest even with the sky hidden', async () => {
  const x = session(), { clock, u, host, reply, rows, stage, cone } = x;
  host.obs.enableDeepField = false;
  const opening = u.open();
  await stage(TODAY.eta); await opening;
  const original = u.stage;
  expect(u.stands([0, 0, 0], 1)?.at).toEqual([0, 0, 0]);
  clock.now = past; u.tick(0);
  clock.now = 0n; u.tick(0);
  const then = nowIn(NONE, past);
  await stage(then.eta);
  expect(u.stage).toBe(original);
  expect(x.calls.filter(c => c.method === 'look')).toHaveLength(1);
  clock.now = past; u.tick(0); await stage(then.eta, 1);
  const stale = cone('look', TODAY.eta);
  reply(cone('look', then.eta), rows(then.eta, 1)); await flush(); u.tick(0);
  reply(stale, entries()); await flush();
  expect(u.now).toBe(then);
  expect(u.stage.own).toBe(true);
  expect(u.stage.place).toEqual(moved(original.place, [1, 0, 0]));
  expect(u.stands([0, 0, 0], 1)?.at).toEqual([0, 0, 0]);
  expect(u.stage.params).toEqual(original.params);
  expect(u.catalogue().list.map(s => s.key)).toEqual([original.key, keyOf(KEPT[1]!.at)]);
  u.close();
});

it('asks the catalogue to recover the emission time left out of the shipped rows', async () => {
  const x = session(), { u, stage } = x;
  const sky = openCatalogue();
  const home = sky.recordNow(HOME, TODAY.eta);
  const origin = placeOf([home.place.cell[0] + 25, home.place.cell[1], home.place.cell[2]]);
  const shipped = x.rows(0, 0);
  // The clock stands, so that the rows are published within the first frame's share on any machine.
  const timer = vi.spyOn(performance, 'now').mockReturnValue(0);
  const opening = u.open(undefined, undefined, async () => ({ from: origin, looks: [], entries: shipped }));
  await stage(TODAY.eta); await opening;
  const request = u.record({ galaxy: HOME }), call = x.take('record');
  expect(call.args).toEqual([HOME, TODAY.eta, true, origin]);
  const answer = await sky.record(...call.args as Parameters<typeof sky.record>);
  x.reply(call, answer);
  expect((await request).eta).toBeLessThan(TODAY.eta);
  expect(answer).toEqual(sky.recordNow(HOME, answer.eta));
  u.close(); timer.mockRestore();
});

it('changes the field survey epoch with ticks and restores the original field and record exactly', () => {
  const source = new FieldSource(1), page = fieldService();
  const at = (time: bigint) => {
    const address = { seed: 1, galaxy: HOME, ticks: String(time) };
    const host = source.host(address);
    const eta = nowIn(NONE, time).eta;
    expect(host.record()?.eta).toBe(eta);
    const field = page({ address, field: 'universe.growth', view: { side: 2, pointer: {} } });
    expect(field.pointer?.value).toBe(growth(zOfEta(eta)));
    return { field, record: host.record() };
  };
  const now = at(0n);
  expect(at(past).record?.galaxy.stars).not.toBe(now.record?.galaxy.stars);
  expect(at(0n)).toEqual(now);
});

it('rechecks the clock while opening and loads the shipped sky only at today’s epoch', async () => {
  const x = session(), { u, clock, stage, cone, reply, rows } = x;
  const load = vi.fn(async () => ({ from: record(HOME).place, looks: [], entries: rows(0, 1) }));
  const then = nowIn(NONE, past);
  const opening = u.open(keyOf(HOME), undefined, load);
  clock.now = past;
  await stage(TODAY.eta);
  expect(u.ready).toBe(false);
  await stage(then.eta); await opening;
  expect(u.now).toBe(then);
  expect(u.stage.record?.eta).toBe(then.eta);
  expect(u.catalogue().list).toHaveLength(1);
  expect(load).toHaveBeenCalledTimes(1);
  clock.now = 0n; u.tick(0); await stage(TODAY.eta);
  reply(cone('look', then.eta), rows(then.eta, 3)); await flush();
  u.tick(0);
  expect(load).toHaveBeenCalledTimes(2);
  expect(u.now).toBe(TODAY);
  expect(u.catalogue().list.map(s => s.key)).toEqual([keyOf(HOME), keyOf(KEPT[1]!.at)]);
  u.close();
});

it('finishes a seek with the new scene after the nearby search when there is no room for rows', async () => {
  const x = session(), { u, clock, stage, cone, reply, rows } = x;
  x.host.obs.skyBudgetBytes = 0;
  const opening = u.open(keyOf(HOME));
  await stage(TODAY.eta); await opening;
  const then = nowIn(NONE, past);
  reply(cone('look', TODAY.eta), rows(TODAY.eta)); await flush();
  clock.now = past; u.tick(0); await stage(then.eta); u.tick(0);
  expect(u.now).toBe(TODAY);
  reply(cone('look', then.eta), rows(then.eta)); await flush(); u.tick(0);
  expect(u.now).toBe(then);
  expect(u.search.reached).toBe('bytes');
  expect(u.pending).toBe(false);
  u.close();
});

it('keeps an edit made while the replacement scene is waiting for its first rows', async () => {
  const x = session(), { u, clock, stage, cone, reply, rows, host } = x;
  host.obs.enableDeepField = false;
  const opening = u.open(keyOf(HOME));
  await stage(TODAY.eta); await opening;
  reply(cone('look', TODAY.eta), rows(TODAY.eta)); await flush();
  const then = nowIn(NONE, past);
  clock.now = past; u.tick(0); await stage(then.eta);
  const previous = cone('look', then.eta);
  host.params.dust += .1;
  const edited = structuredClone(host.params);
  u.edited(); u.tick(0);
  reply(previous, rows(then.eta, 3));
  await stage(then.eta);
  reply(cone('look', then.eta), rows(then.eta, 1)); await flush(); u.tick(0);
  expect(u.stage.own).toBe(true);
  // An edited galaxy of the catalogue keeps its address.
  expect(u.stage.record).toBeDefined();
  expect(host.obs.universeAt).toBe(keyOf(HOME));
  expect(u.stage.params).toEqual(edited);
  expect(u.catalogue().list.map(s => s.key)).toEqual([keyOf(HOME), keyOf(KEPT[1]!.at)]);
  u.close();
});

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
