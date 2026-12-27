import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera, type CameraState } from '../../src/core/camera';
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../src/makers/galaxy/milky-way';
import { BodyPass } from '../../src/engine/body/pass';
import { livingScene } from '../../src/kinds/planet/living/example';
import { systemFrames } from '../../src/engine/body/scene';
import { flightFrames } from '../../src/universe/scene-frames';
import { place, unit } from '../body/poses';
import type { V3 } from '../../src/core/sunlight';
import { stopWork, supplyWorkers } from '../../src/engine/work';

afterEach(() => { stopWork(); vi.unstubAllGlobals(); });
/** A card whose shaders come when the test says so, by their label; the rest are never done. */
function card() {
  const waits = new Map<string, () => void>(), thing = (): object => ({ size: 0, width: 1, height: 1, destroy() {}, createView: () => ({}), getMappedRange: () => new ArrayBuffer(16), unmap() {}, getBindGroupLayout: () => ({}) });
  const device = new Proxy({}, { get: (_, k) => k === 'queue' ? { writeBuffer() {}, writeTexture() {}, submit() {}, onSubmittedWorkDone: async () => {} } : k === 'limits' ? { maxTextureArrayLayers: 256, maxTextureDimension2D: 8192, maxBufferSize: 2 ** 28, maxStorageBufferBindingSize: 2 ** 27 }
    : k === 'createComputePipelineAsync' || k === 'createRenderPipelineAsync' ? (d: { label?: string }) => new Promise(ok => waits.set(d.label ?? '', () => ok(thing()))) : k === 'features' ? new Set() : (d?: { size?: number }) => Object.assign(thing(), typeof d?.size === 'number' ? { size: d.size } : {}) }) as unknown as GPUDevice;
  return { device, waits, ready: async (label: string) => { expect([...waits.keys()]).toContain(label); waits.get(label)!(); for (let k = 0; k < 9; k++) await Promise.resolve(); } };
}
const asked: { url: string; data: Record<string, unknown> }[] = [];
function stage() {
  asked.length = 0;
  vi.stubGlobal('Worker', class { constructor(private readonly url: URL) {} postMessage(data: Record<string, unknown>) { asked.push({ url: String(this.url), data }); } terminate() {} });
  stopWork(); supplyWorkers(() => new Worker(new URL('../../src/kinds/worker.ts', import.meta.url)));
  for (const n of ['GPUBufferUsage', 'GPUTextureUsage', 'GPUShaderStage', 'GPUMapMode']) vi.stubGlobal(n, {});
  const scene = livingScene('wet'), ball = scene.spheres.find(s => s.planet)!, sun = scene.spheres.find(s => !s.planet)!, to = unit(sun.position.map((x, i) => x - ball.position[i]!) as V3), eye = ball.position.map((x, i) => x + 2 * ball.radiusM * to[i]!) as V3;
  const camera = Object.assign(defaultCamera(400, 240), place(scene, K, eye, to.map(x => -x) as V3, [0, 0, 1], 45)) as CameraState, frames = flightFrames(K, systemFrames(scene)), c = card(), pass = new BodyPass(c.device);
  pass.thingsIn = () => true; pass.sun = { depth: { createView: () => ({}) }, sampler: {} } as never;
  const draw = () => { pass.size(400, 240); pass.write(camera, frames, 1, 1, { channels: [[[.62, 1]], [[.55, 1]], [[.45, 1]]], z: 0 }); return (pass as unknown as { drawn: { part: { id: string } }[] }).drawn.map(l => l.part.id); };
  return { scene, pass, draw, ...c };
}
it('a living world is shown and asks for its map while the shaders of its parts are never done', async () => {
  const { scene, pass, ready, draw } = stage(); let shown = false; void pass.prepare(scene).then(() => { shown = true; });
  await Promise.resolve(); expect(shown).toBe(false);
  await ready('body trace'); await vi.waitFor(() => { expect(shown).toBe(true); }, 20000);
  pass.scene = scene; expect(draw()).toEqual([]); expect(pass.tracing).toBe(true);
  await vi.waitFor(() => { expect(asked.filter(a => a.data.source === 'planet' && a.data.job === 'globe')).toHaveLength(1); });
}, 60000);
it('it goes over to its own trace, and to the whole one, each when that stands, and never back', async () => {
  const { scene, pass, ready, draw, waits } = stage(); void pass.prepare(scene); await ready('body trace'); pass.scene = scene; draw();
  const whole = [...waits.keys()].find(k => k.startsWith('body trace, living+'))!; expect(whole).toContain('thingsun');
  let done = false; void pass.whole().then(() => { done = true; });
  await ready('body trace, living'); expect(draw()).toEqual(['living']); expect(pass.tracing).toBe(true); expect(done).toBe(false);
  expect(draw()).toEqual(['living']);
  await ready(whole); const all = draw(); expect(all).toContain('living'); expect(all).toContain('thingsun'); expect(pass.tracing).toBe(false); await vi.waitFor(() => { expect(done).toBe(true); });
}, 60000);
