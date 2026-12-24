import { expect, it, vi } from 'vitest';
import { freeRetired } from '../../src/photometric/gpu/retired';
import { VtHost } from '../../src/photometric/volume/host';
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
    scene: null, emptyKey: '', building: '', fills: 0,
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
  expect(log).toEqual(['commit new', 'destroy old']);
  expect(host.sceneKey).toBe('new');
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
  const host = Object.assign(Object.create(VtHost.prototype), { prims: buffer(96), nodes: buffer(1), flowsAt: '', flows: { version: '', prims: [] },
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
