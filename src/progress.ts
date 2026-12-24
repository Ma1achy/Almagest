/** How far something is that the visitor waits for. True amounts only; whoever does the work says them, the interface draws them (ui/wait.ts). */
export type Step = 'load' | 'make' | 'prepare' | 'ground';
export interface Progress {
  step: Step; done: number; of: number;
  /** As sent over the network: here, and all of it. */ megabytes?: [number, number];
  /** This file did not come. `retry` asks for it again and goes on with what is there. */ failed?: { file: string; retry: () => void };
}
/** Comes with the engine's own news (gpu/context.ts), as `progress`. */
export function tellProgress(progress: Progress): void {
  if (typeof CustomEvent !== 'undefined') globalThis.dispatchEvent?.(new CustomEvent('almagest:engine', { detail: { state: 'running', text: '', progress } }));
}
