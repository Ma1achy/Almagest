/**
 * What the engine holds on a graphics card, counted without one: the real renderer on a device that only keeps books. Every size is asked for as on
 * a card. What is read back is zero, so what a shader would have found (a front's radius, a star's exposure) does not steer anything here.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { vi } from 'vitest';
import { PhotometricGalaxyRenderer } from '../../src/engine/renderer';
import { defaultSessionState, RendererSession } from '../../src/session/renderer-session';

for (const name of ['GPUBufferUsage', 'GPUTextureUsage', 'GPUShaderStage', 'GPUMapMode', 'GPUColorWrite']) (globalThis as Record<string, unknown>)[name] ??= new Proxy({}, { get: () => 0 });
class Made { label = ''; destroy() { /* The tracker hears it. */ } }
class Texture extends Made {
  width: number; height: number; depthOrArrayLayers: number; format: string; mipLevelCount: number;
  constructor(d: { size: number[]; format: string; label?: string; mipLevelCount?: number }) { super(); this.label = d.label ?? ''; [this.width, this.height = 1, this.depthOrArrayLayers = 1] = d.size as [number, number, number]; this.format = d.format; this.mipLevelCount = d.mipLevelCount ?? 1; }
  createView() { return { of: this }; }
}
class Buffer_ extends Made {
  size: number; mapState = 'unmapped'; private bytes?: ArrayBuffer;
  constructor(d: { size: number; label?: string }) { super(); this.size = d.size; this.label = d.label ?? ''; }
  mapAsync() { return Promise.resolve(); } unmap() { this.bytes = undefined; } getMappedRange(_ = 0, n = this.size) { return this.bytes ??= new ArrayBuffer(n); }
}
/** Takes every command. */
const nothing: () => object = () => new Proxy({}, { get: (_, k) => k === 'then' ? undefined : k === 'finish' ? () => ({}) : /^begin/.test(String(k)) ? nothing : () => undefined, set: () => true });
function device() {
  const pipe = () => ({ getBindGroupLayout: () => ({}) }), limits = { maxTextureDimension1D: 16384, maxTextureDimension2D: 16384, maxTextureDimension3D: 2048, maxTextureArrayLayers: 2048, maxBufferSize: 1 << 28, maxStorageBufferBindingSize: 1 << 27, maxUniformBufferBindingSize: 65536, minUniformBufferOffsetAlignment: 256, minStorageBufferOffsetAlignment: 256,
    maxStorageBuffersPerShaderStage: 10, maxComputeWorkgroupStorageSize: 32768, maxComputeInvocationsPerWorkgroup: 1024, maxComputeWorkgroupSizeX: 1024, maxComputeWorkgroupSizeY: 1024, maxComputeWorkgroupsPerDimension: 65535, maxSampledTexturesPerShaderStage: 16, maxStorageTexturesPerShaderStage: 8 };
  return { limits, features: new Set<string>(), lost: new Promise(() => {}), destroy() {}, addEventListener() {}, pushErrorScope() {}, popErrorScope: async () => null,
    createBuffer: (d: never) => new Buffer_(d), createTexture: (d: never) => new Texture(d), createSampler: () => ({}), createBindGroupLayout: () => ({}), createPipelineLayout: () => ({}), createBindGroup: () => ({}), createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
    createComputePipeline: pipe, createRenderPipeline: pipe, createComputePipelineAsync: async () => pipe(), createRenderPipelineAsync: async () => pipe(), createRenderBundleEncoder: nothing, createCommandEncoder: nothing, createQuerySet: () => new Made(),
    queue: { submit() {}, writeBuffer() {}, writeTexture() {}, copyExternalImageToTexture() {}, onSubmittedWorkDone: async () => undefined } };
}

export async function page(width: number, height: number, scenario?: string, profile?: { cores: number; agent: string; Worker: unknown; start(): void }) {
  const d = device(), adapter = { limits: d.limits, features: d.features, info: { vendor: 'books' }, requestDevice: async () => d };
  vi.stubGlobal('navigator', { userAgent: profile?.agent ?? 'Books', hardwareConcurrency: profile?.cores ?? 8, gpu: { requestAdapter: async () => adapter, getPreferredCanvasFormat: () => 'bgra8unorm', wgslLanguageFeatures: new Set() } });
  vi.stubGlobal('document', { getElementById: () => null, createElement: () => ({ getContext: () => null, style: {} }) });
  vi.stubGlobal('Worker', profile?.Worker);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
  // Files of the build are read from the disk.
  vi.stubGlobal('fetch', async (u: string | URL) => { const s = String(u), path = s.startsWith('file:') ? fileURLToPath(s) : s.replace(/^\/@fs/, '').replace(/^\/(src|public)\//, `${process.cwd()}/$1/`).replace(/\?.*$/, ''); const b = readFileSync(existsSync(path) ? path : `${process.cwd()}/public${path}`); return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) as unknown, text: async () => b.toString() }; });
  const screen = { configure() {}, unconfigure() {}, getConfiguration: () => null, getCurrentTexture: () => new Texture({ size: [canvas.width, canvas.height], format: 'bgra8unorm' }) };
  const canvas = { width, height, clientWidth: width, clientHeight: height, getContext: (k: string) => k === 'webgpu' ? screen : null, addEventListener() {} };
  profile?.start();
  const renderer = new PhotometricGalaxyRenderer(canvas as never), state = defaultSessionState(width, height, scenario);
  if (profile) renderer.first = state.params;
  const backend = await renderer.init();
  renderer.first = undefined;
  const session = new (RendererSession as never as new (...a: unknown[]) => RendererSession)(renderer, backend, state);
  // The scene is made here. Afterwards there are workers, which never answer: what they would make (maps of planetary nebulae, clouds) is not counted.
  const silent = () => vi.stubGlobal('Worker', class { postMessage() { /* Never answered. */ } terminate() { /* Nothing runs. */ } addEventListener() { /* Nothing comes. */ } });
  const memory = renderer.gpu.memory!;
  return { session, renderer, memory,
    /** So many pictures, with time in between for what is made beside them. */
    async draw(n: number, each?: (i: number) => void) { for (let i = 0; i < n; i++) { each?.(i); session.markDirty(); session.frame(performance.now()); await new Promise(r => setTimeout(r, 5)); } if (!profile && session.lastTelemetry) silent(); },
    async still(most = 400) { for (let i = 0; i < most; i++) { session.frame(performance.now()); await new Promise(r => setTimeout(r, 5)); if (i > 30 && session.atRest(performance.now())) return i; } return -1; } };
}
export const mb = (bytes: number) => Math.round(bytes / 1e5) / 10;
export const listed = (m: { byLabel(): { label: string; bytes: number; count: number }[] }, n = 45) => m.byLabel().slice(0, n).map(x => `${mb(x.bytes).toFixed(1).padStart(7)} ${String(x.count).padStart(4)}  ${x.label}`).join('\n');
