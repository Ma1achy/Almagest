import type { Live } from '../../../../session/plug/contract';

function usedBytes() {
  return (performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
}

export function measureHeap(live: Live) {
  if (live.measureHeap) return live.measureHeap();
  const before = usedBytes();
  return () => {
    const after = usedBytes();
    const heapChangeBytes = before === undefined || after === undefined ? null : after - before;
    return { heapChangeBytes, allocatedHeapBytes: null, reclaimedHeapBytes: null };
  };
}
