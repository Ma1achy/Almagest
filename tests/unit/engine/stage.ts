/** A scene with one ball on a world, a graphics device that only notes what it is told, and the host between them. */
import { AirBuffer } from '../../../src/engine/body/air-buffer';
import type { FumeNow } from '../../../src/engine/body/fume';
import { defaultCamera, type CameraState } from '../../../src/core/camera';
import { convertVector } from '../../../src/core/frames';
import { bodyFrame } from '../../../src/engine/body/frame';
import type { Bands } from '../../../src/core/bands';
import { systemFrames, twoSuns } from '../../../src/engine/body/scene';
import { flightFrames } from '../../../src/universe/scene-frames';
import type { Cell, Item, Made } from '../../../src/engine/kind';
import { Jobs, type Crew } from '../../../src/engine/jobs';
import { ItemHost } from '../../../src/engine/surface/host';
import { standing } from '../../../src/engine/stand';
import { Things } from '../../../src/engine/things';
import { KINDS } from '../../../src/kinds/index';
import { greyBall, template } from '../../../src/kinds/template/index';
import { place } from '../../body/poses';

for (const [name, flags] of Object.entries({ GPUBufferUsage: ['UNIFORM', 'COPY_DST', 'STORAGE', 'INDEX', 'COPY_SRC'], GPUTextureUsage: ['RENDER_ATTACHMENT', 'TEXTURE_BINDING', 'STORAGE_BINDING', 'COPY_DST'] })) { const had = (globalThis as any)[name]; if (!had || !had.COPY_DST) (globalThis as any)[name] = Object.fromEntries(flags.map((f, i) => [f, 1 << i])); }
export const BANDS: Bands = { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]], z: 0 }, K = 10;

/** Notes what is made and what is recorded. */
export function device() {
  const log: string[] = [], made: string[] = [], wrote = new Map<string, ArrayBufferView>(), thing = (d: any) => ({ label: d.label, size: d.size, width: d.size?.[0], height: d.size?.[1], destroy() {}, createView: () => ({}) });
  const pass = (kind: string) => (d: any) => { log.push(`${kind} ${d.label}`); return { setPipeline: (p: any) => log.push(`use ${p.label}`), setBindGroup() {}, setViewport() {}, setScissorRect() {}, setIndexBuffer() {}, draw: (...a: number[]) => log.push(`draw ${a}`), drawIndexed: (...a: number[]) => log.push(`indexed ${a}`), dispatchWorkgroups: (...a: number[]) => log.push(`run ${a}`), dispatchWorkgroupsIndirect: (b: GPUBuffer, at: number) => log.push(`indirect ${b.label} ${at}`), end() {} }; };
  const make = (d: any) => { made.push(d.label); return { ...thing(d), ...d }; }, late = async (d: any) => make(d);
  const dev = { queue: { writeBuffer(b: { label: string }, _at: number, data: ArrayBufferView) { wrote.set(b.label, data); }, writeTexture() {} }, createBuffer: make, createTexture: make, createBindGroup: () => ({}), createSampler: () => ({}), createBindGroupLayout: make, createPipelineLayout: () => ({}), createShaderModule: make, createRenderPipelineAsync: late, createComputePipelineAsync: late } as unknown as GPUDevice;
  return { dev, log, made, wrote, enc: { beginRenderPass: pass('see'), beginComputePass: pass('light'), clearBuffer() {} } as unknown as GPUCommandEncoder };
}
export function stage(dist: number, size: [number, number] = [640, 400]) {
  const scene = twoSuns(), frames = flightFrames(K, systemFrames(scene)), world = scene.spheres[2]!, ground = frames.solid![0]!.ground, up = [0.6, 0, 0.8] as const, R = world.radiusM + 100;
  const cell: Cell = { frame: ground.id, level: 0, at: [0, 0, 0] }, ball = (n: number, off = 0, r = 1): Item<any> => ({ n, place: { frame: ground.id, offset: [up[0] * R, off, up[2] * R], turn: standing(up, .4) }, data: greyBall(r) });
  const eyeG = [up[0] * R, -dist, up[2] * R] as [number, number, number], out = convertVector([0, 1, 0], ground, scene.frame), upS = convertVector([...up], ground, scene.frame), rel = convertVector(eyeG, ground, scene.frame), eye = rel.map((x, i) => x + world.position[i]!) as [number, number, number];
  const camera = { ...defaultCamera(size[0], size[1]), focalLength_mm: undefined, ...place(scene, K, eye, out as never, upS as never, 40) } as CameraState;
  const frame = bodyFrame(scene, camera, frames, BANDS);
  return { scene, frames, camera, frame, cell, ball, ground };
}
const own = { width: 640, height: 400, createView: () => ({}) };
export function host(s: ReturnType<typeof stage>, crew?: Crew) {
  const g = device(), things = new Things(), body = { scene: s.scene, frame: s.frame, light: { ...own }, through: { ...own }, dist: { ...own }, land: { mean: () => null }, gas: null, shaded: false, shade() {}, airy: (f: any) => { const row = f.order.findIndex((x: any) => x.air), b = f.order[row]; return { row, s: b, ground: [0, 1, 2].map(() => b?.albedo ?? 0) }; } } as any;
  // The spheres' own buffer of the air, by the class that writes the real one.
  let air: AirBuffer | null = null; const its = () => air ??= new AirBuffer(g.dev, 'air');
  body.mist = (rows: Float32Array<ArrayBuffer> | null) => { if (rows) its().mist(rows); return rows; }; body.fume = (now: FumeNow | null) => { if (now || air) its().lay(body.gas, now); };
  let calls = 0;
  const h = new ItemHost(g.dev, body, things, { kinds: KINDS, jobs: () => { calls++; return new Jobs(crew ?? { size: 1, run: async (_k, _j, d) => template.jobs!.fine!.run(d as never) as Made, stop() {} }); }, onReady: () => {}, leftOut: () => left });
  let left = false;
  return { ...g, h, things, body, crews: () => calls, leave: () => { left = true; }, write: (seconds?: number) => h.write(s.camera, s.frames, BANDS, 1e-9, seconds) };
}
export const later = () => new Promise(r => setTimeout(r, 5));
