import { expect, it, vi } from 'vitest';
import { freeRetired } from '../../src/photometric/gpu/retired';
import { defaultParams } from '../../src/photometric/procedural';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { VolumetricLightingCompiler } from '../../src/photometric/volumetric-lighting';
import { makeDefaultObs } from '../../src/session/defaults';
import type { CameraState } from '../../src/core/camera';
import { VtHost, vtSceneVolume } from '../../src/photometric/volume/host';
import { VtPrimKind } from '../../src/photometric/volume/layout';
import { VtTree } from '../../src/photometric/volume/tree';
import type { VtPrimSource } from '../../src/photometric/volume/prims';
type V3 = [number, number, number];

// Scene builds overlap. One that was superseded can finish last, and must
// leave the buffers that every scene shares alone.
it('only the current scene writes the shared buffers, whatever order builds finish in', async () => {
  const log: string[] = [];
  const finish: Record<string, () => void> = {};
  const host = Object.assign(Object.create(VtHost.prototype), {
    scene: null, emptyKey: '', building: '', fills: 0, store: { show: (s: unknown) => { log.push('store shows it'); return s; } },
    destroyScene: (s: { key: string }) => log.push(`destroy ${s.key}`),
    build: ({ key }: { key: string }) => new Promise(done => {
      finish[key] = () => done({ key, commit: () => log.push(`commit ${key}`) });
    }),
  }) as VtHost;
  const set = (key: string) => host.setScene({ key } as Parameters<VtHost['setScene']>[0]);
  set('old');
  set('new');
  finish.new!();
  await host.whenBuilt();
  finish.old!();
  await new Promise(r => setTimeout(r));
  // Bricks go back before the new scene's rows come, and only for the scene that is shown.
  expect(log).toEqual(['store shows it', 'commit new', 'destroy old']);
  expect(host.sceneKey).toBe('new');
});

// After a loss the card may hold less than was sent: what a galaxy has there is not kept until a scene made since is shown.
it('trusts nothing on the card from a doubt until the next scene that is shown', async () => {
  const finish: (() => void)[] = [], released: unknown[] = [], tree = {};
  const host = Object.assign(Object.create(VtHost.prototype), {
    scene: { key: 'a', tree, light: { destroy() {} } }, emptyKey: '', building: 'a', input: { key: 'a' }, fills: 0, again: 0, doubted: false, sum: { release: (t: unknown) => released.push(t) }, store: { show: (s: unknown) => s },
    destroyScene() {}, build: ({ key }: { key: string }) => new Promise(done => { finish.push(() => done({ key, tree, light: { destroy() {} }, commit() {} })); }),
  });
  host.setScene({ key: 'b' });
  host.forget();
  // The one that was being made before the doubt comes too late.
  finish[0]!(); await new Promise(r => setTimeout(r));
  expect([host.doubted, host.sceneKey, released]).toEqual([true, 'a', []]);
  finish[1]!(); await host.whenBuilt();
  expect([host.doubted, host.sceneKey, released]).toEqual([false, 'b', [tree]]);
});

// A frame uploads twice (new nebulae are chosen between the two). Its first passes hold the buffer of the first upload:
// destroying that refuses the whole frame, and the maps in it count as built.
it('a list of prims that grows within a frame leaves the buffer that the frame already reads', () => {
  vi.stubGlobal('GPUBufferUsage', {});
  const buffers: { size: number; gone: boolean }[] = [];
  const buffer = (size: number) => { const b = { size, gone: false, destroy() { b.gone = true; } }; buffers.push(b); return b; };
  const tree = new VtTree();
  tree.addSystem({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0], aabbLo: [-4, -4, -1], aabbHi: [4, 4, 1], rootLevel: 2, maxLevel: 6, kpcPerUnit: 1, tableRow: 0, eyeRow: 0 });
  const prims = (n: number) => Array.from({ length: n }, (_, i): VtPrimSource => { const c: V3 = [3 * Math.cos(i), 3 * Math.sin(i), 0]; return { kind: VtPrimKind.SHELL, centre: c, rows: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], params: [0, 1, .01, 0], lo: c.map(x => x - .01) as V3, hi: c.map(x => x + .01) as V3 }; });
  const written: unknown[] = [];
  const host = Object.assign(Object.create(VtHost.prototype), { prims: buffer(96), nodes: buffer(1), flowsAt: '', flows: { version: '', prims: [] }, study: { id: null, version: 0 },
    device: { createBuffer: ({ size }: { size: number }) => buffer(size), queue: { writeBuffer: (b: unknown) => written.push(b) } } });
  const scene = { tree, prims: [prims(4)], primsAt: -1, bg: 1, fillBg: 1 } as { tree: VtTree; prims: VtPrimSource[][]; primsAt: number; bg?: number; fillBg?: number };
  host.upload(scene);
  const first = host.prims; scene.bg = 1;
  scene.prims = [prims(40)]; scene.primsAt = -1;
  host.upload(scene);
  expect(host.prims).not.toBe(first); expect(host.prims.size).toBeGreaterThan(first.size);
  expect(written).toContain(host.prims); expect(scene.bg).toBeUndefined();
  expect(buffers.filter(b => b.gone)).toEqual([]);
  // The frame is sent: what was replaced goes then, and nothing in use.
  freeRetired(host.device);
  expect(first.gone).toBe(true);
  expect(buffers.filter(b => !b.gone)).toEqual([host.prims, host.nodes].sort((a, b) => buffers.indexOf(a) - buffers.indexOf(b)));
  freeRetired(host.device);
  expect(host.prims.gone).toBe(false);
});

// A cluster prim names a catalogue record; the march looks its light up in
// the current catalogue, which changes before the new tree is ready.
it('hides cluster prims while a tree of another catalogue is still building', () => {
  const records = new Float32Array(1), kinds = [VtPrimKind.CAVITY, VtPrimKind.CLUSTER, VtPrimKind.CLOUD];
  const all = [kinds.map(kind => ({ kind }))], scene = { key: 'a', records, prims: all, fixed: all, primsAt: 9 };
  const host = Object.assign(Object.create(VtHost.prototype), {
    scene, building: 'a', build: () => new Promise(() => {}),
  }) as VtHost;
  const set = (key: string, splats: Float32Array) =>
    host.setScene({ key, catalogue: { splats, count: 1 } } as Parameters<VtHost['setScene']>[0]);
  set('ism edit', records);
  expect(scene.prims[0]!.map(p => p.kind)).toEqual(kinds);
  expect(scene.primsAt).toBe(9);
  set('new galaxy', new Float32Array(1));
  expect(scene.prims[0]!.map(p => p.kind)).toEqual([VtPrimKind.CAVITY, VtPrimKind.CLOUD]);
  expect(scene.fixed).toEqual(scene.prims);   // planetary nebulae join these again
  expect(scene.primsAt).toBe(-1);   // rebuilt and uploaded with the next frame
});

it('builds the tree from the same volume whether the dust is shown or not', () => {
  const params = defaultParams({ dust: .7 }), ctx = buildGalaxyStructureContext(params);
  const camera = { inclDeg: 40, azDeg: 0, paDeg: 0, zoom: 1, width: 640, height: 480, baseScale256: 58, panGal: [0, 0, 0], flyPos: [0, 0, 0] } as unknown as CameraState;
  const compiler = new VolumetricLightingCompiler();
  const shown = compiler.compile(params, ctx, camera, { ...makeDefaultObs(), enableDust: true });
  const on = vtSceneVolume(shown, params.dust);
  const hidden = compiler.compile(params, ctx, camera, { ...makeDefaultObs(), enableDust: false });
  expect(hidden[3]).toBe(0);
  // The compiler reuses its array; a build reads its input after an await.
  expect(on[3]).toBeCloseTo(.7);
  expect(vtSceneVolume(hidden, params.dust)).toEqual(on);
});
