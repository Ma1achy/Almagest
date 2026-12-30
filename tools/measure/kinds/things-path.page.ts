import { cross, scale, sub, unit, type Vector3 } from '../../../src/core/math/vec';
import { daylightAt } from '../../../src/makers/shared/light/sources/daylight';
import { FlatRows } from '../../../src/engine/render/debug-picture/rows';
import { FlatScene } from '../../../src/engine/render/debug-picture/scene';
import { FrameLight } from '../../../src/engine/render/debug-picture/light';
import type { FlatFrame } from '../../../src/engine/render/frame/hosts';
import { PictureMatter } from '../../../src/engine/render/matter/surface/binding.gpu';
import { visibleBands } from '../../../src/engine/render/matter/surface/answers';
import { SolidGather } from '../../../src/engine/render/things/gather';
import { openThings } from '../../../src/engine/render/things/host.gpu';
import { readCrowdCounts } from '../../../src/engine/render/crowds/inspect';
import { pageCrew } from '../../../src/session/workers/crew';
import { ItemIndex } from '../../../src/engine/run/things/items';
import type { AnyKind } from '../../../src/engine/run/things/kind';
import type { KindScene } from '../../../src/engine/run/things/scene';
import type { Item } from '../../../src/makers/shared/records/things';
import { drawnCode } from '../../../src/kinds/shared/registry/drawn';
import { sourceOfKind, WORLD_KINDS } from '../../../src/kinds/shared/registry/world';

const RADIUS_M = 6_371_000, GROUND = 'proof/earth/ground', SIDE = [480, 320] as const;
const ADDRESS = '10/273/448/247/0>8/12/3/0/17>A1/0/12/2048/2048';

const mirrored = ([x, y, z]: Vector3): Vector3 => [x, y, -z];

export interface Look { scene: string; of: string; distanceM: number; errorPx?: number; turn?: number; waitS?: number; scale?: number; bare?: boolean }
export interface Shown { png: string; cover: number; colour: number[]; counts: unknown; numbers: unknown; bytes: number; draws: number; meshes: number; jobs: unknown; faults: string[]; frames: number }

const loaded = import.meta.glob<Record<string, unknown>>('../../../src/kinds/*/*/scenes.ts');
async function scenes(kind: string): Promise<readonly KindScene[]> {
  const path = Object.keys(loaded).find(p => p.includes('/' + kind + '/'))!;
  return Object.values(await loaded[path]!()).find(Array.isArray) as readonly KindScene[];
}
const FOLDERS: Record<string, string> = { tree: 'tree', herb: 'herb', animal: 'animal', 'laid-building': 'masonry', fungi: 'fungi', fern: 'fern', 'far-wood': 'forest-canopy' };

export function placeOn(items: readonly Item<object, object>[], by: Vector3 = [0, 0, 0]): Item<object, object>[] {
  return items.map(item => {
    const [x, y, z] = item.place.offset;
    return { ...item, place: { ...item.place, frame: GROUND, offset: mirrored([x + by[0], y + by[1], RADIUS_M + z + by[2]]) } };
  });
}

let device: GPUDevice, host: Awaited<ReturnType<typeof openThings>>, matter: PictureMatter;
const light = new FrameLight();
const errors: string[] = [];
export async function open() {
  const adapter = (await navigator.gpu.requestAdapter())!, { limits } = adapter;
  device = await adapter.requestDevice({ requiredLimits: { maxBufferSize: Math.min(limits.maxBufferSize, 256 << 20), maxStorageBufferBindingSize: Math.min(limits.maxStorageBufferBindingSize, 256 << 20) } });
  device.addEventListener('uncapturederror', event => { errors.push((event as GPUUncapturedErrorEvent).error.message.slice(0, 600)); });
  matter = new PictureMatter(device);
  const sun: Vector3 = mirrored(scale(unit([-0.55, -0.6, 0.5]), 1.496e11));
  const lamp = { id: 'sun', positionM: sun, radiusM: 6.957e8 };
  const day = daylightAt(RADIUS_M, undefined, { lamps: [{ ...lamp, channels: visibleBands.channels.map((_, index) => ({ index, band: {} as never, weight: 1, fluxNmgy: 1 })) }], occluders: [] } as never);
  if (!day.ok) throw Error('No daylight');
  const angles = 33, air = new Float32Array(angles * 8 + 4);
  for (let i = 0; i < angles; i++) {
    const cosine = Math.max(0.03, (i / 32) ** 2), depth = [0.06, 0.11, 0.24].map(tau => Math.exp(-tau / cosine));
    air.set([...depth, 0.3, ...depth.map(t => 0.5 * (1 - t)), 0], 8 * i);
  }
  air.set([0.06, 0.11, 0.24].map(tau => 0.5 * (1 - Math.exp(-tau))), 8 * angles);
  const daylight = { ...day.value, scaleM: 8500, angles, lamps: day.value.lamps.map(l => ({ ...l, air })) };
  const face = { of: async () => ({ ok: true, value: { daylight: () => ({ ok: true, value: daylight }) } }) };
  host = await openThings({ device, active: true } as never, (async () => ({ ok: true, value: face })) as never, drawnCode);
}

const { jobs } = pageCrew(() => {});
const known = new Map<string, { gather: SolidGather; out: FlatScene; index: ItemIndex }>();
const groups = (id: string) => id.split('+');
async function stage(name: string, of: string) {
  let had = known.get(name + of);
  if (had) return had;
  const index = new ItemIndex();
  for (const [n, id] of groups(of).entries()) {
    const kind = WORLD_KINDS.find(k => k.id === id)! as AnyKind, list = await scenes(FOLDERS[id]!), [wanted, one] = groups(name)[n]!.split('#');
    const scene = list.find(s => s.name === wanted) ?? list[Number(wanted) || 0]!;
    const by: Vector3 = groups(of).length > 1 ? ([[-15, 6, 0], [-3, -14, 0], [17, 8, 0], [1, 14, 0]] as Vector3[])[n]! : [0, 0, 0];
    index.put({ frame: GROUND, level: 0, at: [0, 0, 0], layer: n }, kind, placeOn(one === undefined ? scene.items : [scene.items[Number(one)]!].map(item => ({ ...item, place: { ...item.place, offset: [0, 0, 0] } })), by));
  }
  had = { index, gather: new SolidGather(jobs, sourceOfKind), out: new FlatScene() };
  known.set(name + of, had);
  return had;
}

export async function look({ scene: name, of, distanceM, errorPx, turn = 0.245, waitS = 80, scale: over = 1, bare }: Look, toUpM = 3): Promise<Shown> {
  const { gather, out, index } = await stage(name, of), width = SIDE[0] * over, height = SIDE[1] * over;
  const to: Vector3 = [0, groups(of).length > 1 ? 10 : 0, RADIUS_M + toUpM], back = unit([Math.sin(turn), -Math.cos(turn), 0.12]), stands: Vector3 = [to[0] + back[0] * distanceM, to[1] + back[1] * distanceM, Math.max(RADIUS_M + 1.6, to[2] + back[2] * distanceM)];
  const away = unit(sub(stands, to)), right = unit(cross([0, 0, 1], away)), down = scale(cross(away, right), -1), eye = mirrored(stands);
  const camera = { mode: 'fly', width, height, fovYDeg: 40, flyPos: [0, 0, 0], flyQuat: [0, 0, 0, 1] };
  const focalPx = height / 2 / Math.tan(20 * Math.PI / 180);
  const now = { time: 0n, in: (id: string) => id === GROUND ? { eye, axes: [right, down, away].map(mirrored), metres: 1 } : null };
  const rows = new FlatRows(24, 1), at = rows.next(), high = eye.map(Math.fround);
  rows.floats.set([...high, 2 / width, ...eye.map((x, i) => x - high[i]!), -2 / height, ...mirrored(right), focalPx, ...mirrored(down), 1, ...mirrored(away), 0, 0, 1, 0, 0], at);
  const view = { rows, eye: () => eye };
  const frameOf = { id: GROUND, kind: 'body', parent: null, unitPc: 1, cellSize: 0 };
  out.spaces.length = 0; out.space(frameOf as never);
  if (!out.patches.count) out.triangle(0, [0, 0, 0], [0, 0, 0], [0, 0, 0], 0);
  const reading = { eye: { time: 0n }, faults: [] as string[], made: [{ level: 'ground', address: ADDRESS, ends: [3] }] };
  const texture = (format: GPUTextureFormat, usage: number) => device.createTexture({ size: [width, height], format, usage });
  const colour = texture(navigator.gpu.getPreferredCanvasFormat(), GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC), depth = texture('depth32float', GPUTextureUsage.RENDER_ATTACHMENT);
  const viewsBuffer = device.createBuffer({ size: 96, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(viewsBuffer, 0, rows.floats, 0, 24);
  let frames = 0, settled = 0, draws = 0;
  const pack = Math.ceil(width * 4 / 256) * 256, read = device.createBuffer({ size: pack * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  for (const until = performance.now() + 1000 * waitS; performance.now() < until && settled < 2; frames++) {
    if (bare) out.solidsOut.show(new Map(), { errorPx: 1, leastPx: 1.5 });
    else gather.show(out.solidsOut, { entries: index.all(), now: now as never, ahead: [], camera: { width, height }, focalPx, bands: visibleBands, errorPx });
    const edit = out.solidsOut.take();
    if (edit) out.solids.apply(edit);
    const material = matter.begin();
    const frame = { scene: out, reading, camera, points: { view, light }, material, views: viewsBuffer, frames: {}, force: true } as unknown as FlatFrame;
    const ready = host.prepare(frame);
    const encoder = device.createCommandEncoder();
    if (ready) host.beforePass?.(encoder, { ...frame, matterFor: pass => matter.forPass(pass) });
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view: colour.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }], depthStencilAttachment: { view: depth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    draws = (host as unknown as { draws: number }).draws;
    if (ready) host.draw({ ...frame, pass });
    pass.end();
    encoder.copyTextureToBuffer({ texture: colour }, { buffer: read, bytesPerRow: pack }, [width, height]);
    device.queue.submit([encoder.finish()]);
    host.submitted?.();
    await device.queue.onSubmittedWorkDone();
    settled = !gather.missing && !host.waiting && (ready || bare) ? settled + 1 : 0;
    await new Promise(go => setTimeout(go, gather.missing || host.waiting ? 250 : 0));
  }
  await read.mapAsync(GPUMapMode.READ);
  const bytes = new Uint8Array(read.getMappedRange()), canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d')!, image = context.createImageData(width, height);
  const red = navigator.gpu.getPreferredCanvasFormat() === 'rgba8unorm';
  let cover = 0; const sum = [0, 0, 0], linear = (x: number) => { const v = x / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const o = y * pack + 4 * x, p = 4 * (y * width + x), share = bytes[o + 3]! / 255,  rgb = red ? [bytes[o]!, bytes[o + 1]!, bytes[o + 2]!] : [bytes[o + 2]!, bytes[o + 1]!, bytes[o]!];
    if (share) { cover += share; rgb.forEach((v, i) => { sum[i]! += share * linear(v / share); }); }
    image.data.set([...rgb.map((v, i) => v + (1 - share) * [150, 170, 190][i]!), 255], p);
  }
  context.putImageData(image, 0, 0);
  read.unmap(); read.destroy(); colour.destroy(); depth.destroy(); viewsBuffer.destroy();
  return { png: canvas.toDataURL('image/png'), cover: cover / (width * height), colour: sum.map(v => v / Math.max(1, cover)), counts: readCrowdCounts(), numbers: { ...gather.numbers }, bytes: host.bytes, draws, meshes: out.solids.meshes.size, jobs: { made: jobs.count.made, failed: jobs.count.failed, asked: gather.missing, list: jobs.list().map(({ job, state }) => job + ' ' + state) }, faults: [...reading.faults, ...errors.splice(0)], frames };
}
Object.assign(globalThis, { thingsPath: { open, look } });
