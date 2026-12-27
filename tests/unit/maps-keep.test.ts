// Shells and planetary nebulae of a galaxy that stays when the scene changes keep their maps.
import { afterEach, expect, it, vi } from 'vitest';
import { findScenario } from '../../src/makers/galaxy/presets';
import { generateProceduralSplats } from '../../src/makers/galaxy/procedural';
import { PN_FLOATS } from '../../src/makers/galaxy/physics/planetary/population';
import { PnRows, ShellRows, VT_SHELL_ROWS } from '../../src/engine/volume/layout';
import { VtPn } from '../../src/kinds/nebula/pn-gpu';
import type { PnGalaxy } from '../../src/engine/volume/pn-galaxy';
import { shellScene, VtShells } from '../../src/kinds/remnant/maps.gpu';
import type { ShellScene } from '../../src/kinds/remnant/shell-scene';
import type { VtTiles } from '../../src/engine/volume/tiles';
import { madeUpGpu } from './made-up-gpu';

afterEach(() => { vi.unstubAllGlobals(); });

it('keeps the maps of shells, and what the card measured of them, wherever their rows go', async () => {
  const g = (seed: number) => generateProceduralSplats({ ...findScenario('milky_way')!.params, seed }, { obRootDonorSceneRevision: 'remnants' }).structureCtx, a = g(101), b = g(202), FIRST = 10, group = { entries: [] } as unknown as GPUBindGroup;
  const { device } = madeUpGpu(), shells = new VtShells(device, {} as GPUBindGroupLayout), size = 16 * (FIRST + VT_SHELL_ROWS * (a.remnants!.shells.length + b.remnants!.shells.length)), tables = device.createBuffer({ label: 'tables', size, usage: 0 });
  await shells.ready;
  const f32 = () => new Float32Array((tables as unknown as { thing: { bytes: Uint8Array<ArrayBuffer> } }).thing.bytes.buffer), at = (i: number) => 4 * (FIRST + VT_SHELL_ROWS * i);
  const put = (s: ShellScene) => () => { device.queue.writeBuffer(tables, 0, new Float32Array(size / 4)); device.queue.writeBuffer(tables, 16 * FIRST, s.rows as Float32Array<ArrayBuffer>); };
  const enc = Object.assign(device.createCommandEncoder(), { copyBufferToTexture() {} }), look = (eye: [number, number, number]) => ({ eye, ahead: [1, 0, 0] as [number, number, number], half: 3.2 });
  const one = shellScene([a], FIRST); shells.setScene(one, tables, put(one));
  // Beside one of them, looking everywhere.
  const c = one.shells[0]!.s.centre, sun = look([c[0] - .002, c[1], c[2]]);
  for (let i = 0; i < 200; i++) { shells.encode(enc, group, tables, [sun], 1e-3); if (!shells.waiting) break; }
  const held = new Map(one.shells.flatMap((p, i) => p.slot ? [[p.s.id, { slot: p.slot, i }] as const] : []));
  expect(held.size).toBeGreaterThan(0);
  for (const { i } of held.values()) { f32().set([100 + i, 50 + i, 200 + i, 7], at(i) + ShellRows.float('radii')); f32()[at(i) + ShellRows.float('size', 'strands')] = 20 + i; }

  const two = shellScene([b, a], FIRST); shells.setScene(two, tables, put(two), [undefined, 0]);
  expect(two.shells.filter(p => p.slot).length).toBe(held.size);
  two.shells.forEach((p, k) => {
    if (!p.slot) return;
    const was = held.get(p.s.id)!, t = f32(), o = at(k);
    expect(p.system).toBe(1); expect(p.slot).toBe(was.slot); expect(p.slot.shell).toBe(p);
    expect([...t.subarray(o + ShellRows.float('radii'), o + ShellRows.float('radii') + 4)]).toEqual([100 + was.i, 50 + was.i, 200 + was.i, 7]);
    expect(t[o + ShellRows.float('size', 'strands')]).toBe(20 + was.i); expect(t[o + ShellRows.float('size', 'light')]).toBe(p.slot.n);
  });
  expect(shells.encode(enc, group, tables, [look([90, 0, 0]), sun], 1e-3).built).toBe(0);

  const other = shellScene([a], FIRST); shells.setScene(other, tables, put(other), [undefined]);
  expect(other.shells.filter(p => p.slot)).toEqual([]);
}, 90000);

it('keeps the maps of nebulae, and brings one that is still being made to the galaxy it was made for', () => {
  let worker!: { onmessage: (e: unknown) => void }; const jobs: { job: number; id: number; n: number; m: number }[] = [], writes = new Map<number, number[]>();
  vi.stubGlobal('Worker', class { constructor() { worker = this as never; } postMessage(j: (typeof jobs)[number]) { jobs.push(j); } });
  const device = { queue: { writeTexture() {}, writeBuffer: (_: unknown, at: number, d: Float32Array) => writes.set(at / 16, [...d.slice(0, 4)]) } } as unknown as GPUDevice, data = new Float32Array(PN_FLOATS); data.set([0, 0, 0, .3, 1, 1, 1, 1]);
  const pn = new VtPn(device, { texture: {}, room() {} } as unknown as VtTiles), g: PnGalaxy = { count: 1, data, ids: Uint32Array.of(3), bulge: new Uint8Array(1), pc: 1000, unit: [1, 1, 1] }, far: PnGalaxy = { ...g, data: data.slice() };
  const near: [number, number, number] = [0, 0, .3 / 1000 / (.002 * 2.5)], away: [number, number, number] = [0, 0, 50], MAP = Math.floor(PnRows.float('map') / 4);
  const answer = () => { const j = jobs.pop()!; worker.onmessage({ data: { ...j, rOutPc: .5, rmsPc: .2, texels: new Uint16Array(0), coarse: new Uint16Array(0) } }); };
  const see = (eyes: [number, number, number][]) => { pn.choose(null!, eyes, .002); pn.maps(null!, eyes, .002); };
  pn.setScene([g], 100); see([near]); expect(jobs).toHaveLength(1);
  // The scene changes before the map has come: it is number 1 now, and is not asked for again.
  pn.setScene([far, g], 100, [undefined, 0]); see([away, near]); expect(jobs).toHaveLength(1); expect(pn.pending).toBe(1);
  answer(); expect(pn.pending).toBe(0);
  const drawn = [...writes].filter(([row, v]) => (row - 100) % PnRows.rows === MAP && v[2] === 96); expect(drawn).toHaveLength(1);
  // Back to the one alone: the map is there at once.
  pn.setScene([g], 100, [1]); writes.clear(); see([near]); expect(jobs).toHaveLength(0); expect(writes.get(100 + MAP)?.[2]).toBe(96);
  // Another galaxy in its place gets a map of its own.
  pn.setScene([far], 100, [undefined]); see([near]); expect(jobs).toHaveLength(1);
});
