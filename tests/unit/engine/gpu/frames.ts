import { vi } from 'vitest';

export function simulateFrames() {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(performance.now()), 10));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
}
