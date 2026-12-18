// The web benchmark host: display callbacks, the clock and the device record
// from the browser. Nothing here leaves the page.

import type { PhotometricGalaxyRenderer } from '../photometric/renderer';
import type { BenchHost } from './runner';
import type { BuildRecord, DeviceRecord, MemoryBudget } from './schema';

const text = (value: unknown) => typeof value === 'string' && value ? value : null;

function limits(source: GPUSupportedLimits | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!source) return out;
  // Limits are prototype getters, so for...in reaches them where Object.keys would not.
  for (const key in source) {
    const value = (source as unknown as Record<string, unknown>)[key];
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
  }
  return out;
}

export class BrowserHost implements BenchHost {
  // Display callbacks stop while the page is hidden, so latch any hiding between them.
  private wasHidden = false;

  constructor(private readonly renderer: PhotometricGalaxyRenderer, private readonly backend: string) {
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.wasHidden = true; });
  }

  now() { return performance.now(); }

  nextFrame() { return new Promise<number>(resolve => requestAnimationFrame(resolve)); }

  hidden() {
    const hidden = this.wasHidden || document.hidden;
    this.wasHidden = false;
    return hidden;
  }

  /**
   * A heuristic budget for tracked GPU bytes. Browsers do not expose GPU
   * memory: half of navigator.deviceMemory where available (Chromium caps
   * it at 8 GB), else 1.5 GB on phones and tablets (iOS ends a WebContent
   * process well below physical memory) and 4 GB on desktops.
   * ?benchBudgetMB=<n> overrides it; 0 disables the check. On phones and
   * tablets a larger canvas is also skipped when its projected GPU time per
   * frame exceeds 1.5 s (iOS may end long GPU work); ?benchMaxGpuMs=<n>
   * overrides that, 0 disables it.
   */
  memoryBudget(): Omit<MemoryBudget, 'baseBytes' | 'perPixelBytes'> {
    const nav = navigator as Navigator & {deviceMemory?: number};
    const mobile = /iPhone|iPad|iPod|Android|Mobile/i.test(nav.userAgent) ||
      (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);
    const heap = (performance as Performance & {memory?: {jsHeapSizeLimit?: number}}).memory?.jsHeapSizeLimit;
    const jsHeapLimitBytes = typeof heap === 'number' ? heap : null;
    const params = new URLSearchParams(location.search);
    const gpuOverride = params.get('benchMaxGpuMs');
    const frameGpuBudgetMs = gpuOverride !== null && Number.isFinite(Number(gpuOverride))
      ? Number(gpuOverride) > 0 ? Number(gpuOverride) : null
      : mobile ? 1500 : null;
    const common = {mobile, jsHeapLimitBytes, frameGpuBudgetMs};
    const override = params.get('benchBudgetMB');
    const gb = 1 << 30;
    if (override !== null && Number.isFinite(Number(override))) {
      const mbs = Number(override);
      return {budgetBytes: mbs > 0 ? mbs * (1 << 20) : null, source: 'benchBudgetMB URL parameter', ...common};
    }
    if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0) {
      return {budgetBytes: nav.deviceMemory * gb / 2, source: `half of navigator.deviceMemory (${nav.deviceMemory} GB)`, ...common};
    }
    return mobile
      ? {budgetBytes: 1.5 * gb, source: 'mobile default (no deviceMemory)', ...common}
      : {budgetBytes: 4 * gb, source: 'desktop default (no deviceMemory)', ...common};
  }

  view() {
    return {width: Math.max(256, window.innerWidth), height: Math.max(256, window.innerHeight), dpr: devicePixelRatio};
  }

  build(): BuildRecord {
    const src = __ROSSE_BUILD_SOURCE__;
    return {
      app: 'rosse-photoreal', version: __ROSSE_VERSION__,
      commit: src.mode === 'build' ? src.commit : null,
      dirty: src.mode === 'build' ? src.dirty : null,
      mode: src.mode, platform: 'web',
    };
  }

  device(): DeviceRecord {
    const gpu = this.renderer.gpu;
    const adapter = gpu.adapter;
    const device = this.renderer.device;
    const info = adapter?.info;
    const adapterFeatures = adapter ? [...adapter.features].sort() : [];
    const nav = navigator as Navigator & {deviceMemory?: number; userAgentData?: {platform?: string}};
    const telemetry = gpu.telemetry;
    return {
      backend: this.backend,
      adapter: info ? {
        vendor: text(info.vendor), architecture: text(info.architecture), device: text(info.device),
        description: text(info.description),
        isFallbackAdapter: typeof (info as {isFallbackAdapter?: boolean}).isFallbackAdapter === 'boolean'
          ? (info as {isFallbackAdapter?: boolean}).isFallbackAdapter! : null,
      } : null,
      adapterFeatures,
      deviceFeatures: device ? [...device.features].sort() : [],
      limits: limits(adapter?.limits),
      deviceLimits: limits(device?.limits),
      shaderF16: adapter ? adapter.features.has('shader-f16') : null,
      subgroups: adapter ? adapter.features.has('subgroups') : null,
      timestampQuery: device ? device.features.has('timestamp-query') : null,
      gpuTier: telemetry.gpuTier,
      reducedFeatures: telemetry.reducedFeatures,
      devicePixelRatio: devicePixelRatio,
      cssWidth: window.innerWidth,
      cssHeight: window.innerHeight,
      refreshHz: null,
      userAgent: text(nav.userAgent),
      platform: text(nav.userAgentData?.platform) ?? text(nav.platform),
      hardwareConcurrency: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
      deviceMemoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    };
  }
}
