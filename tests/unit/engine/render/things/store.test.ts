import { afterEach, expect, it, vi } from 'vitest';
import { mockGpuDevice } from '../../../helpers/gpu';
import { valueOf } from '../../../names/value';
import { SolidScene } from '../../../../../src/engine/render/things/scene';
import { ThingStore } from '../../../../../src/engine/render/things/store.gpu';
import { ARRIVES_S, Passing } from '../../../../../src/engine/run/level/passing';

afterEach(() => vi.unstubAllGlobals());

it('reclaims retired meshes before staging the 59 MB body and keeps its parent through the upload', () => {
  const store = valueOf(ThingStore.open(mockGpuDevice().device)), scene = new SolidScene();
  const add = (key: string, bytes: number) => {
    scene.meshes.set(key, { key, words: new Uint32Array(bytes / 4), index: new Uint32Array(0) });
    return { level: 1, errorM: 1, needs: [key], mesh: key, corners: 3 };
  };
  // source: things-drawn bench at 45 m and skin.test.ts measured coarse size.
  const parent = { ...add('parent', 20520), level: 0 };
  scene.forms.push({ program: 0, slot: 0, levels: [add('left', 40 << 20), parent] });
  expect(store.update(scene, () => 0, 1)).toBeUndefined();
  scene.meshes.delete('left');
  scene.forms[0] = { program: 0, slot: 0, levels: [add('close', 59 << 20), parent] };
  for (let frame = 2; frame <= 5; frame++) {
    expect(store.update(scene, () => 0, frame)).toBeUndefined();
    const levels = store.forms(scene).archetypes[0]!.lods;
    expect(levels[1]!.resident).toBe(true);
    expect(levels[0]!.resident).toBe(frame === 5);
  }
  store.destroy();
});

it('keeps the marks of a tree while its sprays come in, all four steps at once, and lets the marks go when they are whole', () => {
  const store = valueOf(ThingStore.open(mockGpuDevice().device)), scene = new SolidScene();
  const mark = { level: 0, errorM: 0.4, stands: true as const, needs: [], corners: 3 }, sprays = [0.4, 0.2, 0.1, 0.05].map((errorM, i) => ({ level: i + 1, errorM, stands: true as const, needs: ['grown'], mesh: 'grown', corners: 3 }));
  scene.forms.push({ program: 0, slot: 0, levels: [mark, ...sprays] });
  const clock = new Passing(0), shares = (nowS: number) => store.forms(scene, clock.frame(nowS)).archetypes[0]!.lods.map(({ key, ripe }) => [key, ripe]);
  store.update(scene, () => 0, 1);
  expect(shares(0)[0]).toEqual(['0/0', 1]);
  scene.meshes.set('grown', { key: 'grown', words: new Uint32Array(8), index: new Uint32Array(0) });
  store.update(scene, () => 0, 2);
  const first = shares(1), at = (...parts: number[]) => parts.map(part => shares(1 + part * ARRIVES_S)).at(-1)!, half = at(0.2, 0.4, 0.5), last = at(0.7, 0.9, 1.001);
  expect(first[0]).toEqual(['0/0', 1]);
  expect(half.map(([, ripe]) => ripe)).toEqual([1, ...Array(4).fill(expect.closeTo(0.5, 6))]);
  expect(shares(2 + ARRIVES_S)).toEqual(['0/1', '0/2', '0/3', '0/4'].map(key => [key, 1]));
  expect(last.slice(-4).map(([, ripe]) => ripe)).toEqual([1, 1, 1, 1]);
  store.destroy();
});

it('returns the mesh rooms after a minute with no things and loads them again on return', () => {
  const store = valueOf(ThingStore.open(mockGpuDevice().device)), scene = new SolidScene(), clock = new Passing();
  expect(store.store.allocatedGpuBytes).toBe(84);
  const key = 'trees';
  scene.meshes.set(key, { key, words: new Uint32Array(1 << 20), index: new Uint32Array(12) });
  scene.forms.push({ program: 0, slot: 0, levels: [{ level: 1, errorM: 1, mesh: key, needs: [key], corners: 12 }] });
  expect(store.update(scene, () => 0, 1, clock)).toBeUndefined();
  const occupied = store.store.allocatedGpuBytes;
  expect(occupied).toBe((8 << 20) + 52);
  expect(store.empty(2, clock.frame(1))).toBeUndefined();
  expect(store.store.allocatedGpuBytes).toBe(occupied);
  clock.frame(61);
  expect(store.waiting).toBe(true);
  expect(store.empty(3, clock)).toBeUndefined();
  expect(store.store.allocatedGpuBytes).toBe(84);
  expect(store.update(scene, () => 0, 4, clock)).toBeUndefined();
  expect(store.store.ledger.isReady('mesh', key)).toBe(true);
  store.destroy();
});

it('releases surplus counting indices when a smaller form remains on the page', () => {
  const store = valueOf(ThingStore.open(mockGpuDevice().device)), scene = new SolidScene(), clock = new Passing();
  const change = (corners: number, frame: number, nowS: number) => {
    scene.forms[0] = { program: 0, slot: 0, levels: [{ level: 0, errorM: 1, needs: [], corners }] };
    expect(store.update(scene, () => 0, frame, clock.frame(nowS))).toBeUndefined();
    return store.store.meshIndices.size;
  };
  expect(change(1500000, 1, 0)).toBe(8 << 20);
  expect(change(3, 2, 1)).toBe(8 << 20);
  expect(change(3, 3, 61)).toBe(16);
  expect(store.tablesReady).toBe(true);
  store.destroy();
});
