/** Bytes that a frame leaves on the heap, garbage included: nothing is collected while the frames run, so what was allocated is still counted. */
import { GCProfiler, getHeapStatistics } from 'node:v8';

export const FRAMES = 1000;
/** What the measuring itself leaves, taken off. */
export function bytesPerFrame(frame: (i: number) => void, warm?: number) {
  // The first measuring of all makes things of its own.
  grown(() => {}, warm);
  return Math.max(0, grown(frame, warm) - grown(() => {}, warm));
}
function grown(frame: (i: number) => void, warm = 20000): number {
  const gc = (globalThis as { gc?: () => void }).gc;
  if (!gc) throw Error('Run with --expose-gc');
  for (let i = 0; i < warm; i++) frame(i % FRAMES);
  // The smallest of a few runs: what the compiler makes for itself comes once, what a frame makes comes every time.
  let least = Infinity;
  for (let run = 0; run < 3; run++) {
    gc(); gc();
    const watch = new GCProfiler();
    watch.start();
    const before = getHeapStatistics().used_heap_size;
    for (let i = 0; i < FRAMES; i++) frame(i);
    const after = getHeapStatistics().used_heap_size;
    // A collection inside the run means that far more was made than the young heap holds.
    least = Math.min(least, watch.stop().statistics.length ? Infinity : (after - before) / FRAMES);
  }
  return least;
}
