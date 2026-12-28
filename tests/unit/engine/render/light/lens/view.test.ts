import { recording } from '../../gpu/recording';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { bentScene, LENS_PLACES } from '../../../../../../src/engine/render/light/lens/view/places';
import { BentLayer } from '../../../../../../src/engine/render/light/lens/view/layer.gpu';
import { viewCode, type SkyStars } from '../../../../../../src/engine/render/light/lens/view-rows';
import type { LensFrame } from '../../../../../../src/engine/simulate/worlds/frame';
import { fedHole } from '../../../../../../src/engine/simulate/worlds/scene';
import { skyStandIn } from '../../sky-stand-in';
import type { Bent } from '../../../../../../src/engine/simulate/light/lens/scene';

beforeAll(() => {
  for (const [k, v] of Object.entries({
    GPUBufferUsage: { UNIFORM: 64, COPY_DST: 8, STORAGE: 128 },
    GPUTextureUsage: { STORAGE_BINDING: 8, TEXTURE_BINDING: 4 },
    GPUBuffer: Made })) vi.stubGlobal(k, v);
});
class Made {}
const bands = { channels: [[[.63, 1]], [[.532, 1]], [[.465, 1]]] as [number, number][][], z: 0 };
function frameOf(scene: ReturnType<typeof bentScene>): LensFrame {
  const { eye, fwd, up } = scene.look!,
    n = (v: number[]) => v.map(x => x / Math.hypot(...v)),
    cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!],
    back = n(fwd.map(x => -x)),
    right = n(cross(back, up)),
    down = cross(back, right).map(x => x || 0),
    dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const view = (v: readonly number[]) => [dot(right, v), dot(down, v), dot(back, v)] as [number, number, number];
  return {
    order: scene.spheres,
    eyeKm: scene.spheres.map(s => view(s.position.map((x, i) => (x - eye[i]!) / 1e3))),
    width: 64,
    height: 40,
    focal: 40 / 2 / Math.tan(scene.look!.fov * Math.PI / 360),
    view };
}
const stars: SkyStars = {
  key: 'k',
  stars: () => ({ cells: new Uint32Array(256 * 128 + 1), stars: new Float32Array(8), count: 0 }),
  slide: () => ({ rows: new Float32Array(4 * (1 + 49 * 64)), tables: [] }) };
describe('the layer', () => {
  const kinds: Bent['kind'][] = ['path', 'cluster', 'flight', 'warp', 'fall'];
  for (const kind of kinds) it(kind, async () => {
    const bound: number[][] = [], wrote = new Map<unknown, ArrayBufferView>(); let passes = 0;
    const buffer = (d: { size: number }) => Object.assign(new Made(), { size: d.size, destroy() {} }), pipe = { getBindGroupLayout: () => ({}) };
    const device = recording<GPUDevice>({
      queue: { writeBuffer: (b: unknown, _: number, v: ArrayBufferView) => wrote.set(b, v) },
      createBuffer: buffer,
      createTexture: (d: { size: number[] }) => ({ width: d.size[0], height: d.size[1], createView: () => ({}), destroy() {} }),
      createShaderModule: () => ({}),
      createComputePipelineAsync: async () => pipe,
      createBindGroup: (d: { entries: { binding: number }[] }) => { bound.push(d.entries.map(e => e.binding).sort((a, b) => a - b)); return {}; } });
    const place = LENS_PLACES.find(p => p.bent.kind === kind)!,
      scene = bentScene(fedHole(), place.bent, 0n),
      f = frameOf(scene),
      layer = new BentLayer(device, () => {});
    layer.stars = stars;
    layer.sky = { code: skyStandIn, bindings: () => Array.from({ length: 5 }, () => recording<GPUTextureView>({})), stamp: () => 1, ask: () => {} };
    const enc = recording<GPUCommandEncoder>({ beginComputePass: () => ({ setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() { passes++; }, end() {} }) });
    layer.write(f, bands, scene); await vi.waitFor(() => expect(layer.waits).toBe(false)); layer.write(f, bands, scene); layer.write(f, bands, scene); layer.encode(enc);
    const named = [...new Set([...viewCode(kind, skyStandIn).matchAll(/^@group\(0\) @binding\((\d+)\)/gm)].map(m => Number(m[1])))].sort((a, b) => a - b);
    expect(bound[0]).toEqual(named.filter(b => b !== (kind === 'cluster' ? 3 : kind === 'warp' || kind === 'fall' ? 2 : -1)));
    expect(passes).toBe(1);
    layer.write(f, bands, scene); layer.encode(enc); expect(passes).toBe(1); layer.destroy();
  });
});
