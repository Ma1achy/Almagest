import { expect, it, vi } from 'vitest';
import { InputSnapshot } from '../../src/core/input-snapshot';
import { filmSceneKey } from '../../src/engine/film/scene-key';
import { twoSuns } from '../../src/engine/body/scene';
import { UniformWrites } from '../../src/engine/gpu/uniform-writes';
import { ExposureProgress } from '../../src/engine/gpu/exposure-progress';
import { VtHost } from '../../src/engine/volume/host';
import { RendererSession, defaultSessionState } from '../../src/session/renderer-session';
import { ALL_SCENARIOS } from '../../src/makers/galaxy/presets';
import { madeUpGpu } from './made-up-gpu';
import renderer from '../../src/engine/renderer.ts?raw';

it('uploads distinct uniform words, ranges and destinations and notices overwrites', () => {
  const log: number[] = [];
  const q = {writeBuffer(_b: unknown, _at: number, view: ArrayBufferView) { log.push(view.byteLength); }} as GPUQueue;
  const u = new UniformWrites(), a = {} as GPUBuffer, b = {} as GPUBuffer;
  const data = new Float32Array(6), v = data.subarray(1, 5);
  u.write(q, a, 0, v); u.write(q, a, 0, v.slice());
  u.writer(q).writeBuffer(a, 0, v); data[0] = 1;
  u.write(q, a, 0, v); expect(u.revision(a)).toBe(1);
  v[3] = -0; u.write(q, a, 0, v);
  u.write(q, b, 0, v); u.write(q, a, 16, v);
  u.write(q, a, 12, new Float32Array(2));
  u.write(q, a, 0, v); u.write(q, a, 16, v);
  u.forget(b); u.write(q, b, 0, v);
  expect(log).toEqual([16,16,16,16,8,16,16,16]);
});

it('counts every write of what a kept picture is compared by', () => {
  const counted = [...renderer.matchAll(/uniforms\.revision\(this\.([\w.]+)!\)/g)].map(m => m[1]!);
  expect(counted).toEqual(['obsBuf', 'march.buffer', 'camOpticsUniformBuf', 'skyExtraBuf']);
  expect(renderer).toContain('volume: this.dustVolumeVol');
  expect(renderer).not.toContain('volUniformBuf');
  for (const name of counted) expect(renderer.match(new RegExp(`writeBuffer\\(\\s*this\\.${name.replace('.', '\\.')}\\b`, 'g')), `${name}: write it with this.uniforms.write, or an old picture is kept`).toBeNull();
});

it('writes the final 48 bytes of vt.frame once and no frame counter, including the no-scene path', () => {
  const fades: number[] = [];
  const sum = { fade: .5, encode: () => false };
  const host = Object.assign(Object.create(VtHost.prototype), {
    scene: {content: [], tree: {systems: []}}, frame: {}, frameIndex: 0, fills: 0, cutForFrame: {fills: () => []},
    device: {queue: {writeBuffer(_buffer: unknown, _at: number, v: Uint32Array) {
      expect(v.byteLength).toBe(48); fades.push(new Float32Array(v.buffer)[6]!);
    }}}, upload() {}, bindGroup() {}, objects() {}, hii: {encode: () => 0}, sum, shells: {built: 0}, pn: {}, study: {},
  });
  const draw = () => host.encode({}, [0,0,0], [0,0,-1], 1, [0,0,0], .01, 0);
  draw(); draw(); expect(fades).toEqual([.5]);
  sum.fade = 1; draw(); draw(); expect(fades).toEqual([.5, 1]);
  host.scene = null; draw(); draw(); expect(fades).toEqual([.5, 1, 0]);
});

it('serializes once until a nested setting changes, including edits in place', () => {
  const key = new InputSnapshot(), value = {a: [2, {x: 1}]};
  const spy = vi.spyOn(JSON, 'stringify');
  try {
    const first = key.json(value), again = key.json({a: [2, {x: 1}]});
    value.a[0] = 3;
    const next = key.json(value);
    expect(spy.mock.calls.filter(call => call[0] === value || call[0] && typeof call[0] === 'object' && 'a' in call[0])).toHaveLength(2);
    expect(first).toBe(again); expect(next).not.toBe(first);
  } finally { spy.mockRestore(); }
});

it('reuses film light until the view, clock, drawn parts or device changes', () => {
  const snapshot = new InputSnapshot(), body = { scene: twoSuns(), parts: 'sun' };
  const obs = { filmDevice: 'instant', filmDevelopmentMin: 5 };
  const key = (view = 'first') => filmSceneKey(snapshot, view, body, {}, obs, false);
  const first = key(), value = snapshot.value;
  expect(key()).toBe(first);
  expect(snapshot.value).toBe(value);
  obs.filmDevelopmentMin++;
  expect(key()).toBe(first);
  expect(key('another')).not.toBe(first);
  body.scene.time++;
  const later = key();
  expect(later).not.toBe(first);
  body.parts = 'sun+rings';
  const rings = key();
  expect(rings).not.toBe(later);
  obs.filmDevice = 'portra';
  expect(key()).not.toBe(rings);
});

it('matches all eight meter words and all four pairs of world readings exactly', () => {
  for (const i of [0,1,2,3,4,5,6,7,16,18,20,22]) {
    const status = new ExposureProgress(), words = new Uint32Array(24).fill(0x3f800000);
    status.start(true);
    words[i] = 0x3f800001;
    status.observe(words); expect(status.settled).toBe(false);
    expect(status.share(.05)).toBe(.05);
    status.start(true, true);
    status.observe(words); expect(status.share(0)).toBe(0); expect(status.share(.05)).toBe(1);
    words[i] = 0x3f800000; status.observe(words); expect(status.status).toEqual({settled: true});
  }
});

it('copies only the meter and its targets and ignores a stale mapped sample', async () => {
  const {device} = madeUpGpu(), enc = device.createCommandEncoder();
  const state = device.createBuffer({size: 152*4, usage: 0}), s = new ExposureProgress();
  const copy = vi.spyOn(enc, 'copyBufferToBuffer');
  s.start(true);
  const poll = s.sample(device, enc, state, () => { throw Error('map'); })!;
  expect(copy.mock.calls.map(c => [c[1],c[3],c[4]])).toEqual([[0,0,64],[576,64,32]]);
  device.queue.submit([enc.finish()]); poll();
  s.start(true); await Promise.resolve(); expect(s.settled).toBe(false);
  s.start(false); expect(s.sample(device, enc, state, () => {})).toBeUndefined();
});

function session() {
  const exposure = { settled: true }, prefetchScenario = vi.fn(), frames: unknown[][] = [];
  const renderer = {gpu: {}, isGpuQueueSaturated: () => false, prefetchScenario,
    render: (...args: unknown[]) => {
      frames.push(args);
      return { hierarchy: {spawnsThisFrame: 0}, starfield: {baseStarCount: 0}, exposure };
    }};
  const scenario = ALL_SCENARIOS.find((s,i) => s.family === ALL_SCENARIOS[i+1]?.family)!;
  const make = RendererSession as unknown as new (r: unknown, b: string, i: ReturnType<typeof defaultSessionState>, id: string) => RendererSession;
  const s = new make(renderer, 'webgpu', defaultSessionState(64,64,scenario.id), scenario.id);
  return {s, exposure, frames, prefetchScenario};
}

it('does not request the next scene after the opening picture', () => {
  const { s, prefetchScenario, frames } = session();
  s.frame(1000);
  expect(frames.length).toBe(1); expect(prefetchScenario).not.toHaveBeenCalled();
});

it('asks for retained detector frames only as long as the reading is changing', () => {
  const { s, exposure, frames } = session();
  s.frame(1000); s.markDirty(); exposure.settled = false;
  s.frame(1016); expect(s.wantsFrame(20000)).toBe(true);
  s.frame(1032); expect(frames[2]![9]).toBeTruthy();
  exposure.settled = true;
  for (let i=0; i<60; i++) s.frame(1048+16*i);
  expect(frames).toHaveLength(3); expect(s.atRest(2100)).toBe(true);
  s.obs.exposureGlide = false; s.markDirty(); exposure.settled = false;
  s.frame(2116); expect(s.wantsFrame(2132)).toBe(false);
});
