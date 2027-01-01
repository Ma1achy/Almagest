import { isMobile } from '../runtime/browser';

// source: OURS, a browser that does not tell its cores is taken for one of four
export const cores = (): number => globalThis.navigator?.hardwareConcurrency ?? 4;

export function handCount(of = cores(), mobile = isMobile()): number {
  const pageThreads = of > 8 ? 4 : mobile || of > 4 ? 2 : 1;
  return Math.max(1, of - pageThreads);
}
