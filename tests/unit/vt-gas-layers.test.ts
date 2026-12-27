// Gas maps are made one galaxy at a time, each whole and only in its own layers.
import { expect, it, vi } from 'vitest';
import { findScenario } from '../../src/makers/galaxy/presets';
import { GAS_PARAM_VEC4 } from '../../src/makers/galaxy/physics/dust/gas-maps';
import { buildGalaxyStructureContext, type GalaxyStructureContext } from '../../src/makers/galaxy/subsystems/galaxy-field';
import { VtGasMaps } from '../../src/engine/volume/gas';
import { gasLayerInputs } from '../../src/engine/volume/gas-inputs';
import { buildScene } from '../../src/engine/volume/scene-build';
import { VT_IDENTITY } from '../../src/makers/galaxy/scene/placement';
import type { VtBuilt } from '../../src/engine/volume/scene';
import type { VtSystemDesc } from '../../src/engine/volume/tree';
import { VtStore } from '../../src/engine/volume/store';
import type { Starlight } from '../../src/engine/volume/starlight';
import { withFrame } from '../../src/makers/galaxy/procedural';
import { madeUpGpu } from './made-up-gpu';

const N = 64, BOUNDS = 32 * 1024, PARAMS = 16 * GAS_PARAM_VEC4;

it('uses the catalogue worker’s gas rows only at the resolution they were prepared for', async () => {
  const { device } = madeUpGpu(), store = new VtStore(device, { dustSlots: 8 });
  const ctx = buildGalaxyStructureContext(findScenario('milky_way')!.params, true);
  const inputs = gasLayerInputs(ctx, N);
  const catalogue = { splats: new Float32Array(0), count: 0, gasLayers: [inputs] };
  for (const gasMapPx of [N, 2 * N]) {
    const fill = vi.fn(async (_galaxies: unknown, _catalogue: unknown, gas: VtGasMaps) => {
      const layer = gas.layers[0]!;
      expect(gas.maps.width).toBe(gasMapPx);
      if (gasMapPx === N) expect(layer.midplane).toBe(inputs.midplane);
      else expect(layer.midplane).toEqual(gasLayerInputs(ctx, gasMapPx).midplane);
      return null;
    });
    await buildScene(device, store, { fill } as unknown as Starlight, {
      key: String(gasMapPx), galaxies: [{ ctx, place: VT_IDENTITY }], catalogue, gasMapPx,
      kpcPerUnit: ctx.gas!.tables.kpcPerUnit, vol: new Float32Array(256), ism: {},
    }, () => false, () => true, () => {});
    expect(fill).toHaveBeenCalledOnce();
  }
  store.destroy();
});

it('writes one galaxy\'s maps, parameters and bounds, and nothing of its neighbour\'s', async () => {
  const { device } = madeUpGpu(), views: GPUTextureViewDescriptor[] = [], parts: { label?: string; at: number; size: number }[] = [];
  const watched = new Proxy(device, { get: (t, k) => {
    if (k === 'createTexture') return (d: GPUTextureDescriptor) => { const x = t.createTexture(d); if (d.label !== 'vt gas maps') return x; const make = x.createView.bind(x); return Object.assign(x, { createView: (v: GPUTextureViewDescriptor) => { views.push(v); return make(v); } }); };
    if (k === 'createBuffer') return (d: GPUBufferDescriptor) => Object.assign(t.createBuffer(d), { label: d.label });
    if (k === 'createBindGroup') return (d: GPUBindGroupDescriptor) => { for (const { resource: r } of d.entries as { resource: { buffer?: GPUBuffer; offset?: number; size?: number } }[]) if (r.buffer?.label?.startsWith('vt gas')) parts.push({ label: r.buffer.label, at: r.offset ?? 0, size: r.size ?? r.buffer.size }); return t.createBindGroup(d); };
    if (k === 'queue') return { ...t.queue, writeBuffer: (b: GPUBuffer, at: number, data: Float32Array<ArrayBuffer>) => { if (b.label?.startsWith('vt gas')) parts.push({ label: b.label, at, size: data.byteLength }); t.queue.writeBuffer(b, at, data); } };
    return Reflect.get(t, k) as unknown;
  } });
  const ctx = buildGalaxyStructureContext(findScenario('milky_way')!.params, true), one = { gas: ctx.gas!, ctx };
  const maps = await VtGasMaps.build(watched, [one, one], N), levels = Math.log2(N) + 1;
  for (const layer of [1, 0]) {
    const other = maps.layers[1 - layer]; views.length = parts.length = 0;
    await maps.put(layer, one);
    // Both maps at every level, and nothing beside them.
    const seen = new Set(views.filter(v => v.dimension === '2d').map(v => `${v.baseArrayLayer}/${v.baseMipLevel}`));
    expect(seen.size).toBe(2 * levels);
    for (const v of views) { expect(v.baseArrayLayer).toBeGreaterThanOrEqual(2 * layer); expect(v.baseArrayLayer! + v.arrayLayerCount!).toBeLessThanOrEqual(2 * layer + 2); }
    expect(parts).toContainEqual({ label: 'vt gas bounds', at: layer * BOUNDS, size: BOUNDS });
    expect(parts).toContainEqual({ label: 'vt gas params', at: layer * PARAMS, size: PARAMS });
    expect(parts).toHaveLength(2);
    expect(maps.layers[1 - layer]).toBe(other);
  }
});

it('has no scene, and so no maps without a galaxy that somebody could read, where nothing has gas', async () => {
  const { device } = madeUpGpu(), store = new VtStore(device, { dustSlots: 8 }), made = vi.spyOn(device, 'createTexture'), bare = { ...buildGalaxyStructureContext(findScenario('milky_way')!.params, true), gas: null };
  const scene = (ctx: GalaxyStructureContext) => buildScene(device, store, { fill: async () => null } as unknown as Starlight, { key: 'a', galaxies: [{ ctx, place: VT_IDENTITY }], kpcPerUnit: 4.6, vol: new Float32Array(256), ism: {} }, () => false, () => true, () => {});
  expect(await scene(bare)).toBeNull(); expect(made).not.toHaveBeenCalled();
  // A gasless galaxy as the engine hands it over has a trace of gas, and a layer of its own.
  await scene(withFrame(bare));
  expect(made.mock.calls.map(([d]) => d).find(d => d.label === 'vt gas maps')!.size).toEqual([512, 512, 2]);
}, 60000);

/** Every copy between textures and buffers of the gas maps, and every cell written, by layer. */
function watch(device: GPUDevice) {
  const copies: string[] = [], made: number[] = [], owner = new Map<unknown, string>();
  const seen = new Proxy(device, { get: (t, k) => {
    if (k === 'createTexture') return (d: GPUTextureDescriptor) => { const x = t.createTexture(d); if (d.label !== 'vt gas maps') return x; owner.set(x, `maps of ${(d.size as number[])[2]}`); const make = x.createView.bind(x); return Object.assign(x, { depthOrArrayLayers: (d.size as number[])[2], createView: (v: GPUTextureViewDescriptor) => { if (v.dimension === '2d') made.push(v.baseArrayLayer!); return make(v); } }); };
    if (k === 'createCommandEncoder') return (d: GPUCommandEncoderDescriptor) => { const e = t.createCommandEncoder(d), copy = e.copyTextureToTexture.bind(e); return Object.assign(e, { copyTextureToTexture: (a: GPUTexelCopyTextureInfo, b: GPUTexelCopyTextureInfo, size: number[]) => { copies.push(`${owner.get(a.texture)} -> ${owner.get(b.texture)} level ${a.mipLevel} layer ${(a.origin as number[])[2]} -> ${(b.origin as number[])[2]} size ${size}`); copy(a, b, size); } }); };
    return Reflect.get(t, k) as unknown;
  } });
  return { seen, copies, made };
}

it('keeps a galaxy that stays in its layer, copied and not made again, whatever its number in the list', async () => {
  const { device } = madeUpGpu(), { seen, copies, made } = watch(device), ctx = buildGalaxyStructureContext(findScenario('milky_way')!.params, true), one = { gas: ctx.gas!, ctx };
  const three = await VtGasMaps.build(seen, [one, one, one], N), kept = three.layers[2]; made.length = 0;
  // Galaxies 0 and 1 go; 2 stays; a new one comes and takes layer 0: in the list it is number 1 now, and the one that stays number 0.
  const next = await VtGasMaps.build(seen, [{ ...one, layer: 0 }], N, true, { maps: three, layers: [{ from: 2, to: 2 }] });
  expect(next.layers[2]).toBe(kept); expect(next.layers[1]).toBeUndefined(); expect(new Set(made)).toEqual(new Set([0, 1]));
  expect(copies).toEqual(Array.from({ length: Math.log2(N) + 1 }, (_, l) => `maps of 6 -> maps of 6 level ${l} layer 4 -> 4 size ${N >> l},${N >> l},2`));
  await expect(VtGasMaps.build(seen, [{ ...one, layer: 2 }], N, true, { maps: three, layers: [{ from: 2, to: 2 }] })).rejects.toThrow('two galaxies in one layer');
});

it('says what the maps take up', async () => {
  const { device } = madeUpGpu(), { seen } = watch(device), ctx = buildGalaxyStructureContext(findScenario('milky_way')!.params, true), one = { gas: ctx.gas!, ctx };
  const a = (await VtGasMaps.build(seen, [one], 512)).bytes(), b = (await VtGasMaps.build(seen, [one, one, one], 512)).bytes();
  expect(b).toBe(3 * a); expect(a).toBe(2 * 8 * (4 * 512 ** 2 - 1) / 3 + PARAMS + BOUNDS);
});

it('gives back what a scene borrowed when another is shown, and leaves it whole when the other is refused', () => {
  const { device } = madeUpGpu(), store = new VtStore(device, { dustSlots: 8 }), desc = { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0], aabbLo: [-2, -2, -1], aabbHi: [2, 2, 1], rootLevel: 0, maxLevel: 4, kpcPerUnit: 1, tableRow: 0, eyeRow: 0 } as VtSystemDesc;
  const scene = (d = desc) => ({ gas: { destroy: vi.fn() }, maxLevel: 4, systems: [{ desc: d, hang: vi.fn() }] }) as unknown as VtBuilt & { gas: { destroy: ReturnType<typeof vi.fn> }; systems: { hang: ReturnType<typeof vi.fn> }[] }, a = scene(), b = scene();
  const shown = store.show(a)!; expect(shown).toBe(a); expect(shown.tree).toBe(store.tree); expect(a.systems[0]!.hang).toHaveBeenCalledWith(store.tree, 0);
  store.pool.alloc('dust', false); const tree = store.tree;
  // A box that is not sound: nothing has changed.
  expect(() => store.show(scene({ ...desc, aabbHi: [NaN, 2, 1] }))).toThrow(RangeError);
  expect([store.tree, store.gas, store.pool.bytes().dustUsed]).toEqual([tree, a.gas, 1]); expect(a.gas.destroy).not.toHaveBeenCalled();
  store.show(b); expect(a.gas.destroy).toHaveBeenCalledOnce(); expect(store.tree).not.toBe(tree); expect(store.pool.bytes().dustUsed).toBe(0);
  store.show(null); expect(b.gas.destroy).toHaveBeenCalledOnce(); expect([store.tree, store.res, store.gas]).toEqual([null, null, null]); store.destroy(); expect(b.gas.destroy).toHaveBeenCalledOnce();
});
