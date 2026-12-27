import { type GpuMemory, textureBytes } from './size';

export class GpuMemoryTracker implements GpuMemory {
  liveBytes = 0;
  peakBytes = 0;
  buffers = 0;
  textures = 0;
  private readonly sizes = new WeakMap<object, number>();
  private readonly live = new Map<object, WeakRef<GPUBuffer | GPUTexture>>();
  private readonly collected = typeof FinalizationRegistry === 'undefined' ? null
    : new FinalizationRegistry<{bytes: number; texture: boolean; token: object}>(held => this.release(held.token, held));

  readonly active: boolean;

  constructor(device: GPUDevice) {
    const wrap = <K extends 'createBuffer' | 'createTexture'>(name: K, next: (create: GPUDevice[K]) => GPUDevice[K]) => {
      if (typeof device[name] !== 'function') return false;
      try {
        device[name] = next(device[name].bind(device) as GPUDevice[K]);
        return true;
      } catch {
        return false;
      }
    };
    const buffers = wrap('createBuffer', create => desc => this.track(create(desc), desc.size, false));
    const textures = wrap('createTexture', create => desc => this.track(create(desc), textureBytes(desc), true));
    this.active = buffers && textures;
  }

  resetPeak() {
    this.peakBytes = this.liveBytes;
  }

  snapshot(): GpuMemory {
    return {liveBytes: this.liveBytes, peakBytes: this.peakBytes, buffers: this.buffers, textures: this.textures};
  }

  byLabel(): { label: string; bytes: number; count: number }[] {
    const all = new Map<string, { label: string; bytes: number; count: number }>();
    for (const [token, ref] of this.live) { const label = ref.deref()?.label || 'no label', o = all.get(label) ?? { label, bytes: 0, count: 0 }; o.bytes += this.sizes.get(token) ?? 0; o.count++; all.set(label, o); }
    return [...all.values()].sort((a, b) => b.bytes - a.bytes);
  }

  destroyAll() {
    for (const ref of [...this.live.values()]) ref.deref()?.destroy();
  }

  private track<T extends GPUBuffer | GPUTexture>(resource: T, bytes: number, texture: boolean): T {
    const token = {};
    const held = {bytes, texture, token};
    this.sizes.set(token, bytes);
    this.live.set(token, new WeakRef(resource));
    this.liveBytes += bytes;
    if (texture) this.textures++;
    else this.buffers++;
    if (this.liveBytes > this.peakBytes) this.peakBytes = this.liveBytes;
    const destroy = typeof resource.destroy === 'function' ? resource.destroy.bind(resource) : () => {};
    try {
      resource.destroy = () => {
        this.release(token, held);
        destroy();
      };
    } catch {
    }
    this.collected?.register(resource, held, token);
    return resource;
  }

  private release(token: object, held: {bytes: number; texture: boolean}) {
    if (!this.sizes.has(token)) return;
    this.sizes.delete(token);
    this.live.delete(token);
    this.collected?.unregister(token);
    this.liveBytes -= held.bytes;
    if (held.texture) this.textures--;
    else this.buffers--;
  }
}
