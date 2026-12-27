import type { Progress as StartProgress } from '../core/progress';
/** Comes with the engine's own news (engine/gpu/context.ts), as `progress`. */
export function tellProgress(progress: StartProgress): void {
  if (typeof CustomEvent !== 'undefined') globalThis.dispatchEvent?.(new CustomEvent('almagest:engine', { detail: { state: 'running', text: '', progress } }));
}

export type Progress = Parameters<typeof tellProgress>[0];
