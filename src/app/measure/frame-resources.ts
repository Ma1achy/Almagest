import { textureBytes } from '../../engine/gpu/memory-tracker';
import type { FrameRecord, PassRecord } from './tap';

interface Resource { name: string; bytes: number; format: string; size: number[] }
interface Upload { offset: number; bytes: Uint8Array }
interface Repeated { name: string; offset: number; bytes: number }
export class FrameResources {
  private restore: (() => void)[] = [];
  remove() { for (const undo of this.restore.splice(0)) undo(); }

  private views = new WeakMap<object, Resource>();
  private groups = new WeakMap<GPUBindGroup, (Resource | null)[]>();
  private buffers = new WeakMap<GPUBuffer, Resource>();
  private bound = new WeakMap<PassRecord, Set<Resource | null>>();
  private previous = new WeakMap<GPUBuffer, Upload[]>();
  private now = new WeakMap<GPUBuffer, Upload[]>();
  private repeated: Repeated[] = [];
  active = false;

  texture(texture: GPUTexture, desc: GPUTextureDescriptor) {
    const resource = { name: desc.label ?? '', bytes: textureBytes(desc), format: desc.format, size: [texture.width, texture.height, texture.depthOrArrayLayers] };
    this.views.set(texture, resource);
    const prior = Object.getOwnPropertyDescriptor(texture, 'createView'), ref = new WeakRef(texture);
    this.restore.push(() => {
      const t = ref.deref();
      if (!t) return;
      if (prior) Object.defineProperty(t, 'createView', prior);
      else Reflect.deleteProperty(t, 'createView');
    });
    const make = texture.createView.bind(texture);
    texture.createView = options => {
      const view = make(options);
      this.views.set(view, resource);
      return view;
    };
  }

  group(group: GPUBindGroup, desc: GPUBindGroupDescriptor) {
    const list: (Resource | null)[] = [];
    for (const { resource } of desc.entries) {
      if ('buffer' in resource || 'mapAsync' in resource) {
        const buffer = 'buffer' in resource ? resource.buffer : resource;
        if (!this.buffers.has(buffer)) this.buffers.set(buffer, { name: buffer.label, format: 'buffer', bytes: buffer.size, size: [buffer.size] });
        list.push(this.buffers.get(buffer)!);
      } else if (this.views.has(resource)) list.push(this.views.get(resource)!);
    }
    this.groups.set(group, list);
  }

  begin() {
    this.active = true;
    this.previous = this.now;
    this.now = new WeakMap();
    this.repeated = [];
  }

  pass(record: PassRecord, pass: GPUComputePassEncoder | GPURenderPassEncoder, desc?: GPURenderPassDescriptor) {
    const used = new Set<Resource | null>();
    this.bound.set(record, used);
    const add = (v: GPUTextureView | GPUTexture) => used.add(this.views.get(v) ?? null);
    if (desc?.depthStencilAttachment) add(desc.depthStencilAttachment.view);
    for (const c of desc?.colorAttachments ?? []) if (c) { add(c.view); if (c.resolveTarget) add(c.resolveTarget); }
    const bind = pass.setBindGroup.bind(pass);
    pass.setBindGroup = ((i: number, group: GPUBindGroup | null, ...args: unknown[]) => {
      if (group) for (const r of this.groups.get(group) ?? [null]) used.add(r);
      Reflect.apply(bind, pass, [i, group, ...args]);
    }) as typeof bind;
  }

  write(buffer: GPUBuffer, offset: number, data: ArrayBuffer | ArrayBufferView, start: number, bytes: number) {
    const values = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset + start, bytes) : new Uint8Array(data, start, bytes);
    const last = this.previous.get(buffer)?.find(w => w.offset === offset && w.bytes.length === bytes);
    const writes = this.now.get(buffer) ?? [];
    const overlaps = (w: Upload) => w.offset < offset + bytes && offset < w.offset + w.bytes.length;
    if (last && !writes.some(overlaps) && values.every((v, i) => v === last.bytes[i]))
      this.repeated.push({ name: buffer.label, offset, bytes });
    this.now.set(buffer, [...writes.filter(w => !overlaps(w)), { offset, bytes: values.slice() }]);
  }

  report(frame: FrameRecord) {
    const passes = frame.passes.map(p => {
      const seen = this.bound.get(p), resources = [...seen ?? []].filter((r): r is Resource => !!r);
      return { name: p.name, pipelines: p.pipelines, dispatches: p.dispatches, draws: p.draws, resources,
        incomplete: !seen || seen.has(null), bytes: resources.reduce((n, r) => n + r.bytes, 0) };
    });
    this.active = false;
    this.previous = new WeakMap();
    this.now = new WeakMap();
    return { passes, repeated: this.repeated };
  }
}
