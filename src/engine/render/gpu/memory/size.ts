

export interface GpuMemory {
  liveBytes: number;
  peakBytes: number;
  buffers: number;
  textures: number;
}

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
