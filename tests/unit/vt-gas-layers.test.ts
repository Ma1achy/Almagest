// Gas maps are made one galaxy at a time, each whole and only in its own layers.
import { expect, it, vi } from 'vitest';
import { findScenario } from '../../src/photometric/presets';
import { GAS_PARAM_VEC4 } from '../../src/photometric/physics/dust/gas-maps';
import { buildGalaxyStructureContext, type GalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { VtGasMaps } from '../../src/photometric/volume/gas';
import { buildScene } from '../../src/photometric/volume/scene-build';
import { VT_IDENTITY } from '../../src/photometric/volume/placement';
import { VtStore } from '../../src/photometric/volume/store';
import type { Starlight } from '../../src/photometric/volume/starlight';
import { withFrame } from '../../src/photometric/procedural';
import { madeUpGpu } from './made-up-gpu';

const N = 64, BOUNDS = 32 * 1024, PARAMS = 16 * GAS_PARAM_VEC4;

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
