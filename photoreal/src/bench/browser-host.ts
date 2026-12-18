// The web benchmark host: display callbacks, the clock and the device record
// from the browser. Nothing here leaves the page.

import type { PhotometricGalaxyRenderer } from '../photometric/renderer';
import type { BenchHost } from './runner';
import type { BuildRecord, DeviceRecord } from './schema';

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
  constructor(private readonly renderer: PhotometricGalaxyRenderer, private readonly backend: string) {}

  now() { return performance.now(); }

  nextFrame() { return new Promise<number>(resolve => requestAnimationFrame(resolve)); }

  hidden() { return document.hidden; }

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
