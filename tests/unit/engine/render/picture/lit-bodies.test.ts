import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { Hosts, type FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { LIGHT_COMPUTE_PIPELINES } from '../../../../../src/engine/render/picture/screen.gpu';
import { airHost, airPart, type AirColumnBlock, type AirSpace } from '../../../../../src/engine/render/volume/air/part';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { strictGpuDevice } from './strict-device';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const sources = import.meta.glob('../../../../../src/**/*.ts', { query: '?raw', import: 'default', eager: false });

it('hears from every part that lays a body which bodies it would light', () => {
  const giving = Object.keys(sources).filter(path => !/\.dev\.ts$|picture\/(contract|galaxy)\.ts$/.test(path)).filter(path => {
    const text = readFileSync(new URL(path, import.meta.url), 'utf8');
    return /\.add\(\{\s*kind: 'custom-volume'/.test(text) && !/wouldLight: |waterFrames/.test(text);
  });
  expect(giving).toEqual([]);
});

it('tells a new air by each step in which it passes in, and clouds that come, but no smoke that only moves', () => {
  const host = airHost(), column = { address: 'world', key: 'air/world', east: [1, 0, 0], up: [0, 0, 1], radiusM: 1, outerKm: 1 } satisfies AirColumnBlock;
  const told = (space: Partial<AirSpace> & { volumes?: readonly object[] }) => host.wouldLight!({ scene: { spaces: [space] } } as never);
  expect(told({})).toEqual([]);
  const turns = [0.05, 0.1, 0.99, 1].map(shown => told({ airColumns: [{ ...column, shown }] })[0]!);
  expect(turns[0]).toMatchObject({ hookId: airPart.hookId, address: 'world' });
  expect(new Set(turns.map(({ turn }) => turn)).size).toBe(3);
  const cloud = { live: false }, smoke = () => ({ live: true }), turn = (...volumes: object[]) => told({ airColumns: [column], volumes })[0]!.turn;
  expect(turn(cloud)).not.toBe(turn());
  expect(turn(cloud)).toBe(turn(cloud));
  expect(turn({ live: false })).not.toBe(turn(cloud));
  expect(turn(smoke())).toBe(turn(smoke()));
});

it('lays a body that comes while the first picture is drawn without waiting for the end of it, and names it as late until then', async () => {
  const sim = strictGpuDevice(), host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1), scene = new FlatScene(), HOOK = 40;
  scene.space(frames.scene);
  const far = (revision: number) => ({ count: 1, data: new Float32Array(12), generalCandidates: 0, hasOpaque: false, revision, bands: { rows: new Float32Array(4), limitM: 1 } });
  scene.webLight = far(1);
  const camera = { ...defaultCamera(1280, 960), mode: 'fly' as const };
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, scene);
  let here = false;
  const air = { key: 'air', revision: 1, data: new Float32Array(64) };
  host.picture.add({ name: 'volume', needs: ['scene'], bytes: 0, chipMs: null, prepare: () => true, draw: () => false, destroy() {},
    wouldLight: () => here ? [{ hookId: HOOK, address: 'world' }] : [],
    giveLight(_: FlatFrame, picture) {
      if (here) picture.add({ kind: 'custom-volume', address: 'world', frame: 0, emitterId: 0, hookId: HOOK, unitM: 1, least: [-1, -1, -1], edge: 2, params: [0, 0, 0, 0], blocks: [air] });
      return succeeded(undefined);
    },
  });
  host.lightMode = 'light';
  let nowMs = performance.now();
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  const show = () => { nowMs += 16; const now = { scene, camera, frames, reading, force: false }; if (host.prepare(now)) host.draw(now); };
  show();
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), 60_000);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), 60_000);
  await vi.waitFor(() => { show(); expect(host.lightStats?.lightRestarts).toBeGreaterThan(0); }, 60_000);
  expect(host.lightStats!.lightRounds).toBe(0);
  expect(host.undrawn).toEqual([]);
  here = true;
  scene.webLight = far(2);
  show();
  const first = [...host.undrawn];
  for (let i = 0; i < 400 && host.undrawn.length; i++) show();
  expect(first).toEqual(['world: light: not laid in the picture yet']);
  expect(host.undrawn).toEqual([]);
  expect(host.lightStats!.lightRounds, 'before each pixel has its ray').toBe(0);
  host.destroy();
}, 120_000);

it('asks every part for its bodies', () => {
  const hosts = new Hosts<FlatFrame>(), host = airHost();
  hosts.add({ ...host, wouldLight: () => [{ hookId: 1, address: 'a' }] });
  hosts.add({ ...host, wouldLight: undefined });
  expect(hosts.wouldLight({} as never)).toEqual([{ hookId: 1, address: 'a' }]);
});
