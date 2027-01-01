import { vi } from 'vitest';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import type { BareAnswer, BareRequest } from '../../../../../src/engine/render/frame/choice';
import { stubRecordingWorker } from '../../../helpers/worker';

export const STRICT_BUFFER_USAGE = {
  MAP_READ: 0x0001,
  MAP_WRITE: 0x0002,
  COPY_SRC: 0x0004,
  COPY_DST: 0x0008,
  INDEX: 0x0010,
  VERTEX: 0x0020,
  UNIFORM: 0x0040,
  STORAGE: 0x0080,
  INDIRECT: 0x0100,
  QUERY_RESOLVE: 0x0200,
} as const;

export const STRICT_SHADER_STAGE = {
  VERTEX: 0x1,
  FRAGMENT: 0x2,
  COMPUTE: 0x4,
} as const;

export const STRICT_TEXTURE_USAGE = {
  COPY_SRC: 0x01,
  COPY_DST: 0x02,
  TEXTURE_BINDING: 0x04,
  STORAGE_BINDING: 0x08,
  RENDER_ATTACHMENT: 0x10,
} as const;

export const STRICT_MAP_MODE = {
  READ: 0x0001,
  WRITE: 0x0002,
} as const;

interface StrictLimits {
  maxTextureDimension2D: number;
  maxBufferSize: number;
  maxStorageBufferBindingSize: number;
  maxUniformBufferBindingSize: number;
  maxStorageBuffersPerShaderStage: number;
  maxUniformBuffersPerShaderStage: number;
  maxBindGroups: number;
  minUniformBufferOffsetAlignment: number;
  minStorageBufferOffsetAlignment: number;
  maxComputeWorkgroupsPerDimension: number;
}

interface ReflectedBinding {
  readonly group: number;
  readonly binding: number;
  readonly stage: number;
  readonly kind: 'uniform' | 'read-only-storage' | 'storage' | 'texture' | 'sampler' | 'storage-texture';
  readonly minSize: number;
  readonly name: string;
}

interface StrictShaderModule {
  readonly label: string;
  readonly code: string;
  readonly reflect: WgslReflect;
  getCompilationInfo(): Promise<{ messages: never[] }>;
}

interface StrictLayoutEntry {
  readonly binding: number;
  readonly visibility: number;
  readonly kind: 'uniform' | 'read-only-storage' | 'storage' | 'texture' | 'sampler' | 'storage-texture';
  readonly minSize: number;
  readonly hasDynamicOffset: boolean;
}

interface StrictBindGroupLayout {
  readonly label: string;
  readonly entries: Map<number, StrictLayoutEntry>;
  readonly autoOwner?: object;
}

interface StrictPipelineLayout {
  readonly label: string;
  readonly bindGroupLayouts: readonly StrictBindGroupLayout[];
}

export interface StrictBuffer {
  readonly label: string;
  readonly size: number;
  readonly usage: number;
  readonly data: ArrayBuffer;
  destroyed: boolean;
  mapped: boolean;
  destroy(): void;
  mapAsync(mode: number): Promise<void>;
  unmap(): void;
  getMappedRange(offset?: number, size?: number): ArrayBuffer;
}

interface StrictBindGroupEntry {
  readonly binding: number;
  readonly buffer?: StrictBuffer;
  readonly offset: number;
  readonly size: number;
}

interface StrictBindGroup {
  readonly label: string;
  readonly layout: StrictBindGroupLayout;
  readonly entries: Map<number, StrictBindGroupEntry>;
}

interface StrictPipeline {
  readonly label: string;
  readonly kind: 'compute' | 'render';
  readonly auto: boolean;
  readonly groupLayouts: readonly StrictBindGroupLayout[];
  readonly bindings: readonly ReflectedBinding[];
  getBindGroupLayout(index: number): StrictBindGroupLayout;
}

// source: wgsl_reflect ResourceType enum (Uniform=0, Storage=1, Immediate=2, Texture=3, Sampler=4, StorageTexture=5).
function resourceKind(type: number, access: string): StrictLayoutEntry['kind'] {
  if (type === 0) return 'uniform';
  if (type === 1) return access === 'read' ? 'read-only-storage' : 'storage';
  if (type === 4) return 'sampler';
  if (type === 5) return 'storage-texture';
  return 'texture';
}

function entryKind(entry: GPUBindGroupLayoutEntry): StrictLayoutEntry['kind'] {
  if (entry.buffer) return entry.buffer.type ?? 'uniform';
  if (entry.sampler) return 'sampler';
  if (entry.storageTexture) return 'storage-texture';
  return 'texture';
}

function stageName(stage: number): string {
  if (stage === STRICT_SHADER_STAGE.VERTEX) return 'vertex';
  if (stage === STRICT_SHADER_STAGE.FRAGMENT) return 'fragment';
  return 'compute';
}

function checkStageLimits(layouts: readonly StrictBindGroupLayout[], limits: StrictLimits, label: string): void {
  if (layouts.length > limits.maxBindGroups) {
    throw new Error(`${label}: bind group count ${layouts.length} exceeds maxBindGroups (${limits.maxBindGroups})`);
  }
  for (const stage of [STRICT_SHADER_STAGE.VERTEX, STRICT_SHADER_STAGE.FRAGMENT, STRICT_SHADER_STAGE.COMPUTE]) {
    let storage = 0;
    let uniform = 0;
    for (const layout of layouts) {
      for (const entry of layout.entries.values()) {
        if ((entry.visibility & stage) === 0) continue;
        if (entry.kind === 'storage' && stage === STRICT_SHADER_STAGE.VERTEX) {
          throw new Error(`${label}: writable storage buffer at binding ${entry.binding} is not allowed in vertex stage`);
        }
        if (entry.kind === 'storage' || entry.kind === 'read-only-storage') storage++;
        if (entry.kind === 'uniform') uniform++;
      }
    }
    if (storage > limits.maxStorageBuffersPerShaderStage) {
      throw new Error(`${label}: ${stageName(stage)} stage uses ${storage} storage buffers, exceeding maxStorageBuffersPerShaderStage (${limits.maxStorageBuffersPerShaderStage})`);
    }
    if (uniform > limits.maxUniformBuffersPerShaderStage) {
      throw new Error(`${label}: ${stageName(stage)} stage uses ${uniform} uniform buffers, exceeding maxUniformBuffersPerShaderStage (${limits.maxUniformBuffersPerShaderStage})`);
    }
  }
}

function layoutsCompatible(a: StrictBindGroupLayout, b: StrictBindGroupLayout): boolean {
  if (a === b) return true;
  if (a.autoOwner || b.autoOwner) return false;
  if (a.entries.size !== b.entries.size) return false;
  for (const [binding, entryA] of a.entries) {
    const entryB = b.entries.get(binding);
    if (!entryB) return false;
    if (entryA.visibility !== entryB.visibility || entryA.kind !== entryB.kind || entryA.hasDynamicOffset !== entryB.hasDynamicOffset) return false;
  }
  return true;
}

function reflectStage(module: StrictShaderModule, stage: 'compute' | 'vertex' | 'fragment', entryPoint: string, stageBit: number): ReflectedBinding[] {
  const fn = module.reflect.entry[stage].find(item => item.name === entryPoint);
  if (!fn) {
    throw new Error(`${module.label}: missing ${stage} entry point '${entryPoint}'`);
  }
  return fn.resources.map(res => ({
    group: res.group,
    binding: res.binding,
    stage: stageBit,
    kind: resourceKind(res.resourceType, res.access),
    minSize: res.size ?? 0,
    name: res.name,
  }));
}

function deriveAutoLayouts(owner: object, label: string, bindings: readonly ReflectedBinding[]): StrictBindGroupLayout[] {
  let maxGroup = -1;
  for (const b of bindings) maxGroup = Math.max(maxGroup, b.group);
  const layouts: StrictBindGroupLayout[] = [];
  for (let g = 0; g <= maxGroup; g++) {
    layouts.push({ label: `${label} auto[${g}]`, entries: new Map(), autoOwner: owner });
  }
  for (const b of bindings) {
    const map = layouts[b.group]!.entries;
    const prev = map.get(b.binding);
    if (!prev) {
      map.set(b.binding, { binding: b.binding, visibility: b.stage, kind: b.kind, minSize: b.minSize, hasDynamicOffset: false });
    } else {
      if (prev.kind !== b.kind) {
        throw new Error(`${label}: conflicting auto binding kinds at group ${b.group} binding ${b.binding} (${prev.kind} vs ${b.kind})`);
      }
      map.set(b.binding, {
        binding: b.binding,
        visibility: prev.visibility | b.stage,
        kind: prev.kind,
        minSize: Math.max(prev.minSize, b.minSize),
        hasDynamicOffset: false,
      });
    }
  }
  return layouts;
}

function verifyExplicitLayout(label: string, layout: StrictPipelineLayout, bindings: readonly ReflectedBinding[]): void {
  for (const res of bindings) {
    const group = layout.bindGroupLayouts[res.group];
    if (!group) {
      throw new Error(`${label}: shader resource '${res.name}' at @group(${res.group}) @binding(${res.binding}) has no bind group layout`);
    }
    const entry = group.entries.get(res.binding);
    if (!entry) {
      throw new Error(`${label}: shader resource '${res.name}' at @group(${res.group}) @binding(${res.binding}) is missing from bind group layout '${group.label}'`);
    }
    if ((entry.visibility & res.stage) === 0) {
      throw new Error(`${label}: binding ${res.binding} in '${group.label}' lacks ${stageName(res.stage)} visibility for '${res.name}'`);
    }
    if (entry.kind !== res.kind) {
      throw new Error(`${label}: binding ${res.binding} in '${group.label}' has type '${entry.kind}', but shader '${res.name}' requires '${res.kind}'`);
    }
  }
}

export interface StrictDeviceOptions {
  readonly limits?: Partial<StrictLimits>;
  readonly timestamps?: boolean;
  readonly stats?: { readonly lit: number; readonly totalSamples: number; readonly maxSamples: number; readonly refWm2Sr: number };
  readonly stubGlobals?: boolean;
}

export function strictGpuDevice(options: StrictDeviceOptions = {}) {
  const limits: StrictLimits = {
    maxTextureDimension2D: 8192,
    maxBufferSize: 256 << 20,
    maxStorageBufferBindingSize: 128 << 20,
    maxUniformBufferBindingSize: 65536,
    maxStorageBuffersPerShaderStage: 8,
    maxUniformBuffersPerShaderStage: 12,
    maxBindGroups: 4,
    minUniformBufferOffsetAlignment: 256,
    minStorageBufferOffsetAlignment: 256,
    maxComputeWorkgroupsPerDimension: 65535,
    ...options.limits,
  };
  const features = new Set<string>(options.timestamps ? ['timestamp-query'] : []);
  const dispatches: { label: string; workgroups: [number, number, number] }[] = [];
  const draws: { label: string; vertices: number; instances: number }[] = [];
  const computePipelines: string[] = [];
  const renderPipelines: string[] = [];
  const writtenBytesByLabel = new Map<string, number>();

  if (options.stubGlobals !== false) {
    vi.stubGlobal('GPUBufferUsage', STRICT_BUFFER_USAGE);
    vi.stubGlobal('GPUShaderStage', STRICT_SHADER_STAGE);
    vi.stubGlobal('GPUTextureUsage', STRICT_TEXTURE_USAGE);
    vi.stubGlobal('GPUMapMode', STRICT_MAP_MODE);
  }

  const createShaderModule = vi.fn((desc: GPUShaderModuleDescriptor): StrictShaderModule => {
    const label = desc.label ?? 'shader';
    let reflect: WgslReflect;
    try {
      reflect = new WgslReflect(desc.code);
    } catch (cause) {
      throw new Error(`${label}: invalid WGSL (${String(cause)})`);
    }
    return { label, code: desc.code, reflect, getCompilationInfo: async () => ({ messages: [] }) };
  });

  const buffers = vi.fn((desc: GPUBufferDescriptor): StrictBuffer => {
    const label = desc.label ?? 'buffer';
    const size = desc.size;
    const usage = desc.usage;
    if (!(size > 0) || !Number.isInteger(size)) {
      throw new Error(`${label}: buffer size must be a positive integer (got ${size})`);
    }
    if (size > limits.maxBufferSize) {
      throw new Error(`${label}: buffer size ${size} exceeds maxBufferSize (${limits.maxBufferSize})`);
    }
    if ((usage & STRICT_BUFFER_USAGE.MAP_READ) && (usage & ~(STRICT_BUFFER_USAGE.MAP_READ | STRICT_BUFFER_USAGE.COPY_DST))) {
      throw new Error(`${label}: MAP_READ buffer may only combine with COPY_DST`);
    }
    if ((usage & STRICT_BUFFER_USAGE.MAP_WRITE) && (usage & ~(STRICT_BUFFER_USAGE.MAP_WRITE | STRICT_BUFFER_USAGE.COPY_SRC))) {
      throw new Error(`${label}: MAP_WRITE buffer may only combine with COPY_SRC`);
    }
    const data = new ArrayBuffer(size);
    if (options.stats && label === 'Light stats readback' && size >= 16) {
      const u32 = new Uint32Array(data);
      const f32 = new Float32Array(data);
      u32[0] = options.stats.lit;
      u32[1] = options.stats.totalSamples;
      u32[2] = options.stats.maxSamples;
      f32[3] = options.stats.refWm2Sr;
    }
    const buf: StrictBuffer = {
      label,
      size,
      usage,
      data,
      destroyed: false,
      mapped: false,
      destroy() { buf.destroyed = true; },
      async mapAsync(mode: number) {
        if (buf.destroyed) throw new Error(`${label}: cannot map destroyed buffer`);
        if (buf.mapped) throw new Error(`${label}: buffer is already mapped`);
        if ((mode & STRICT_MAP_MODE.READ) && !(buf.usage & STRICT_BUFFER_USAGE.MAP_READ)) {
          throw new Error(`${label}: mapAsync(READ) requires GPUBufferUsage.MAP_READ`);
        }
        if ((mode & STRICT_MAP_MODE.WRITE) && !(buf.usage & STRICT_BUFFER_USAGE.MAP_WRITE)) {
          throw new Error(`${label}: mapAsync(WRITE) requires GPUBufferUsage.MAP_WRITE`);
        }
        buf.mapped = true;
      },
      unmap() { buf.mapped = false; },
      getMappedRange(offset = 0, rangeSize = size - offset) {
        if (!buf.mapped) throw new Error(`${label}: getMappedRange called while unmapped`);
        return offset === 0 && rangeSize === size ? data : data.slice(offset, offset + rangeSize);
      },
    };
    return buf;
  });

  const createBindGroupLayout = vi.fn((desc: GPUBindGroupLayoutDescriptor): StrictBindGroupLayout => {
    const label = desc.label ?? 'bind-group-layout';
    const entries = new Map<number, StrictLayoutEntry>();
    for (const item of desc.entries) {
      if (entries.has(item.binding)) {
        throw new Error(`${label}: duplicate binding ${item.binding}`);
      }
      entries.set(item.binding, {
        binding: item.binding,
        visibility: item.visibility,
        kind: entryKind(item),
        minSize: item.buffer?.minBindingSize ?? 0,
        hasDynamicOffset: !!item.buffer?.hasDynamicOffset,
      });
    }
    const layout: StrictBindGroupLayout = { label, entries };
    checkStageLimits([layout], limits, label);
    return layout;
  });

  const createPipelineLayout = vi.fn((desc: GPUPipelineLayoutDescriptor): StrictPipelineLayout => {
    const label = desc.label ?? 'pipeline-layout';
    const bindGroupLayouts: StrictBindGroupLayout[] = [];
    for (const item of desc.bindGroupLayouts) {
      if (item) bindGroupLayouts.push(item as unknown as StrictBindGroupLayout);
    }
    checkStageLimits(bindGroupLayouts, limits, label);
    return { label, bindGroupLayouts };
  });

  function buildComputePipeline(desc: GPUComputePipelineDescriptor): StrictPipeline {
    const label = desc.label ?? desc.compute.entryPoint ?? 'compute';
    const module = desc.compute.module as unknown as StrictShaderModule;
    const entryPoint = desc.compute.entryPoint ?? 'main';
    const bindings = reflectStage(module, 'compute', entryPoint, STRICT_SHADER_STAGE.COMPUTE);
    const owner = {};
    const auto = desc.layout === 'auto';
    let groupLayouts: readonly StrictBindGroupLayout[];
    if (auto) {
      groupLayouts = deriveAutoLayouts(owner, label, bindings);
      checkStageLimits(groupLayouts, limits, label);
    } else {
      const explicit = desc.layout as unknown as StrictPipelineLayout;
      checkStageLimits(explicit.bindGroupLayouts, limits, label);
      verifyExplicitLayout(label, explicit, bindings);
      groupLayouts = explicit.bindGroupLayouts;
    }
    computePipelines.push(label);
    return {
      label,
      kind: 'compute',
      auto,
      groupLayouts,
      bindings,
      getBindGroupLayout(index: number) {
        const g = groupLayouts[index];
        if (!g) throw new Error(`${label}: no bind group layout at index ${index}`);
        return g;
      },
    };
  }

  function buildRenderPipeline(desc: GPURenderPipelineDescriptor): StrictPipeline {
    const label = desc.label ?? desc.vertex.entryPoint ?? 'render';
    const vMod = desc.vertex.module as unknown as StrictShaderModule;
    const vEntry = desc.vertex.entryPoint ?? 'main';
    const bindings: ReflectedBinding[] = [...reflectStage(vMod, 'vertex', vEntry, STRICT_SHADER_STAGE.VERTEX)];
    if (desc.fragment) {
      const fMod = desc.fragment.module as unknown as StrictShaderModule;
      const fEntry = desc.fragment.entryPoint ?? 'main';
      bindings.push(...reflectStage(fMod, 'fragment', fEntry, STRICT_SHADER_STAGE.FRAGMENT));
    }
    const owner = {};
    const auto = desc.layout === 'auto';
    let groupLayouts: readonly StrictBindGroupLayout[];
    if (auto) {
      groupLayouts = deriveAutoLayouts(owner, label, bindings);
      checkStageLimits(groupLayouts, limits, label);
    } else {
      const explicit = desc.layout as unknown as StrictPipelineLayout;
      checkStageLimits(explicit.bindGroupLayouts, limits, label);
      verifyExplicitLayout(label, explicit, bindings);
      groupLayouts = explicit.bindGroupLayouts;
    }
    renderPipelines.push(label);
    return {
      label,
      kind: 'render',
      auto,
      groupLayouts,
      bindings,
      getBindGroupLayout(index: number) {
        const g = groupLayouts[index];
        if (!g) throw new Error(`${label}: no bind group layout at index ${index}`);
        return g;
      },
    };
  }

  const createComputePipeline = vi.fn(buildComputePipeline);
  const createComputePipelineAsync = vi.fn(async (desc: GPUComputePipelineDescriptor) => buildComputePipeline(desc));
  const createRenderPipeline = vi.fn(buildRenderPipeline);
  const createRenderPipelineAsync = vi.fn(async (desc: GPURenderPipelineDescriptor) => buildRenderPipeline(desc));

  const createBindGroup = vi.fn((desc: GPUBindGroupDescriptor): StrictBindGroup => {
    const label = desc.label ?? 'bind-group';
    const layout = desc.layout as unknown as StrictBindGroupLayout;
    if (!layout || !(layout.entries instanceof Map)) {
      throw new Error(`${label}: invalid bind group layout`);
    }
    const entries = new Map<number, StrictBindGroupEntry>();
    for (const item of desc.entries) {
      const expected = layout.entries.get(item.binding);
      if (!expected) {
        throw new Error(`${label}: binding ${item.binding} is not declared in layout '${layout.label}'`);
      }
      if (entries.has(item.binding)) {
        throw new Error(`${label}: duplicate binding ${item.binding}`);
      }
      if (expected.kind === 'uniform' || expected.kind === 'read-only-storage' || expected.kind === 'storage') {
        const res = item.resource as GPUBufferBinding;
        const buf = res?.buffer as unknown as StrictBuffer | undefined;
        if (!buf) throw new Error(`${label}: binding ${item.binding} requires a buffer resource`);
        if (buf.destroyed) throw new Error(`${label}: binding ${item.binding} references destroyed buffer '${buf.label}'`);
        const offset = res.offset ?? 0;
        const size = res.size ?? (buf.size - offset);
        if (expected.kind === 'uniform') {
          if (!(buf.usage & STRICT_BUFFER_USAGE.UNIFORM)) {
            throw new Error(`${label}: binding ${item.binding} buffer '${buf.label}' lacks GPUBufferUsage.UNIFORM`);
          }
          if (offset % limits.minUniformBufferOffsetAlignment !== 0) {
            throw new Error(`${label}: binding ${item.binding} uniform offset ${offset} not aligned to ${limits.minUniformBufferOffsetAlignment}`);
          }
          if (size > limits.maxUniformBufferBindingSize) {
            throw new Error(`${label}: binding ${item.binding} uniform size ${size} exceeds maxUniformBufferBindingSize (${limits.maxUniformBufferBindingSize})`);
          }
        } else {
          if (!(buf.usage & STRICT_BUFFER_USAGE.STORAGE)) {
            throw new Error(`${label}: binding ${item.binding} buffer '${buf.label}' lacks GPUBufferUsage.STORAGE`);
          }
          if (offset % limits.minStorageBufferOffsetAlignment !== 0) {
            throw new Error(`${label}: binding ${item.binding} storage offset ${offset} not aligned to ${limits.minStorageBufferOffsetAlignment}`);
          }
          if (size > limits.maxStorageBufferBindingSize) {
            throw new Error(`${label}: binding ${item.binding} storage size ${size} exceeds maxStorageBufferBindingSize (${limits.maxStorageBufferBindingSize})`);
          }
        }
        if (!(size > 0) || offset < 0 || offset + size > buf.size) {
          throw new Error(`${label}: binding ${item.binding} range [${offset}, ${offset + size}) out of bounds for buffer '${buf.label}' (${buf.size} B)`);
        }
        if (expected.minSize > 0 && size < expected.minSize) {
          throw new Error(`${label}: binding ${item.binding} size ${size} is smaller than required ${expected.minSize} B`);
        }
        entries.set(item.binding, { binding: item.binding, buffer: buf, offset, size });
      } else {
        entries.set(item.binding, { binding: item.binding, offset: 0, size: 0 });
      }
    }
    for (const binding of layout.entries.keys()) {
      if (!entries.has(binding)) {
        throw new Error(`${label}: missing required binding ${binding} from layout '${layout.label}'`);
      }
    }
    return { label, layout, entries };
  });

  const recorded = new Set<StrictBuffer>();
  function validatePassBindings(pipeline: StrictPipeline | undefined, groups: (StrictBindGroup | undefined)[], action: string): void {
    if (!pipeline) throw new Error(`${action}: no pipeline set`);
    for (let g = 0; g < pipeline.groupLayouts.length; g++) {
      const expected = pipeline.groupLayouts[g]!;
      if (expected.entries.size === 0) continue;
      const bound = groups[g];
      if (!bound) throw new Error(`${pipeline.label}: bind group ${g} not set before ${action}`);
      if (!layoutsCompatible(expected, bound.layout)) {
        throw new Error(`${pipeline.label}: bind group '${bound.label}' (layout '${bound.layout.label}') is incompatible with pipeline layout '${expected.label}' at group ${g}`);
      }
      for (const entry of bound.entries.values()) {
        if (entry.buffer?.destroyed) {
          throw new Error(`${pipeline.label}: bound buffer '${entry.buffer.label}' was destroyed before ${action}`);
        }
        if (entry.buffer) recorded.add(entry.buffer);
      }
    }
    for (const res of pipeline.bindings) {
      if (res.minSize <= 0) continue;
      const entry = groups[res.group]?.entries.get(res.binding);
      if (entry && entry.size < res.minSize) {
        throw new Error(`${pipeline.label}: bound buffer at @group(${res.group}) @binding(${res.binding}) is ${entry.size} B, smaller than shader '${res.name}' (${res.minSize} B)`);
      }
    }
  }

  function validateDynamicOffsets(group: StrictBindGroup, dynamicOffsets?: readonly number[]): void {
    const dynEntries = [...group.layout.entries.values()]
      .filter(e => e.hasDynamicOffset)
      .sort((a, b) => a.binding - b.binding);
    const given = dynamicOffsets ? Array.from(dynamicOffsets) : [];
    if (given.length !== dynEntries.length) {
      throw new Error(`${group.label}: expected ${dynEntries.length} dynamic offsets, got ${given.length}`);
    }
    for (let i = 0; i < dynEntries.length; i++) {
      const layoutEntry = dynEntries[i]!;
      const boundEntry = group.entries.get(layoutEntry.binding)!;
      const dyn = given[i]!;
      const align = layoutEntry.kind === 'uniform' ? limits.minUniformBufferOffsetAlignment : limits.minStorageBufferOffsetAlignment;
      if (dyn < 0 || dyn % align !== 0) {
        throw new Error(`${group.label}: binding ${layoutEntry.binding} dynamic offset ${dyn} is not aligned to ${align}`);
      }
      if (boundEntry.buffer && boundEntry.offset + dyn + boundEntry.size > boundEntry.buffer.size) {
        throw new Error(`${group.label}: binding ${layoutEntry.binding} dynamic range [${boundEntry.offset + dyn}, ${boundEntry.offset + dyn + boundEntry.size}) exceeds buffer '${boundEntry.buffer.label}' (${boundEntry.buffer.size} B)`);
      }
    }
  }

  const drawSpy = vi.fn();
  const beginComputePass = vi.fn(() => {
    let active: StrictPipeline | undefined;
    const groups: (StrictBindGroup | undefined)[] = [];
    return {
      setPipeline: vi.fn((pipe: StrictPipeline) => {
        if (pipe.kind !== 'compute') throw new Error(`Compute pass received non-compute pipeline '${pipe.label}'`);
        active = pipe;
      }),
      setBindGroup: vi.fn((index: number, group: StrictBindGroup, dynamicOffsets?: readonly number[]) => {
        if (index < 0 || index >= limits.maxBindGroups) throw new Error(`setBindGroup index ${index} out of range`);
        validateDynamicOffsets(group, dynamicOffsets);
        groups[index] = group;
      }),
      dispatchWorkgroups: vi.fn((x: number, y = 1, z = 1) => {
        if (x > limits.maxComputeWorkgroupsPerDimension || y > limits.maxComputeWorkgroupsPerDimension || z > limits.maxComputeWorkgroupsPerDimension) {
          throw new Error(`${active?.label ?? 'compute'}: workgroups (${x}, ${y}, ${z}) exceed maxComputeWorkgroupsPerDimension (${limits.maxComputeWorkgroupsPerDimension})`);
        }
        validatePassBindings(active, groups, 'dispatchWorkgroups');
        dispatches.push({ label: active!.label, workgroups: [x, y, z] });
      }),
      end: vi.fn(),
    };
  });

  const beginRenderPass = vi.fn(() => {
    let active: StrictPipeline | undefined;
    const groups: (StrictBindGroup | undefined)[] = [];
    return {
      setViewport: vi.fn(),
      setScissorRect: vi.fn(),
      setPipeline: vi.fn((pipe: StrictPipeline) => {
        if (pipe.kind !== 'render') throw new Error(`Render pass received non-render pipeline '${pipe.label}'`);
        active = pipe;
      }),
      setBindGroup: vi.fn((index: number, group: StrictBindGroup, dynamicOffsets?: readonly number[]) => {
        if (index < 0 || index >= limits.maxBindGroups) throw new Error(`setBindGroup index ${index} out of range`);
        validateDynamicOffsets(group, dynamicOffsets);
        groups[index] = group;
      }),
      draw: vi.fn((vertices: number, instances = 1) => {
        validatePassBindings(active, groups, 'draw');
        draws.push({ label: active!.label, vertices, instances });
        drawSpy(vertices, instances);
      }),
      end: vi.fn(),
    };
  });

  const encoder = {
    beginComputePass,
    beginRenderPass,
    clearBuffer: vi.fn((buffer: StrictBuffer) => {
      if (buffer.destroyed) throw new Error(`clearBuffer: buffer '${buffer.label}' is destroyed`);
      if (!(buffer.usage & STRICT_BUFFER_USAGE.COPY_DST)) throw new Error(`clearBuffer: buffer '${buffer.label}' lacks COPY_DST`);
      new Uint8Array(buffer.data).fill(0);
    }),
    copyBufferToBuffer: vi.fn((src: StrictBuffer, srcOffset: number, dst: StrictBuffer, dstOffset: number, size: number) => {
      if (src.destroyed) throw new Error(`copyBufferToBuffer: source '${src.label}' is destroyed`);
      if (dst.destroyed) throw new Error(`copyBufferToBuffer: destination '${dst.label}' is destroyed`);
      if (!(src.usage & STRICT_BUFFER_USAGE.COPY_SRC)) throw new Error(`copyBufferToBuffer: source '${src.label}' lacks COPY_SRC`);
      if (!(dst.usage & STRICT_BUFFER_USAGE.COPY_DST)) throw new Error(`copyBufferToBuffer: destination '${dst.label}' lacks COPY_DST`);
      recorded.add(src).add(dst);
      if (srcOffset % 4 !== 0 || dstOffset % 4 !== 0 || size % 4 !== 0) {
        throw new Error(`copyBufferToBuffer: offsets and size must be 4-byte aligned (${srcOffset}, ${dstOffset}, ${size})`);
      }
      if (srcOffset < 0 || dstOffset < 0 || size < 0 || srcOffset + size > src.size || dstOffset + size > dst.size) {
        throw new Error(`copyBufferToBuffer: range out of bounds (src ${src.size} B, dst ${dst.size} B, size ${size} B)`);
      }
      if (options.stats && dst.label === 'Light stats readback') return;
      new Uint8Array(dst.data, dstOffset, size).set(new Uint8Array(src.data, srcOffset, size));
    }),
    copyTextureToTexture: vi.fn(),
    copyTextureToBuffer: vi.fn(),
    resolveQuerySet: vi.fn(),
    finish: vi.fn(() => []),
  };

  const write = vi.fn((buffer: StrictBuffer, bufferOffset: number, data: BufferSource, dataOffset = 0, size?: number) => {
    if (buffer.destroyed) throw new Error(`writeBuffer: buffer '${buffer.label}' is destroyed`);
    if (!(buffer.usage & STRICT_BUFFER_USAGE.COPY_DST)) throw new Error(`writeBuffer: buffer '${buffer.label}' lacks GPUBufferUsage.COPY_DST`);
    const isView = ArrayBuffer.isView(data);
    const elemBytes = isView ? (data as Uint8Array).BYTES_PER_ELEMENT ?? 1 : 1;
    const byteOffset = (isView ? data.byteOffset : 0) + dataOffset * elemBytes;
    const byteLength = size === undefined ? data.byteLength - dataOffset * elemBytes : size * elemBytes;
    if (bufferOffset % 4 !== 0 || byteLength % 4 !== 0) {
      throw new Error(`writeBuffer: '${buffer.label}' offset (${bufferOffset}) and size (${byteLength}) must be 4-byte aligned`);
    }
    if (bufferOffset < 0 || byteLength < 0 || bufferOffset + byteLength > buffer.size) {
      throw new Error(`writeBuffer: '${buffer.label}' write [${bufferOffset}, ${bufferOffset + byteLength}) exceeds buffer size ${buffer.size}`);
    }
    const raw = isView ? data.buffer : data;
    new Uint8Array(buffer.data, bufferOffset, byteLength).set(new Uint8Array(raw, byteOffset, byteLength));
    writtenBytesByLabel.set(buffer.label, (writtenBytesByLabel.get(buffer.label) ?? 0) + byteLength);
  });

  const submit = vi.fn(() => {
    const gone = [...recorded].find(buffer => buffer.destroyed);
    recorded.clear();
    if (gone) throw new Error(`[Buffer "${gone.label}"] used in submit while destroyed`);
  });
  const texture = { createView: () => ({}), destroy: vi.fn() };
  const context = { configure: vi.fn(), unconfigure: vi.fn(), getCurrentTexture: () => texture };
  const canvas = { width: 0, height: 0, getContext: (kind: string) => kind === 'webgpu' ? context : null } as unknown as HTMLCanvasElement;

  const device = {
    lost: new Promise(() => {}),
    features,
    limits,
    addEventListener: vi.fn(),
    destroy: vi.fn(),
    pushErrorScope: vi.fn(),
    popErrorScope: async () => null,
    createShaderModule,
    createBindGroupLayout,
    createPipelineLayout,
    createComputePipeline,
    createComputePipelineAsync,
    createRenderPipeline,
    createRenderPipelineAsync,
    createBuffer: buffers,
    createBindGroup,
    createTexture: ({ size }: { size: number[] }) => ({ ...texture, width: size[0], height: size[1] }),
    createSampler: () => ({}),
    createCommandEncoder: () => encoder,
    createQuerySet: () => ({ destroy: vi.fn() }),
    queue: { submit, writeBuffer: write, writeTexture: vi.fn(), onSubmittedWorkDone: async () => {} },
  };
  const requestAdapter = vi.fn(async () => ({ limits, features, info: { vendor: 'strict-twin', architecture: 'strict' }, requestDevice: async () => device }));
  const gpu = { requestAdapter, getPreferredCanvasFormat: () => 'bgra8unorm' as GPUTextureFormat };
  if (options.stubGlobals !== false) {
    vi.stubGlobal('navigator', { gpu });
  }
  const worker = options.stubGlobals !== false ? stubRecordingWorker<BareRequest, BareAnswer>() : undefined;

  return {
    gpu,
    context,
    canvas,
    device: device as unknown as GPUDevice,
    encoder,
    buffers,
    write,
    submit,
    draw: drawSpy,
    draws,
    dispatches,
    computePipelines,
    renderPipelines,
    beginComputePass,
    beginRenderPass,
    createComputePipelineAsync,
    createRenderPipelineAsync,
    writtenBytesByLabel,
    sent: worker?.sent ?? [],
    deliver: worker?.deliver ?? (() => {}),
    requestAdapter,
  };
}
