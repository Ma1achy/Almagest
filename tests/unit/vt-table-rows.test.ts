// The shared table: a galaxy's rows stay where they are, whoever else is in the scene.
import { afterEach, expect, it, vi } from 'vitest';
import { GAS_PARAM_VEC4 } from '../../src/photometric/physics/dust/gas-maps';
import { findScenario } from './measured';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { FlowLibrary, FlowScene } from '../../src/photometric/volume/flow';
import { HII_TABLE_ROWS } from '../../src/photometric/volume/hii-gpu';
import { VT_FILL_COMP_FLOATS, VT_FILL_ROWS, vtFillData } from '../../src/photometric/volume/fill-tables';
import { VtHost } from '../../src/photometric/volume/host';
import { VT_EYE_ROWS, VT_FRAME_ROWS, VT_GAS_BLOCK_ROWS, VT_SHELL_ROWS, VT_SYSTEM_FLOATS, VT_SYSTEM_ROWS, VtPrimKind, VtSystemFloat } from '../../src/photometric/volume/layout';
import { VT_IDENTITY } from '../../src/photometric/volume/placement';
import { PN_TABLE_ROWS } from '../../src/photometric/volume/pn-gpu';
import { SHELLS_MAX } from '../../src/photometric/volume/remnants';
import { MAX_SYSTEMS, vtSceneVolume, type VtScene } from '../../src/photometric/volume/scene';
import { eyeRow, gasRow, HII_ROW, CELL_ROW, CELL_ROWS, PN_ROW, SHELL_ROW, systemRow, TABLE_ROWS } from '../../src/photometric/volume/table-rows';
import { madeUpGpu } from './made-up-gpu';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

it('gives every part its own rows, with none over', () => {
  const parts = [[0, VT_FRAME_ROWS], ...range(MAX_SYSTEMS).flatMap(i => [[systemRow(i), VT_SYSTEM_ROWS], [eyeRow(i), VT_EYE_ROWS], [gasRow(i), VT_GAS_BLOCK_ROWS]]),
    [HII_ROW, HII_TABLE_ROWS], [SHELL_ROW, VT_SHELL_ROWS * 2 * SHELLS_MAX], [PN_ROW, PN_TABLE_ROWS], [CELL_ROW, CELL_ROWS]].sort((a, b) => a[0]! - b[0]!);
  expect(parts.reduce((end, [first, n]) => { expect(first).toBe(end); return end + n!; }, 0)).toBe(TABLE_ROWS);
});

it('leaves the fill rows of a galaxy in place, too', () => {
  const one = (x: number) => ({ rows: new Float32Array(4 * VT_FILL_ROWS).fill(x), comps: new Float32Array(VT_FILL_COMP_FLOATS).fill(x) }), gas = (x: number) => new Float32Array(4 * GAS_PARAM_VEC4).fill(x);
  const a = vtFillData([one(1)], [gas(3)], MAX_SYSTEMS), b = vtFillData([one(1), one(2)], [gas(3), gas(4)], MAX_SYSTEMS), bits = (f: Float32Array) => new Uint32Array(f.buffer);
  expect(b.length).toBe(a.length);
  // The store's buffer has room for any scene.
  expect(vtFillData([], [], MAX_SYSTEMS).length).toBe(a.length);
  const mine = [...bits(a)].flatMap((x, i) => x ? [i] : []);
  expect(mine.length).toBeGreaterThan(4 * GAS_PARAM_VEC4); expect(mine.map(i => bits(b)[i])).toEqual(mine.map(i => bits(a)[i]));
});

it('leaves the rows of a galaxy in place when another joins it', async () => {
  const g = generateProceduralSplats(findScenario('milky_way')!.params);
  const build = async (centres: [number, number, number][]) => {
    const dev = madeUpGpu().device, flat = dev.createTexture({ size: [1, 1, 1], format: 'rgba16float', usage: 0 });
    const host = new VtHost(dev, flat, flat.createView(), dev.createSampler(), new FlowScene(new FlowLibrary(dev)));
    host.setScene({ key: `${centres.length}`, galaxies: centres.map(centre => ({ ctx: g.structureCtx, place: { ...VT_IDENTITY, centre } })),
      kpcPerUnit: 4.6, vol: vtSceneVolume(new Float32Array(256), .5), ism: { localIsm: 1, localBubble: 1 } });
    await host.whenBuilt();
    return (host as unknown as { scene: VtScene }).scene;
  };
  const one = await build([[0, 0, 0]]), two = await build([[0, 0, 0], [9, 2, 1]]);
  const at = (s: VtScene, i: number) => { const u = new Uint32Array(s.tree.systemBuffer().slice().buffer), o = VT_SYSTEM_FLOATS * i + VtSystemFloat.tables; return [u[o], u[o + 1]]; };
  expect(at(one, 0)).toEqual([systemRow(0), eyeRow(0)]); expect(at(two, 0)).toEqual(at(one, 0)); expect(at(two, 1)).toEqual([systemRow(1), eyeRow(1)]);
  const gas = (s: VtScene, i: number) => [...s.tables.subarray(4 * gasRow(i), 4 * (gasRow(i) + VT_GAS_BLOCK_ROWS))];
  expect(gas(one, 0).some(Boolean)).toBe(true); expect(gas(two, 0)).toEqual(gas(one, 0));
  const shells = (s: VtScene) => s.prims[0]!.filter(p => p.kind === VtPrimKind.SHELL).map(p => p.params![0]);
  expect(shells(one)[0]).toBe(SHELL_ROW); expect(shells(two)).toEqual(shells(one));
  expect([one.hii.firstRow, two.hii.firstRow]).toEqual([HII_ROW, HII_ROW]);
  // One rule for one and for several: the second galaxy, the same as the first, holds all that it has alone.
  const holds = (s: VtScene, i: number) => { const n: Record<number, number> = {}; for (const p of s.prims[i]!) n[p.kind] = (n[p.kind] ?? 0) + 1; return n; };
  expect(holds(one, 0)[VtPrimKind.CAVITY]).toBe(1); expect(holds(one, 0)[VtPrimKind.CLOUD]).toBeGreaterThan(0);
  expect([holds(two, 0), holds(two, 1)]).toEqual([holds(one, 0), holds(one, 0)]);
  const box = (s: VtScene, i: number) => { const f = new Float32Array(s.tree.systemBuffer().slice().buffer); return [...f.subarray(VT_SYSTEM_FLOATS * i + VtSystemFloat.aabbLo, VT_SYSTEM_FLOATS * i + VtSystemFloat.aabbLo + 3)]; };
  expect(box(two, 1)).toEqual(box(one, 0));
  for (const lo of [[1.6, 0, -.05], [3, -2, 0], [0, 0, 1]] as [number, number, number][]) expect(two.content[1]!.level(lo, .1)).toBe(one.content[0]!.level(lo, .1));
}, 60000);
