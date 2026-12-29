import { valueOf } from '../../names/value';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { galaxyScale } from '../../../../src/makers/cosmos/galaxy/scene/units';
import type { ProceduralGalaxyParams } from '../../../../src/makers/cosmos/galaxy/types';
import { ensureParamDefaults, makeDefaultObs } from '../../../../src/engine/render/camera/defaults';
import { HOME, moved, Universe, type Host } from '../../../../src/session/universe';
import { steps, UniverseClock, YEAR_S } from '../../../../src/universe/time/clock';
import { mpcOf, openCatalogue, placeOf } from '../../../../src/universe/catalogue/index';
import { NONE } from '../../../../src/universe/common';
import { ENTRY_BYTES, KNOTS, type Address, type Cone, type GalaxyRecord, type Place } from '../../../../src/universe/interface';
import { nowIn, TODAY } from '../../../../src/universe/time/now';
import type { Call, Post } from '../../../../src/universe/web/pool';
import { keyOf } from '../../../../src/universe/rows';
import { pickRows } from '../../../../src/universe/catalogue/entries';
import { FADE_IN_MS, goalDepth, stillDeep } from '../../../../src/universe/catalogue/light/found';
import { magnitudeR, searchDepthR } from '../../../../src/universe/address/field-survey';
import { nmgyOfMagnitude } from '../../../../src/universe/units';
import { LIST_BYTES } from '../../../../src/universe/sky/budget';
import { between, readEntries } from '../../../../src/universe/sky/index';
import { entries, KEPT, record } from '../fake';

// source: previous skyTable row limit, retained as the test sample size.
const MOST_GALAXIES = 2048;
let ms = 0;
beforeEach(() => { ms = 0; vi.spyOn(performance, 'now').mockImplementation(() => ms); });
afterEach(() => { vi.restoreAllMocks(); });
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const view = () => {
  const clock = new UniverseClock(), asked: Cone[] = [], pending: Call[] = [], made: number[] = [];
  const host: Host = {
    clock, camera: { ...defaultCamera(640, 400), mode: 'fly', flyPos: [0, 0, 4000], flyQuat: [0, 0, 0, 1], fovYDeg: 75 },
    obs: { ...makeDefaultObs(), redshiftZ: 0 }, qualityTier: 'desktop_96k',
    params: { ...ensureParamDefaults(structuredClone(PRESETS.spiral) as ProceduralGalaxyParams), kpcPerUnit: 1 },
    markDirty() {}, markModelDirty() { made.push(host.params.seed); }, setCameraMode() {},
    renderer: { universe: null, canPrepare: false, sceneState: () => 'shown' },
  };
  const worker: Post = {
    onmessage: null, postMessage(message) {
      const m = message as Call;
      if (m.method === 'open') return;
      if (m.method === 'stop') {
        const i = pending.findIndex(q => q.id === m.args[0]);
        if (i >= 0) worker.onmessage!({ data: { id: pending.splice(i, 1)[0]!.id } });
        return;
      }
      if (m.method === 'stream') asked.push(m.args[0] as Cone);
      pending.push(m);
    },
  };
  const u = new Universe(host, () => worker, 1);
  const answer = async (method: string, value: unknown) => {
    const i = pending.findIndex(m => m.method === method);
    expect(i, method).toBeGreaterThanOrEqual(0);
    const { id } = pending.splice(i, 1)[0]!;
    const more = method === 'stream';
    worker.onmessage!({ data: { id, value: method === 'record' ? { ok: true, value } : value, more } });
    if (more) worker.onmessage!({ data: { id } });
    await flush();
    ms += FADE_IN_MS;
  };
  const galaxy = (at: Address, eta = TODAY.eta): GalaxyRecord => ({ ...record(at), axis: [0, 0, 1], turn: 0, eta });
  const open = async (own = true) => {
    const opened = u.open(own ? undefined : keyOf(HOME));
    await answer('record', galaxy(HOME)); await opened;
  };
  const frame = async (rows = entries()) => {
    u.tick(0);
    if (pending.some(m => m.method === 'look')) await answer('look', pickRows(rows, []));
    if (pending.some(m => m.method === 'stream')) await answer('stream', rows);
    if (pending.some(m => m.method === 'mean')) await answer('mean', new Float32Array(8 * KNOTS.length).fill(1));
  };
  const settle = async (rows = entries()) => {
    for (let i = 0; i < 16; i++) await frame(rows);
    expect(u.pending).toBe(false);
    expect(u.search.completeTo).toBeGreaterThanOrEqual(u.goal);
  };
  const sky = () => {
    const c = host.camera;
    return u.sky({ width: c.width, height: c.height, position: cameraEye(c), rotation: cameraRotationMatrix(c),
      focal: cameraFocalPx(c), unitKpc: galaxyScale(host.params) }, [.62, .54, .45], 0);
  };
  return { u, host, clock, open, answer, galaxy, frame, settle, sky, pending, asked, made };
};

it('deepens through a moving eye and drag, then reuses the completed cone for small moves', async () => {
  const x = view(), c = x.host.camera;
  await x.open();
  x.u.detect(nmgyOfMagnitude(24));
  const eyes: Place[] = [];
  for (let i = 0; i < 24; i++) {
    c.flyPos![0] = i / 10;
    c.flyQuat = [0, Math.sin(i / 10000), 0, Math.cos(i / 10000)];
    eyes.push(x.u.eye());
    await x.frame();
  }
  const pixelRad = 1 / cameraFocalPx(c);
  const coneSr = 2 * Math.PI * (1 - x.asked[0]!.cosHalf);
  const forecast = goalDepth(pixelRad, coneSr / pixelRad ** 2, Infinity, Math.floor(x.u.search.bytes / LIST_BYTES));
  const cuts = [11, forecast];
  while (cuts.at(-1)! < 24) {
    const i = cuts.length, drift = Math.hypot(...between(eyes[i - 1]!, eyes[i]!));
    cuts.push(Math.min(searchDepthR(24), stillDeep(cuts[i - 1]!, drift) + 1));
  }
  expect(x.asked.map(q => q.cut.magnitude)).toEqual(cuts);
  expect(x.asked.map(q => q.apex)).toEqual(eyes.slice(0, cuts.length));
  expect(x.u.last.magnitude).toBe(cuts.at(-1));
  expect(x.u.search.completeTo).toBeGreaterThanOrEqual(24);
  const q = x.asked[0]!;
  expect(Math.acos(q.cosHalf)).toBeGreaterThan(Math.atan(Math.hypot(c.width, c.height) / 2 / cameraFocalPx(c)));
  expect(Math.hypot(...between(q.apex, x.u.eye()))).toBeGreaterThan(0);
  x.u.close();
});

it('keeps projected light across origin changes and delayed replies, then matches the same discoveries in reverse order', async () => {
  const x = view(), fresh = view(), c = x.host.camera;
  await x.open(); await fresh.open();
  const rows = entries(), initialEye = x.u.eye();
  const observed = readEntries(rows, initialEye).map(g => magnitudeR(g, Math.hypot(...g.at)));
  const atEye = (eye: Place) => {
    const answer = entries();
    for (const g of readEntries(answer, eye)) {
      const change = magnitudeR(g, Math.hypot(...g.at)) - observed[g.row]!;
      answer.rank[g.row] = rows.rank[g.row]! + change;
    }
    return answer;
  };
  await x.frame(rows); await x.frame(rows);
  const cut = x.u.last.magnitude;
  c.flyPos![0] = 45;
  x.u.tick(0);
  const targets = x.u.targets(), fewer = pickRows(atEye(x.u.eye()), [0, 2]);
  expect(targets.some(t => t.key === keyOf(KEPT[1]!.at))).toBe(true);
  c.flyPos![0] = 90;
  const moved = x.u.targets(), before = x.sky();
  expect(moved).not.toEqual(targets);
  await x.answer('stream', fewer);
  if (x.pending.some(m => m.method === 'mean')) await x.answer('mean', new Float32Array(8 * KNOTS.length).fill(1));
  await x.frame(fewer);
  expect(x.asked.slice(2).every(q => q.cut.magnitude! >= cut)).toBe(true);
  expect(x.u.targets()).toEqual(moved);
  expect(x.sky().data).toEqual(before.data);
  fresh.host.camera.flyPos = [...c.flyPos!];
  await fresh.settle(pickRows(atEye(fresh.u.eye()), [3, 2, 1, 0])); await x.settle(fewer);
  expect(x.u.targets()).toEqual(moved);
  expect(x.u.targets()).toEqual(fresh.u.targets());
  expect(x.sky().data).toEqual(fresh.sky().data);
  x.u.close(); fresh.u.close();
});

it('retains the same brightest rows at the byte limit even when arriving with a deeper list', async () => {
  const x = view(), fresh = view();
  await x.open(); await fresh.open();
  const rows = pickRows(entries(), Array.from({ length: MOST_GALAXIES }, () => 1));
  for (let i = 0; i < rows.count; i++) rows.address[7 * i + 1] = i;
  rows.rank.fill(12.5); rows.rank.fill(16, 1000);
  x.u.detect(nmgyOfMagnitude(24));
  await x.settle(rows);
  expect(x.u.search.completeTo).toBeGreaterThanOrEqual(24);
  expect(x.u.search.listBytes).toBe(MOST_GALAXIES * LIST_BYTES);
  for (const v of [fresh, x]) {
    v.host.camera.flyPos![0] = 50;
    v.host.obs.skyBudgetBytes = 1000 * LIST_BYTES;
    v.u.detect(nmgyOfMagnitude(17));
    for (let i = 0; i < 24; i++) {
      v.u.tick(.1);
      const limit = v.asked.at(-1)!.cut.magnitude!;
      if (v.pending.some(m => m.method === 'look')) await v.answer('look', pickRows(rows, []));
      if (v.pending.some(m => m.method === 'stream')) await v.answer('stream', pickRows(rows, [...rows.rank.keys()].filter(i => rows.rank[i]! <= limit)));
      if (v.pending.some(m => m.method === 'mean')) await v.answer('mean', new Float32Array(8 * KNOTS.length).fill(1));
    }
    expect(v.u.search.reached).toBe('bytes');
    expect(v.u.search.listBytes).toBe(1000 * LIST_BYTES);
    expect(v.u.catalogue().list.slice(1).map(g => +g.key.split('/')[1]!).sort((a,b) => a-b)).toEqual(Array.from({ length: 1000 }, (_, i) => i));
  }
  expect(x.sky().data.length).toBeGreaterThan(0);
  expect(x.sky().data).toEqual(fresh.sky().data);
  x.u.close(); fresh.u.close();
});

it('changes the stage, scale, rows and unresolved light together across a slow clock step', async () => {
  const x = view(), { u, clock } = x;
  await x.open(false); await x.settle();
  const oldSky = x.sky(), targets = u.targets(), old = u.stage;
  expect(oldSky.data.length).toBeGreaterThan(0);
  expect(targets.length).toBeGreaterThan(1);
  clock.now = steps(-3e6 * YEAR_S);
  const then = nowIn(NONE, clock.now);
  expect(TODAY.eta - then.eta).toBe(1);
  const unchanged = () => {
    expect(u.now).toBe(TODAY); expect(u.stage).toBe(old);
    expect(u.targets()).toEqual(targets);
    expect(x.sky()).toBe(oldSky);
  };
  u.tick(0); unchanged();
  await x.answer('record', x.galaxy(HOME, then.eta)); unchanged();
  const rows = pickRows(entries(), [0, 1]); rows.eta.fill(then.eta);
  await x.frame(rows); unchanged();
  await x.settle(rows);
  expect(u.now).toBe(then); expect(u.stage.seen.eta).toBe(then.eta);
  expect(u.targets()).toHaveLength(2);
  expect(x.sky().data).not.toEqual(oldSky.data);
  const past = x.sky();
  clock.now = 0n; u.tick(0);
  await x.answer('record', x.galaxy(HOME));
  expect(x.sky()).toBe(past);
  await x.frame();
  expect(x.sky()).toBe(past);
  await x.settle();
  expect(u.now).toBe(TODAY); expect(u.targets()).toEqual(targets);
  expect(x.sky().data).toEqual(oldSky.data); expect(x.sky().mean).toEqual(oldSky.mean);
  u.close();
});

it('keeps the scene and sky steady through a trembling tie, and rechecks the margin after preparation', async () => {
  const x = view(), { u, host } = x;
  await x.open(false);
  const rows = pickRows(entries(), [0, 0]), other = KEPT[1]!.at;
  rows.address.set([other.level, ...other.cell, ...other.path], 7);
  const s = readEntries(rows, u.stage.place)[0]!;
  const halfKpc = s.discKpc * (1 - s.ball[4]!) + s.ballKpc * s.ball[4]!;
  const sizePx = 12, distanceKpc = halfKpc * cameraFocalPx(host.camera) / sizePx;
  rows.offset[3] = distanceKpc / 1000;
  const unit = distanceKpc / galaxyScale(host.params);
  const stand = (fraction: number) => { host.camera.flyPos = [0, unit * fraction, unit]; };
  stand(.5); await x.settle(rows);
  const sky = x.sky(), stage = u.stage;
  expect(u.targets()).toHaveLength(2);
  for (let i = 0; i < 40; i++) {
    stand(.5 + (i % 2 ? 1 : -1) * 1e-10); await x.frame(rows);
    expect(x.pending).toHaveLength(0);
    expect(u.empty).toBe(false); expect(u.stage).toBe(stage);
    expect(x.sky().data).toEqual(sky.data);
  }
  const next = { ...x.galaxy(HOME), address: other, place: moved(stage.place, [rows.offset[3]!, 0, 0]) };
  stand(.9); await x.frame(rows);
  await x.answer('record', next);
  stand(.49); await x.frame(rows);
  expect(u.stage).toBe(stage);
  stand(.9); await x.frame(rows); await x.answer('record', next);
  await x.frame(rows); expect(u.stage.key).toBe(keyOf(other));
  u.close();
});

it('keeps a deep answer while turning away and back before the other direction is complete', async () => {
  const x = view();
  await x.open(); x.u.detect(nmgyOfMagnitude(24)); await x.settle();
  const depth = x.u.search.completeTo, asked = x.asked.length;
  expect(depth).toBeGreaterThanOrEqual(24);
  x.host.camera.flyQuat = [0, 1, 0, 0];
  await x.frame(pickRows(entries(), []));
  expect(x.asked.at(-1)!.cut.magnitude).toBe(11);
  x.host.camera.flyQuat = [0, 0, 0, 1];
  await x.frame();
  expect(x.asked).toHaveLength(asked + 1);
  expect(x.u.search.completeTo).toBe(depth);
  x.u.close();
});

it('bounds the rows in flight, giving visible galaxies priority over obsolete ones', async () => {
  const x = view();
  await x.open(); x.u.detect(nmgyOfMagnitude(24));
  const visible = entries(), c = x.host.camera, [a, b, d] = mpcOf(x.u.eye());
  const depthMpc = 100, xPx = c.width / 2 + 2;
  const edge = placeOf([a + xPx * depthMpc / cameraFocalPx(c), b, d - depthMpc]);
  const iEdge = visible.count - 1;
  edge.cell.forEach((n, i) => new DataView(visible.gpu).setInt32(ENTRY_BYTES * iEdge + 4 * i, n, true));
  visible.offset.set(edge.offset.map(pc => pc / 1e6), 3 * iEdge);
  await x.frame(visible);
  const keys = x.u.targets().map(s => s.key);
  x.sky();
  const drawn = x.u.counts.galaxies;
  expect(drawn).toBeGreaterThan(keys.length);
  x.host.obs.skyBudgetBytes = 2 * MOST_GALAXIES * LIST_BYTES;
  for (let i = 1; i <= 4; i++) {
    const rows = pickRows(entries(), Array(MOST_GALAXIES).fill(1));
    for (let j = 0; j < rows.count; j++) {
      rows.address[7 * j + 1] = i * MOST_GALAXIES + j;
      new DataView(rows.gpu).setInt32(ENTRY_BYTES * j + 8, 100, true);
    }
    x.u.tick(0);
    x.host.camera.flyPos![0] += 30;
    x.u.tick(0);
    await x.answer('stream', rows);
    if (x.pending.some(m => m.method === 'mean')) await x.answer('mean', new Float32Array(8 * KNOTS.length));
    expect(x.u.targets().map(s => s.key)).toEqual(keys);
    x.sky();
    expect(x.u.counts.galaxies).toBe(drawn);
    expect(x.u.search.listBytes / LIST_BYTES).toBeLessThanOrEqual(2 * MOST_GALAXIES);
  }
  x.u.close();
});

it('coalesces further clock steps while the stage is outstanding and never shows a superseded epoch', async () => {
  const x = view();
  await x.open(false); await x.settle();
  const initial = x.sky();
  for (let i = 1; i <= 8; i++) {
    x.clock.now = steps(-i * 3e6 * YEAR_S);
    x.u.tick(0);
  }
  expect(x.pending).toHaveLength(1);
  await x.answer('record', x.galaxy(HOME, TODAY.eta - 1));
  x.u.tick(0);
  expect(x.sky()).toBe(initial);
  const latest = nowIn(NONE, x.clock.now);
  expect(x.pending[0]?.args[1]).toBe(latest.eta);
  await x.answer('record', x.galaxy(HOME, latest.eta));
  await x.settle();
  expect(x.u.now).toBe(latest);
  x.u.close();
});

it('includes a real galaxy grazing a narrow view from the edge of a place cell', async () => {
  const x = view();
  await x.open(); x.u.tick(0);
  // source: the former padded cell was 20 kpc on each side.
  const radiusMpc = Math.sqrt(3) * .02 / 2;
  expect(radiusMpc).toBeGreaterThan(0);
  const sky = openCatalogue(), home = valueOf(sky.recordNow(HOME, TODAY.eta));
  const [a, b, c] = mpcOf(home.place);
  // source: universe/catalogue/index.ts REACH_OF_LIGHT, six half-light radii in Mpc.
  const reachMpc = 6 * home.galaxy.radius / 1000;
  const apex = placeOf([a + reachMpc + radiusMpc / 2, b, c + .1]);
  const cone: Cone = { ...x.asked[0]!, apex, origin: apex, s: 0, axis: [0, 0, -1], cosHalf: 1, chi: [0, 1], cut: { magnitude: 15 } };
  const includesHome = (eyeRadiusMpc: number) => readEntries(sky.look({ ...cone, eyeRadiusMpc }), apex).some(s => s.key === keyOf(HOME));
  expect(includesHome(0)).toBe(false);
  expect(includesHome(radiusMpc)).toBe(true);
  const streamed = (eyeRadiusMpc: number) => [...sky.stream({ ...cone, eyeRadiusMpc })].flatMap(e => readEntries(e, apex)).some(s => s.key === keyOf(HOME));
  expect(streamed(0)).toBe(false);
  expect(streamed(radiusMpc)).toBe(true);
  x.u.close();
});
