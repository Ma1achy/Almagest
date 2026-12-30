import { attempt, attemptAsync, failed, succeeded, unhandled, type Result } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import { scale, sub, type Vector3 } from '../../../core/math/vec';
import type { Daylight } from '../../../makers/shared/light/sources/daylight';
import type { AnswerFault, Take } from '../../../universe/address/faces';
import { sayFault } from '../../../universe/address/faces';
import { placeKey, placeParts, type PlaceKey } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import { cameraFocalPx } from '../camera/flight/state';
import { attachCrowdReader } from '../crowds/inspect';
import { packPlaced, type PackedCrowd } from '../crowds/pack';
import { openCrowdPipeline, type CrowdPipeline } from '../crowds/pipeline.gpu';
import { ALL_CROWD_SWITCHES, INDIRECT_WORDS, NO_PARENT_CELL, type CrowdFault, type CrowdPlan } from '../crowds/types';
import { NEAR_M } from '../debug-picture/view';
import type { FlatFrame, Host } from '../frame/hosts';
import type { Lease } from '../gpu/context.gpu';
import { lightAtBody } from '../matter/surface/answers';
import { packSunlight } from '../matter/surface/sunlight';
import { attachMemoryReader } from '../memory/inspect';
import type { StoreFault } from '../memory/types';
import { ProgramPipes, SAMPLES, type DrawnCode } from './pipes.gpu';
import { HALF_M, SHADE_FLOATS, SQUARE_NEAR_M, TEXELS, shadeWords, squareFocalPx, squareView, sunSquares, type SunSquares } from './shade';
import { ThingStore, type LaidForms } from './store.gpu';

type Fault = StoreFault | CrowdFault | AnswerFault;
const SWITCHES = { ...ALL_CROWD_SWITCHES, occlusionCull: false, parentGrowth: false };
const SHADE_LEAST_PX = 0.75, SHADE_ERROR_PX = 0.5;
const STRIDE = 256;

function say(fault: Fault): string {
  switch (fault.kind) {
    case 'budget-exceeded': return `No room for ${fault.requestedBytes} bytes of ${fault.key.slice(0, 60)}. Its coarser form stands`;
    case 'invalid-request': case 'invalid-crowd': return fault.says;
    case 'device-limit': case 'crowd-limit': return `Fit placed things in ${fault.limitBytes} bytes`;
    case 'device-fault': case 'crowd-device': return `${fault.label}. ${String(fault.cause)}`;
    case 'not-found': return `The store has lost ${fault.key.slice(0, 60)}`;
    case 'circle': case 'not-in-yet': case 'not-loaded': case 'nothing-there': case 'off': case 'outside-law': case 'part-not-in-yet': return sayFault(fault);
    default: return unhandled(fault);
  }
}

interface Lit { readonly moment: Moment; light?: Awaited<ReturnType<typeof lightAtBody>> }
interface Prepared {
  readonly forms: LaidForms;
  readonly crowds: readonly PackedCrowd[];
  readonly shade: boolean;
  readonly bands: NonNullable<FlatFrame['points']>['light']['bands'];
  readonly groups: readonly GPUBindGroup[];
}

export async function openThings(lease: Lease, take: Take, codeOf: DrawnCode): Promise<Host<FlatFrame>> {
  const { device } = lease;
  const store = ThingStore.open(device);
  const opened = store.ok ? await openCrowdPipeline(device, navigator.gpu.getPreferredCanvasFormat(), { store: store.value.store }) : store;
  return new ThingHost(device, take, codeOf, opened.ok && store.ok ? succeeded({ store: store.value, crowd: opened.value }) : failed(opened.ok ? { kind: 'invalid-crowd', says: 'Open the store before the crowd' } : opened.error));
}

class ThingHost implements Host<FlatFrame> {
  readonly name = 'solid';
  readonly needs = ['scene', 'reading', 'camera', 'points', 'material', 'views', 'pass'] as const;
  readonly chipMs = null;
  drawnRows = 0;
  private readonly pipes: ProgramPipes;
  private readonly eyes: CrowdPipeline[] = [];
  private readonly lights = new Map<PlaceKey, Lit>();
  private readonly lightAt = new Map<string, number>();
  private readonly told = new Set<string>();
  private readonly sampler: GPUSampler;
  private uniform?: GPUBuffer;
  private sunlight?: GPUBuffer;
  private readonly shadeUniform: GPUBuffer;
  private depth?: GPUTexture;
  private readonly noDepth: GPUTexture;
  private seen?: { readonly many: GPUTexture; readonly depth: GPUTexture; readonly one: GPUTexture };
  private prepared?: Prepared;
  private frame = 0;
  private lightWaiting = false;
  draws = 0;
  private drawsWaiting = false;

  constructor(private readonly device: GPUDevice, private readonly take: Take, codeOf: DrawnCode, private readonly ready: Result<{ store: ThingStore; crowd: CrowdPipeline }, StoreFault | CrowdFault>) {
    this.pipes = new ProgramPipes(device, navigator.gpu.getPreferredCanvasFormat(), codeOf);
    this.sampler = device.createSampler({ label: 'Things shade', compare: 'greater-equal', magFilter: 'linear', minFilter: 'linear' });
    this.shadeUniform = device.createBuffer({ label: 'Things shade', size: 4 * SHADE_FLOATS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.noDepth = this.depthOf(1);
    if (!ready.ok) return;
    const { crowd, store } = ready.value;
    this.eyes.push(crowd, ...HALF_M.map(() => crowd.beside()));
    attachCrowdReader({ counts: () => crowd.latestCounts, switches: () => SWITCHES });
    attachMemoryReader(store.store.ledger);
  }

  get waiting(): boolean { return this.lightWaiting || this.drawsWaiting || this.pipes.waiting > 0 || this.ready.ok && this.ready.value.store.waiting; }
  get reusable(): boolean { return !this.waiting; }
  get bytes(): number {
    let bytes = (this.uniform?.size ?? 0) + (this.sunlight?.size ?? 0) + this.shadeUniform.size + (this.depth ? 4 * TEXELS * TEXELS * HALF_M.length : 0);
    if (this.ready.ok) bytes += this.ready.value.store.store.allocatedGpuBytes;
    for (const eye of this.eyes) bytes += eye.bytes;
    return bytes + (this.seen ? (8 * SAMPLES + 4) * this.seen.one.width * this.seen.one.height : 0);
  }

  private picture(width: number, height: number) {
    if (this.seen?.one.width === width && this.seen.one.height === height) return this.seen;
    for (const old of Object.values(this.seen ?? {})) old.destroy();
    const format = this.pipes.seenFormat, usage = GPUTextureUsage.RENDER_ATTACHMENT, size = [width, height];
    return this.seen = {
      many: this.device.createTexture({ label: 'Things seen', format, size, usage, sampleCount: SAMPLES }),
      depth: this.device.createTexture({ label: 'Things depth', format: 'depth32float', size, usage: usage | GPUTextureUsage.TEXTURE_BINDING, sampleCount: SAMPLES }),
      one: this.device.createTexture({ label: 'Things resolved', format, size, usage: usage | GPUTextureUsage.TEXTURE_BINDING }),
    };
  }

  private depthOf(side: number): GPUTexture {
    return this.device.createTexture({ label: 'Things shade', format: 'depth32float', size: [side, side, HALF_M.length], usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  }

  private tell(frame: FlatFrame, fault: Fault | string): false {
    const text = 'Things. ' + (typeof fault === 'string' ? fault : say(fault)), faults = frame.reading?.faults;
    if (faults && !faults.includes(text)) { faults.push(text); this.told.add(text); }
    return false;
  }

  prepare(frame: FlatFrame): boolean {
    this.prepared = undefined;
    this.drawnRows = 0;
    this.lightWaiting = this.drawsWaiting = false;
    const { scene, reading, points, material, camera } = frame, { solids } = scene;
    if (reading) for (const text of this.told) { const at = reading.faults.indexOf(text); if (at >= 0) reading.faults.splice(at, 1); }
    this.told.clear();
    if (!solids.items.size || !reading || !points || !material) return false;
    if (!this.ready.ok) return this.tell(frame, this.ready.error);
    const { store } = this.ready.value;
    const fault = store.update(solids, material, ++this.frame);
    if (fault) this.tell(frame, fault);
    for (const program of solids.programs) {
      const pipes = this.pipes.of(program);
      if (pipes !== 'coming' && !pipes.ok) this.tell(frame, pipes.error.message);
    }
    const forms = store.forms(solids), crowd = store.crowd(solids, id => this.lightOf(id));
    if (!crowd.count) return false;

    const spaces = new Map(scene.spaces.flatMap(({ frame: { id }, cell }, i) => cell.some(Boolean) ? [] : [[id, i] as const]));
    const sky = this.skies(frame, spaces);
    const cells = crowd.items.map(({ key, frame: id, at, radiusM }) => {
      const frameIndex = spaces.get(id) ?? 0;
      return { key, owner: 'things', frameIndex, center: [at[0], at[1], at[2]] as Vector3, radiusM, parentIndex: NO_PARENT_CELL, ready: spaces.has(id) && sky.has(id), replaced: false, keepPoint: true, bornS: 0, growS: 0, coarseLowerM: 0, minPixelSize: 0 };
    });
    const limit = Math.min(this.device.limits.maxBufferSize, this.device.limits.maxStorageBufferBindingSize);
    const seen: CrowdPlan = { width: camera.width, height: camera.height, nearM: NEAR_M, targetErrorPx: solids.view.errorPx, minSizePx: solids.view.leastPx, logDepthSpan: 32, switches: SWITCHES, archetypes: forms.archetypes, cells };
    const focalPx = cameraFocalPx(camera), sun = this.sunOf(frame, crowd.items.map(item => item.frame), spaces, sky);
    const plans = [packPlaced(seen, crowd, points.view, focalPx, limit)];
    if (sun) for (let i = 0; i < HALF_M.length; i++) {
      const count = points.view.rows.count, floats = squareView(sun.squares, i, count, sun.row, sun.metres);
      const rows = Object.assign(Object.create(points.view.rows) as typeof points.view.rows, { floats });
      plans.push(packPlaced({ ...seen, width: TEXELS, height: TEXELS, nearM: SQUARE_NEAR_M, targetErrorPx: SHADE_ERROR_PX, minSizePx: SHADE_LEAST_PX }, crowd, { rows }, squareFocalPx(i), limit));
    }
    const crowds: PackedCrowd[] = [];
    for (const [i, plan] of plans.entries()) {
      if (!plan.ok) return this.tell(frame, plan.error);
      const sent = this.eyes[i]!.prepare(plan.value);
      if (!sent.ok) return this.tell(frame, sent.error);
      crowds.push(plan.value);
    }
    const laid = attempt(() => this.lay(frame, forms, crowds, sky, sun?.squares, store, solids.view.leastPx), (cause): CrowdFault => ({ kind: 'crowd-device', label: 'Things', cause }));
    if (!laid.ok) return this.tell(frame, laid.error);
    this.prepared = { forms, crowds, shade: !!sun, bands: points.light.bands, groups: laid.value };
    this.drawnRows = crowd.count;
    return true;
  }

  private lightOf(id: string): number {
    let at = this.lightAt.get(id);
    if (at === undefined) this.lightAt.set(id, at = this.lightAt.size);
    return at;
  }

  // The sky over each frame that things stand in, by the address of the ground drawn there.
  private skies(frame: FlatFrame, spaces: ReadonlyMap<string, number>): Map<string, Daylight> {
    const { scene, reading, points } = frame, { stride, words } = scene.patches, places = new Map<number, PlaceKey>();
    let first = 0;
    for (const { level, address, ends } of reading!.made ?? []) {
      const start = first;
      first = ends[0]!;
      if (level !== 'ground' || first === start) continue;
      const index = words[start * stride + 7]!;
      if (places.has(index)) continue;
      const parts = placeParts(address);
      if (parts.ok && parts.value.body) places.set(index, placeKey({ ...parts.value, ground: undefined }));
    }
    const out = new Map<string, Daylight>(), moment = reading!.eye.time;
    for (const id of new Set([...scene.solids.items.values()].map(item => item.frame))) {
      const index = spaces.get(id), address = index === undefined ? undefined : places.get(index);
      if (!address) { this.lightWaiting = true; continue; }
      let lit = this.lights.get(address);
      if (lit?.moment !== moment) this.lights.set(address, lit = this.open(address, moment, lit));
      if (!lit.light) { this.lightWaiting = true; continue; }
      if (!lit.light.ok) { this.tell(frame, lit.light.error); continue; }
      const day = lit.light.value.daylight?.(points!.light.bands);
      if (!day) this.tell(frame, { kind: 'part-not-in-yet', what: 'daylight at ' + address });
      else if (day.ok) out.set(id, day.value); else this.tell(frame, day.error);
    }
    return out;
  }

  private open(address: PlaceKey, moment: Moment, last?: Lit): Lit {
    const entry: Lit = { moment, light: last?.light };
    heard(attemptAsync(async () => {
      const light = await this.take('light');
      return light.ok ? lightAtBody(light.value, { address, moment }) : light;
    }, (cause): AnswerFault => ({ kind: 'not-loaded', face: 'light', why: String(cause) })).then(answer => { entry.light = answer.ok ? answer.value : answer; }), 'Light on things at ' + address);
    return entry;
  }

  private sunOf({ points }: FlatFrame, frames: readonly string[], spaces: ReadonlyMap<string, number>, sky: ReadonlyMap<string, Daylight>) {
    const counts = new Map<string, number>();
    for (const id of frames) if (sky.get(id)?.lamps.length && spaces.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
    const [id] = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] ?? [];
    if (id === undefined) return;
    const row = spaces.get(id)!, { view } = points!, metres = view.rows.floats[row * view.rows.stride + 15]!, eyeM = scale(view.eye(row) as Vector3, metres);
    return { squares: sunSquares(eyeM, sub(sky.get(id)!.lamps[0]!.disc.positionM as Vector3, eyeM)), row, metres };
  }

  private buffer(old: GPUBuffer | undefined, label: string, size: number, usage: GPUBufferUsageFlags): GPUBuffer {
    if (old && old.size >= size) return old;
    old?.destroy();
    return this.device.createBuffer({ label, size: Math.ceil(size / 256) * 512, usage: usage | GPUBufferUsage.COPY_DST });
  }

  private lay(frame: FlatFrame, forms: LaidForms, crowds: readonly PackedCrowd[], sky: ReadonlyMap<string, Daylight>, sun: SunSquares | undefined, store: ThingStore, leastPx: number): GPUBindGroup[] {
    const { queue } = this.device, { light } = frame.points!;
    let exposure = light.exposure;
    const own = { get exposure() { return exposure; }, meter: (most: number) => { if (most > 0) exposure = light.gain * Math.PI / most; } };
    const groups = [...sky].map(([id, day]) => ({ batch: { address: id, names: [], ranges: [], firstPage: 0, pages: 0, vertices: 0, frame: 0 }, index: this.lightOf(id), rows: [], age: 0, sky: day }));
    const lit = packSunlight(groups, this.lightAt.size, frame.surface ?? own, frame.material!);
    this.sunlight = this.buffer(this.sunlight, 'Things sunlight', Math.max(80, lit.byteLength), GPUBufferUsage.STORAGE);
    queue.writeBuffer(this.sunlight, 0, lit);
    queue.writeBuffer(this.shadeUniform, 0, sun ? shadeWords(sun) : new Float32Array(SHADE_FLOATS));

    const table = new Uint32Array(crowds.length * Math.max(1, forms.buckets.length) * STRIDE / 4), floats = new Float32Array(table.buffer);
    crowds.forEach((crowd, eye) => forms.buckets.forEach(({ form, level, made }, i) => {
      const at = (eye * forms.buckets.length + i) * STRIDE / 4;
      table.set([i, crowd.firstsOffset, this.eyes[eye]!.hasIndirectFirstInstance ? 1 : 0, level, made, form.slot, Math.max(0, eye - 1), store.materials], at);
      floats.set([NEAR_M, leastPx], at + 8);
    }));
    this.uniform = this.buffer(this.uniform, 'Things buckets', table.byteLength, GPUBufferUsage.UNIFORM);
    queue.writeBuffer(this.uniform, 0, table);
    if (sun) this.depth ??= this.depthOf(TEXELS);
    return crowds.map((_, eye) => {
      const rows = this.eyes[eye]!.rows!, buffer = (binding: number, buffer: GPUBuffer, size?: number) => ({ binding, resource: { buffer, size } });
      const depth = !eye && sun ? this.depth! : this.noDepth;
      return this.device.createBindGroup({ label: 'Things placed', layout: this.pipes.layouts.placed, entries: [
        buffer(0, this.uniform!, 48), buffer(1, frame.views ?? this.eyes[0]!.rows!.views), buffer(2, rows.cells), buffer(3, rows.instances), buffer(4, rows.visible), buffer(5, rows.counters),
        buffer(6, store.store.meshVertices), buffer(8, this.shadeUniform), buffer(9, this.sunlight!),
        { binding: 10, resource: depth.createView({ dimension: '2d-array' }) }, { binding: 11, resource: this.sampler },
      ] });
    });
  }

  beforePass(encoder: GPUCommandEncoder, frame: FlatFrame): void {
    const { prepared } = this;
    if (!prepared) return;
    for (const [i, crowd] of prepared.crowds.entries()) {
      const sent = this.eyes[i]!.encodeCompute(encoder, crowd);
      if (!sent.ok) this.tell(frame, sent.error);
    }
    if (prepared.shade) HALF_M.forEach((_, i) => {
      const view = this.depth!.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });
      const pass = encoder.beginRenderPass({ label: 'Things shade', colorAttachments: [], depthStencilAttachment: { view, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
      this.paint(pass, frame, i + 1, 'shade');
      pass.end();
    });
    const { many, depth, one } = this.picture(frame.camera.width, frame.camera.height);
    const pass = encoder.beginRenderPass({ label: 'Things',
      colorAttachments: [{ view: many.createView(), resolveTarget: one.createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'discard' }],
      depthStencilAttachment: { view: depth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    this.draws = this.paint(pass, frame, 0, 'see');
    pass.end();
  }

  draw(frame: FlatFrame): boolean {
    const { pass } = frame, { join } = this.pipes;
    if (!this.prepared || !pass || !this.seen || !this.draws || !join) return false;
    if (!join.ok) return this.tell(frame, join.error.message);
    pass.setPipeline(join.value);
    pass.setBindGroup(0, this.device.createBindGroup({ layout: join.value.getBindGroupLayout(0), entries: [{ binding: 0, resource: this.seen.one.createView() }, { binding: 1, resource: this.seen.depth.createView() }] }));
    pass.draw(3);
    return true;
  }

  private paint(pass: GPURenderPassEncoder, frame: FlatFrame, eye: number, stage: 'see' | 'shade'): number {
    const { forms, groups, bands } = this.prepared!, { store } = (this.ready as Extract<typeof this.ready, { ok: true }>).value, { indirect } = this.eyes[eye]!.rows!;
    const { programs } = frame.scene.solids;
    pass.setIndexBuffer(store.store.meshIndices, 'uint32');
    const bind = stage === 'see' ? frame.matterFor!(pass) : undefined;
    let draws = 0;
    for (const [n, program] of programs.entries()) {
      const mine = forms.buckets.flatMap(({ form, corners }, i) => form.program === n && corners ? [i] : []);
      if (!mine.length) continue;
      const pipes = this.pipes.of(program);
      if (pipes === 'coming') { this.drawsWaiting = true; continue; }
      if (!pipes.ok) continue;
      const pipe = pipes.value[stage];
      pass.setPipeline(pipe);
      if (stage === 'see') {
        const bound = bind!(pipe, 1, bands);
        if (!bound.ok) { this.tell(frame, 'The table of matter is not bound. ' + bound.error.kind); continue; }
      }
      for (const i of mine) {
        pass.setBindGroup(0, groups[eye]!, [(eye * forms.buckets.length + i) * STRIDE]);
        pass.drawIndexedIndirect(indirect, i * INDIRECT_WORDS * 4);
        draws++;
      }
    }
    return draws;
  }

  submitted(): void { this.eyes[0]?.submitted(); }

  destroy(): void {
    attachCrowdReader(undefined);
    attachMemoryReader(undefined);
    for (const eye of this.eyes) eye.destroy();
    if (this.ready.ok) this.ready.value.store.destroy();
    this.uniform?.destroy();
    this.sunlight?.destroy();
    this.shadeUniform.destroy();
    this.depth?.destroy();
    for (const old of Object.values(this.seen ?? {})) old.destroy();
    this.noDepth.destroy();
  }
}
