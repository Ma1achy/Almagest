import { GCProfiler, getHeapStatistics } from 'node:v8';

export function measureHeap() {
  const profile = new GCProfiler();
  profile.start();
  const before = getHeapStatistics().used_heap_size;
  return () => {
    const heapChangeBytes = getHeapStatistics().used_heap_size - before;
    const { statistics } = profile.stop();
    const reclaimedHeapBytes = statistics.reduce((n, { beforeGC, afterGC }) =>
      n + beforeGC.heapStatistics.usedHeapSize - afterGC.heapStatistics.usedHeapSize, 0);
    const allocated = heapChangeBytes + reclaimedHeapBytes;
    return { heapChangeBytes, allocatedHeapBytes: allocated < 0 ? null : allocated, reclaimedHeapBytes };
  };
}
