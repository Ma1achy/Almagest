// The layer of the small world against a graphics card that only listens: every stage of every thing is asked for, made, handed over and told to the shaders without a fault.
import { describe, expect, it } from 'vitest';
import { defaultCamera, type CameraState } from '../../../src/core/camera';
import { Jobs, type Crew } from '../../../src/engine/jobs';
import { bodyFrame } from '../../../src/engine/body/frame';
import { SandRows, SmallLayer, SmallRows } from '../../../src/engine/body/small';
import { systemFrames } from '../../../src/engine/body/scene';
import { MILKY_WAY_KPC_PER_UNIT } from '../../../src/makers/galaxy/milky-way';
import { flightFrames } from '../../../src/universe/scene-frames';
import { EYE_WAVELENGTHS_UM } from '../../../src/makers/galaxy/physics/cones';
import { inIce } from '../../../src/kinds/small/bacterium';
import { LADDERS } from '../../../src/kinds/small/ladder';
import { plastid } from '../../../src/kinds/small/leaf';
import { makePage, smallWork, windowOf } from '../../../src/kinds/small/pages';
import { pond } from '../../../src/kinds/small/pond';
import { cameraAt, halfOf } from '../../../src/kinds/small/scene-view';
import { smallScene } from '../../../src/session/small-world';
import { SMALL_SCENES } from '../../../src/kinds/small/scene-list';
import { frameOf } from '../../../src/kinds/small/scene-frame';
import { poseAt } from '../../../src/kinds/small/way';

Object.assign(globalThis, { GPUTextureUsage: { STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16, TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1 }, GPUBufferUsage: { UNIFORM: 64, COPY_DST: 8, STORAGE: 128 } });
interface Buf { label: string; size: number; last?: Float32Array }
function card() {
  const drawn: string[] = [], bufs: Buf[] = [], pass = () => ({ setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() {}, end() {} });
  const device = { queue: { writeBuffer: (b: Buf, _: number, d: ArrayBufferView<ArrayBuffer>) => { expect(d.byteLength, b.label).toBeLessThanOrEqual(b.size); b.last = new Float32Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)); }, writeTexture() {} }, createBuffer: (d: Buf) => { const b = { ...d, destroy() {} }; bufs.push(b); return b; }, createTexture: () => ({ createView: () => ({}), destroy() {} }), createShaderModule: () => ({}), createComputePipelineAsync: async (d: { label: string }) => { drawn.push(d.label); return { getBindGroupLayout: () => ({}) }; }, createBindGroup: () => ({}), createSampler: () => ({}), createRenderPipelineAsync: async (d: { label: string }) => { drawn.push(d.label); return { getBindGroupLayout: () => ({}) }; } };
  return { device: device as unknown as GPUDevice, bufs, drawn, enc: { clearBuffer() {}, beginComputePass: pass, beginRenderPass: () => ({ ...pass(), draw() {} }) } as unknown as GPUCommandEncoder };
}
/** Does each job on the spot, pages much smaller than asked: their numbers are proven elsewhere. */
function hand(): { jobs: Jobs; asked: Set<string> } {
  const asked = new Set<string>();
  const crew = { size: 4, run: async (_: string, job: string, data: { stage?: string; w: number; h: number }) => { asked.add(data.stage ?? job); if (job === 'page') { const { tone } = makePage({ ...data, w: 16, h: 12 } as never); return { rgba: new Uint8Array(4 * data.w * data.h), tone }; } return (smallWork.jobs[job as 'bed'].run as (d: unknown) => object)(data); } };
  return { asked, jobs: new Jobs(crew as unknown as Crew, (t, e) => { throw new Error(`${t} ${String(e)}`); }) };
}
describe('the layer of the small world', () => {
  it.each(SMALL_SCENES.filter(s => s.id !== 'inside-a-cell').map(s => [s.id, s] as const))('%s, from its widest view to its last', async (_, S) => {
    const scene = smallScene(S); for (const b of scene.spheres) { delete b.land; delete b.planet; delete b.air; }
    const frames = flightFrames(MILKY_WAY_KPC_PER_UNIT, systemFrames(scene)), W = 320, H = 240, fov = S.fov, c = card(), { jobs, asked } = hand(), layer = new SmallLayer(c.device, () => {}, () => jobs), l = LADDERS[S.thing], bands = { channels: EYE_WAVELENGTHS_UM.map(u => [[u, 1] as [number, number]]), z: 0 };
    const at = (field: number): CameraState => Object.assign(defaultCamera(W, H), cameraAt(poseAt(l, field, halfOf(W, H, fov)), frameOf(scene, frames, scene.small![0]!), frames), { width: W, height: H, fovYDeg: fov, focalLength_mm: undefined });
    for (let i = 0; i <= 12; i++) {
      const camera = at(S.field * (l.least * 1.2 / S.field) ** (i / 12)), f = bodyFrame(scene, camera, frames, bands); for (let k = 0; k < 6; k++) { layer.write(f, bands, scene, { camera, frames, seconds: Infinity }); layer.encode(c.enc); await new Promise(r => setTimeout(r, 0)); }
      // Something is shown at every width, and all of its numbers are numbers.
      const told = c.bufs.find(b => b.label === 'small world')!.last!; expect(told.every(Number.isFinite)).toBe(true); expect(told[3]! + told[SmallRows.at.red * 4 + 3]!, `${i}`).toBeGreaterThan(0);
    }
    for (const s of l.stages) expect([...asked], s.id).toContain(s.live ? { bed: 'bed', cell: 'seats', hide: 'hide' }[s.id]! : s.id);
    if (S.thing === 'pond' || S.thing === 'sea') { expect([...asked]).toContain('swarm'); expect(c.drawn).toContain('swarm, shown'); expect(c.bufs.filter(b => b.label === 'swarm, all').at(-1)!.last!.every(Number.isFinite)).toBe(true); }
    if (l.stages[0]!.id === 'hide') expect(c.bufs.find(b => b.label === 'hide, view')!.last!.every(Number.isFinite)).toBe(true);
    if (S.thing === 'sand') { const v = c.bufs.find(b => b.label === 'sand, view')!.last!; expect(v.length).toBe(4 * SandRows.rows); expect(v.every(Number.isFinite)).toBe(true); }
    layer.destroy();
  }, 240000);
  it('gives every maker its own window and nothing else', () => {
    const same = (stage: string, thing: 'leaf' | 'pond', field: number, make: (w: ReturnType<typeof windowOf>) => { a: Float64Array }) => { const p = { thing, stage, x: 0, y: 0, turn: 0, field, w: 24, h: 18 }, a = make(windowOf(p)).a, b = makePage(p).rgba; for (let i = 0; i < 24 * 18; i++) for (let k = 0; k < 3; k++) expect(Math.abs(Math.min(Math.max(a[3 * i + k]!, 0), 1) * 255 - b[4 * i + k]!)).toBeLessThanOrEqual(1); };
    same('pond', 'pond', 1e-4, w => pond(w, 'dark', true)); same('plastid', 'leaf', 3e-6, w => plastid(w)); same('ice', 'pond', 1e-6, w => inIce(w));
  });
});
