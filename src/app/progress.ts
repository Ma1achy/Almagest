/** How far the start is. True amounts only; whoever does the work says them, the interface draws them (ui/wait.ts). Later waits are not shown: the picture before stays. */
export type Step = 'load' | 'make' | 'prepare';
export interface Progress {
  step: Step; done: number; of: number;
  /** As sent over the network: here, and all of it. */ megabytes?: [number, number];
  /** This file did not come. `retry` asks for it again and goes on with what is there. */ failed?: { file: string; retry: () => void };
}
/** Comes with the engine's own news (engine/gpu/context.ts), as `progress`. */
export function tellProgress(progress: Progress): void {
  if (typeof CustomEvent !== 'undefined') globalThis.dispatchEvent?.(new CustomEvent('almagest:engine', { detail: { state: 'running', text: '', progress } }));
}
