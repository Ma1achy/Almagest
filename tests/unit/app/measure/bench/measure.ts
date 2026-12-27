import { GCProfiler, getHeapStatistics } from 'node:v8';

export const FRAMES = 1000;
export function bytesPerFrame(frame: (i: number) => void, warm?: number) {
  grown(() => {}, warm);
  return Math.max(0, grown(frame, warm) - grown(() => {}, warm));
}
function grown(frame: (i: number) => void, warm = 20000): number {
  const gc = (globalThis as { gc?: () => void }).gc;
  if (!gc) throw Error('Run with --expose-gc');
  for (let i = 0; i < warm; i++) frame(i % FRAMES);
  let least = Infinity;
  for (let run = 0, whole = 0; whole < 3 && run < 12; run++) {
    gc(); gc();
    const watch = new GCProfiler();
    watch.start();
    const before = getHeapStatistics().used_heap_size;
    for (let i = 0; i < FRAMES; i++) frame(i);
    const after = getHeapStatistics().used_heap_size;
    if (watch.stop().statistics.length) continue;
    whole++;
    least = Math.min(least, (after - before) / FRAMES);
  }
  return least;
}
