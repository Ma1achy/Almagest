import { broken } from '../../core/result';
import type { Progress } from '../../core/progress';

export type Status = (message: string, act?: () => void, label?: string) => void;
export type EngineState = 'starting' | 'running' | 'recovering' | 'stopped';
export interface EngineNews { state: EngineState; text: string; act?: () => void; label?: string;   seconds?: number;   note?: string;   progress?: Progress }
export const ENGINE_EVENT = 'almagest:engine';
export type Phase = 'starting' | 'ready' | 'reconnecting' | 'failed' | 'closed';
export type Fault = 'unknown' | 'destroy' | 'adapter' | 'fallback' | 'limits' | 'pipeline' |
  'canvas' | 'hdr' | 'oom' | 'heap' | 'map' | 'slow';

/** The render size for a canvas: device limits, the quality tier and a learned safe area (pixels). */
export function viewport(width: number, height: number, limits: GPUSupportedLimits, tier: number, maxArea = Infinity) {
  if (![width, height].every(Number.isFinite)) broken('Invalid canvas dimensions');
  width = Math.max(64, width);
  height = Math.max(64, height);
  const side = Math.min(limits.maxTextureDimension2D, 8192);
  const budget = Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize, 128 << 20) / (16 * 2 ** tier);
  const scale = Math.min(1 / 1.5 ** tier, side / width, side / height, Math.sqrt(budget / (width * height)),
    Math.sqrt(maxArea / (width * height)));
  const w = Math.max(64, Math.floor(width * scale));
  const stride = Math.ceil(w / 16) * 16;
  return {width: w, height: Math.max(64, Math.min(Math.floor(budget / stride), Math.floor(height * scale)))};
}

export class MemoryPressure extends Error {}

export class DeviceLoss extends Error {
  constructor(readonly reason: GPUDeviceLostReason, readonly detail: string) {
    super(`Graphics device lost (${reason})${detail ? `: ${detail}` : ''}`);
  }
}

export class Refused extends Error {
  constructor(readonly where: string, readonly detail: string) {
    super(`${where || 'A command'} failed: ${detail}`);
  }
}

export const GOOD_MS = 10 * 60_000;
export const BACK_MS = 3 * 60_000;
/** Clean drawing of the whole scene after which the count of attempts begins anew. The first frames say nothing: the march is not in them. */
export const STEADY_MS = 30_000;
