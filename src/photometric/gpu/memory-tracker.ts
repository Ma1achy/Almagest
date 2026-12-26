// Live and peak bytes of the buffers and textures one device has created.
// The create calls are wrapped once per device. Each allocation adds one
// size entry; destroy() or garbage collection releases it. Swapchain
// textures and driver-internal storage are not visible here, so this is a
// lower bound of the device's footprint ("tracked" bytes).

export interface GpuMemory {
  liveBytes: number;
  peakBytes: number;
  buffers: number;
  textures: number;
}

// Bytes per texel of the formats the renderer allocates. Others count as 4.
const TEXEL_BYTES: Record<string, number> = {
  r8unorm: 1, r8snorm: 1, r8uint: 1, r8sint: 1,
  r16float: 2, r16uint: 2, r16sint: 2, rg8unorm: 2, rg8snorm: 2, rg8uint: 2, rg8sint: 2, depth16unorm: 2,
  r32float: 4, r32uint: 4, r32sint: 4, rg16float: 4, rg16uint: 4, rg16sint: 4,
  rgba8unorm: 4, 'rgba8unorm-srgb': 4, rgba8snorm: 4, rgba8uint: 4, rgba8sint: 4,
  bgra8unorm: 4, 'bgra8unorm-srgb': 4, rgb10a2unorm: 4, rg11b10ufloat: 4, rgb9e5ufloat: 4,
  depth24plus: 4, 'depth24plus-stencil8': 4, depth32float: 4,
  rg32float: 8, rg32uint: 8, rg32sint: 8, rgba16float: 8, rgba16uint: 8, rgba16sint: 8, 'depth32float-stencil8': 8,
  rgba32float: 16, rgba32uint: 16, rgba32sint: 16,
};

/** Bytes of a texture with all its mip levels, layers and samples. */
export function textureBytes(desc: GPUTextureDescriptor): number {
  const size = desc.size;
  const [w, h, d] = Array.isArray(size) || ArrayBuffer.isView(size)
    ? [Number((size as ArrayLike<number>)[0] ?? 1), Number((size as ArrayLike<number>)[1] ?? 1), Number((size as ArrayLike<number>)[2] ?? 1)]
    : [(size as GPUExtent3DDict).width, (size as GPUExtent3DDict).height ?? 1, (size as GPUExtent3DDict).depthOrArrayLayers ?? 1];
  const volume = desc.dimension === '3d';
  const texel = TEXEL_BYTES[desc.format] ?? 4;
  let bytes = 0;
  for (let level = 0; level < (desc.mipLevelCount ?? 1); level++) {
    const lw = Math.max(1, w >> level), lh = Math.max(1, h >> level);
    bytes += lw * lh * (volume ? Math.max(1, d >> level) : d) * texel;
  }
  return bytes * (desc.sampleCount ?? 1);
}

export class GpuMemoryTracker implements GpuMemory {
  liveBytes = 0;
  peakBytes = 0;
  buffers = 0;
  textures = 0;
  private readonly sizes = new WeakMap<object, number>();
  private readonly live = new Map<object, WeakRef<GPUBuffer | GPUTexture>>();
  private readonly collected = typeof FinalizationRegistry === 'undefined' ? null
    : new FinalizationRegistry<{bytes: number; texture: boolean; token: object}>(held => this.release(held.token, held));

  /** False when the device's create calls could not be wrapped (a frozen or partial device): nothing is tracked. */
  readonly active: boolean;

  constructor(device: GPUDevice) {
    // Tracking must never stop a device from starting. Test doubles may
    // implement only part of the device, and a harness may have replaced
    // the create calls with read-only properties.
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

  /** Start a new peak window at the current live total. */
  resetPeak() {
    this.peakBytes = this.liveBytes;
  }

  snapshot(): GpuMemory {
    return {liveBytes: this.liveBytes, peakBytes: this.peakBytes, buffers: this.buffers, textures: this.textures};
  }

  /** What is held, by the label it was made with: bytes and how many, largest first. */
  byLabel(): { label: string; bytes: number; count: number }[] {
    const all = new Map<string, { label: string; bytes: number; count: number }>();
    for (const [token, ref] of this.live) { const label = ref.deref()?.label || 'no label', o = all.get(label) ?? { label, bytes: 0, count: 0 }; o.bytes += this.sizes.get(token) ?? 0; o.count++; all.set(label, o); }
    return [...all.values()].sort((a, b) => b.bytes - a.bytes);
  }

  /** Give everything back, on a device that stays. */
  destroyAll() {
    for (const ref of [...this.live.values()]) ref.deref()?.destroy();
  }

  private track<T extends GPUBuffer | GPUTexture>(resource: T, bytes: number, texture: boolean): T {
    // The token outlives the resource's destroy() so a later collection cannot release twice.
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
      // A read-only destroy is still released on collection.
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
