// The picture must not depend on which bands were shown before it, nor on whether they came before the scene was built.
// On a made-up device that keeps account of everything a pass could read: whatever was shown first, the light on the
// dust and all the march reads of the bands are made from the same numbers. It draws nothing, and it calls VtHost
// itself: the keys by which DustVolume and the renderer keep a deposit, a layer or a table are not tested here. Only
// drawn pictures of the same bands after different ones test those.
import { afterEach, expect, it, vi } from 'vitest';
import { findScenario } from '../../src/photometric/presets';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { bandScattering, compileBandLut, displaySupplements, hydrogenLineFlux, nebularGroupLight } from '../../src/photometric/spectra';
import { makeDefaultObs } from '../../src/session/defaults';
import { GAS_PARAM_VEC4 } from '../../src/photometric/physics/dust/gas-maps';
import { DIR_BLOCKS, DIR_ROWS } from '../../src/photometric/volume/dust-ir';
import type { VtGasMaps } from '../../src/photometric/volume/gas';
import { sceneFrame } from '../../src/photometric/scene/frames';
import { placedFrame } from '../../src/photometric/volume/origin';
import { FlowLibrary, FlowScene } from '../../src/photometric/volume/flow';
import { VtHost, type GalaxyBands } from '../../src/photometric/volume/host';
import { VT_GAS_BLOCK_ROWS, VT_FRAME_ROWS, VT_SYSTEM_ROWS } from '../../src/photometric/volume/layout';
import { VT_IDENTITY } from '../../src/photometric/volume/placement';
import { starlightBudget, type Starlight } from '../../src/photometric/volume/starlight';
import type { ObsState } from '../../src/photometric/types';
import { madeUpGpu } from './made-up-gpu';

afterEach(() => { vi.restoreAllMocks(); });

const g = generateProceduralSplats(findScenario('milky_way')!.params), budget = starlightBudget(g.splats, g.count, 1);
const bands = (over: Partial<ObsState>): GalaxyBands => {
  const obs = { ...makeDefaultObs(), presentMode: 1, ...over } as ObsState, lut = compileBandLut(obs), { albedo, g } = bandScattering(obs);
  return { k: lut.kExt, albedo, g, hydrogenLine: hydrogenLineFlux(obs), tables: [lut.lut, ...displaySupplements(obs).map(l => l.lut)], nebula: [nebularGroupLight(obs)] };
};
const custom = (um: [number, number, number]) => bands({ surveyPreset: 'custom_lambda', bandWavelengthsUm: um });
const shown = { visible: custom([.65, .55, .45]), infrared: custom([2.2, 1.6, 1.2]), far: custom([250, 160, 70]), press: bands({ surveyPreset: 'phangs_jwst' }) };
type Name = keyof typeof shown;

/** Show these bands in turn; the scene arrives before the `built`-th of them. Returns what the march would read. */
async function show(order: Name[], built = 0) {
  const gpu = madeUpGpu(), dev = gpu.device;
  vi.spyOn(performance, 'now').mockImplementation(gpu.now);
  const flat = dev.createTexture({ size: [1, 1, 1], format: 'rgba16float', usage: 0 });
  const host = new VtHost(dev, flat, flat.createView(), dev.createSampler(), new FlowScene(new FlowLibrary(dev)));
  const own = host as unknown as { scene: unknown; tables: GPUBuffer; dustIr: GPUBuffer; starlight: Starlight };
  const vt = host.bindGroup();
  const peak = dev.createBuffer({ label: 'spectra', size: 1024, usage: 0 });
  const arrive = async () => {
    const params = new Float32Array(4 * GAS_PARAM_VEC4);
    const gas = { params: dev.createBuffer({ size: params.byteLength, usage: 0 }), maps: flat, layers: [{ params, clouds: new Float32Array(16) }] } as unknown as VtGasMaps;
    const light = (await own.starlight.fill([{ ctx: g.structureCtx, place: VT_IDENTITY }], undefined, gas, budget, [], () => false))!;
    const frame = sceneFrame(4.6);
    own.scene = { key: 'galaxy', light, bg: vt, frame, frames: [placedFrame(frame, VT_IDENTITY, 'scene/0')], tree: { roots: [0] }, content: [{}], gasMass: [1], kpcPerUnit: 4.6,
      // No star-forming regions of its own: their maps and light are not tested here.
      hii: { light: [], regions: [], prims: [], rows: new Float32Array(0), firstRow: 0, leaked: [] },
      eyeRow: VT_FRAME_ROWS + VT_SYSTEM_ROWS + VT_GAS_BLOCK_ROWS, bandsKey: '', tableKey: '' };
  };
  for (const [i, name] of order.entries()) {
    if (i === built) await arrive();
    const b = shown[name];
    // One deposit, as DustVolume.prepare and lightTable have it.
    dev.queue.writeBuffer(peak, 0, Float32Array.from({ length: 256 }, (_, j) => b.k[j % 3]! * (1 + j)));
    const enc = dev.createCommandEncoder();
    host.setLuts([b], name);
    // Rows of extra filters (blocks 1 to 4 of vt_dust_ir) stay behind when a picture without any follows, and must not count:
    // only the march for several filters reads them (light-layers.ts l_dust_ir), and the renderer runs that one only for a look
    // that has extra filters, whose setLuts writes every row it reads. Everything else reads block 0.
    if (b.tables.length === 1) dev.queue.writeBuffer(own.dustIr, 16 * DIR_ROWS, new Float32Array(4 * DIR_ROWS * (DIR_BLOCKS - 1)));
    host.writeFrame([b], 1, { fMs: .5, boost: 1 });
    host.selectIr(enc, 0);
    const p = enc.beginComputePass();
    host.lightFrame(p, peak, `${i}|${name}`, [-1.7, 0, .004]);
    p.end();
    dev.queue.submit([enc.finish()]);
  }
  return { eye: gpu.digest(host.eyeLight), tables: gpu.digest(own.tables), dust: gpu.digest(own.dustIr),
    passes: gpu.slices.filter(s => s.entry === 'to_bands' || s.entry === 'toward_eye').length };
}

it.each(['visible', 'far', 'press'] as Name[])('%s light is the same whatever was shown first', async (last) => {
  const plain = await show([last]);
  expect(plain.passes).toBe(2);
  const others = (Object.keys(shown) as Name[]).filter(n => n !== last);
  const orders: Name[][] = [...others.map(n => [n, last]), [...others, last], [...others].reverse().concat(last), [last, others[0]!, last]];
  for (const order of orders) for (const built of [0, order.length - 1]) {
    const seen = await show(order, built);
    expect({ order, built, ...seen, passes: 2 }).toEqual({ order, built, ...plain });
  }
});

it('sees a difference where there is one', async () => {
  expect(shown.press.tables.length).toBeGreaterThan(1);
  const [a, b] = [await show(['visible']), await show(['infrared'])];
  expect(a.eye).not.toEqual(b.eye);
  expect(a.tables).not.toBe(b.tables);
  expect(a.dust).not.toBe(b.dust);
});
