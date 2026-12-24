/**
 * `?record` (or `?record=90`, in seconds): writes down a minute of ordinary use and offers it as a file. Nothing is sent anywhere, and
 * nothing of the person, the address or the scene goes into it: only what the machine is, how long frames took and what went wrong.
 */
import { workerFaults } from '../core/spawn';
import { ENGINE_EVENT, type EngineNews } from '../photometric/gpu/context';
import type { PhotometricGalaxyRenderer } from '../photometric/renderer';

const MOST = 200, LIMITS = ['maxTextureDimension2D', 'maxTextureDimension3D', 'maxTextureArrayLayers', 'maxBufferSize', 'maxStorageBufferBindingSize', 'maxUniformBufferBindingSize',
  'maxStorageBuffersPerShaderStage', 'maxStorageTexturesPerShaderStage', 'maxSampledTexturesPerShaderStage', 'maxComputeWorkgroupStorageSize', 'maxComputeInvocationsPerWorkgroup',
  'maxComputeWorkgroupSizeX', 'maxComputeWorkgroupsPerDimension', 'minUniformBufferOffsetAlignment', 'minStorageBufferOffsetAlignment'] as const;
/** Without addresses and places of files. */
export const plain = (text: string) => text.replace(/\b(?:https?|file|blob|data):[^\s)'"]+/g, '<address>').replace(/(?:[A-Z]:\\|\/(?:Users|home)\/)[^\s)'"]+/gi, '<path>').slice(0, 1500);
/** Percentiles of times in ms. */
export function spread(ms: readonly number[]) {
  const s = [...ms].sort((a, b) => a - b), at = (q: number) => s.length ? Math.round(10 * s[Math.min(s.length - 1, Math.floor(q * s.length))]!) / 10 : null;
  return { count: s.length, median: at(.5), p95: at(.95), p99: at(.99), longest: at(1) };
}
/** Milliseconds from the opening of the page. */
export const startTimes = () => Object.fromEntries((performance.getEntriesByType?.('mark') ?? []).filter(m => m.name.startsWith('engine: ')).reverse().map(m => [m.name.slice(8), Math.round(m.startTime)]));
const limitsOf = (of?: GPUSupportedLimits) => of ? Object.fromEntries(LIMITS.map(k => [k, of[k]])) : null;

export function record(renderer: PhotometricGalaxyRenderer, seconds: number, offer: (text: string, name: string) => void) {
  const { gpu } = renderer, t0 = performance.now(), now = () => Math.round(performance.now() - t0);
  const events: { at: number; what: string; text: string }[] = [], every: object[] = [], between: number[] = []; let left = 0, last = 0, drawn = gpu.frames, end = false;
  const note = (what: string, text: string) => { if (events.length < MOST) events.push({ at: now(), what, text: plain(text) }); else left++; };
  const news = (e: Event) => { const { state, text, progress } = (e as CustomEvent<EngineNews>).detail; if (!progress) note(`engine ${state}`, text); };
  const error = (e: ErrorEvent) => note('error', e.message), refused = (e: PromiseRejectionEvent) => note('unhandled', e.reason instanceof Error ? e.reason.message : String(e.reason));
  addEventListener(ENGINE_EVENT, news); addEventListener('error', error); addEventListener('unhandledrejection', refused);
  const real = { error: console.error, warn: console.warn };
  for (const k of ['error', 'warn'] as const) console[k] = (...a: unknown[]) => { note(k, a.map(x => x instanceof Error ? x.stack ?? x.message : String(x)).join(' ')); real[k].apply(console, a); };
  // A frame counts when the device has given one back since the last tick; a still view gives none and is not a slow one.
  const tick = (t: number) => { if (end) return; if (gpu.frames !== drawn) { if (last && gpu.frames > drawn && t - last < 10_000) between.push(t - last); last = t; drawn = gpu.frames; } else if (t - last > 1000) last = 0; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const look = () => { const f = gpu.faults, m = gpu.memory?.snapshot(); return { at: now(), frames: gpu.frames, state: gpu.engine.state, devices: gpu.devices, rebuilds: gpu.rebuilds, reliefs: gpu.reliefs, refused: f.refused, dropped: f.dropped, passesOut: f.passesOut, reasons: f.reasons, stopped: f.stopped,
    tier: gpu.lease?.tier ?? null, area: gpu.renderArea, gpuBytes: m?.liveBytes ?? null, peakBytes: m?.peakBytes ?? null, passes: renderer.lastGpuPassTimings ?? null }; };
  const clock = setInterval(() => every.push(look()), 5000);
  const machine = () => { const { adapter } = gpu, i = adapter?.info; return { browser: navigator.userAgent, cores: navigator.hardwareConcurrency ?? null, screen: [screen.width, screen.height, devicePixelRatio],
    adapter: i ? { vendor: i.vendor, architecture: i.architecture, device: i.device, description: i.description } : null, features: adapter ? [...adapter.features].sort() : [], adapterLimits: limitsOf(adapter?.limits), deviceLimits: limitsOf(renderer.device?.limits) }; };
  setTimeout(() => {
    end = true; clearInterval(clock); console.error = real.error; console.warn = real.warn;
    removeEventListener(ENGINE_EVENT, news); removeEventListener('error', error); removeEventListener('unhandledrejection', refused);
    const source = typeof __ALMAGEST_BUILD_SOURCE__ === 'object' ? __ALMAGEST_BUILD_SOURCE__ : null;
    offer(JSON.stringify({ kind: 'engine recording', version: 1, build: source, seconds, machine: machine(), start: startTimes(), frameMs: spread(between), events, eventsLeftOut: left, faults: gpu.faults.log, workers: workerFaults, every: [...every, look()] }, null, 1), 'engine-recording.json');
  }, seconds * 1000);
}

/** A line with a button that saves the file. */
export function offerFile(text: string, name: string) {
  const line = document.createElement('div'), save = document.createElement('a'), away = document.createElement('button');
  line.id = 'recording'; line.style.cssText = 'position:fixed;right:12px;bottom:12px;padding:10px 12px;background:rgba(0,0,0,.8);color:#eee;font:13px/1.4 system-ui,sans-serif;z-index:1000;border-radius:6px';
  save.textContent = 'Save recording'; save.download = name; save.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); save.style.cssText = 'color:#fff;margin:0 10px'; away.textContent = 'Close';
  away.onclick = () => { URL.revokeObjectURL(save.href); line.remove(); }; line.append('The recording is finished. It stays on this machine until you save it.', save, away); document.body.append(line);
}
