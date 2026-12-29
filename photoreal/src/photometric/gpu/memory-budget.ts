// A heuristic budget for tracked GPU bytes, shared by the renderer's caches
// and the benchmark. Browsers do not expose GPU memory: half of
// navigator.deviceMemory where available (Chromium caps it at 8 GB), else
// 1.5 GB on phones and tablets (iOS ends a WebContent process well below
// physical memory) and 4 GB on desktops.

export interface DeviceMemoryBudget {
  budgetBytes: number;
  source: string;
  mobile: boolean;
}

const GB = 1 << 30;

export function deviceMemoryBudget(): DeviceMemoryBudget {
  const nav = (globalThis.navigator ?? {}) as Partial<Navigator> & {deviceMemory?: number};
  const agent = nav.userAgent ?? '';
  const mobile = /iPhone|iPad|iPod|Android|Mobile/i.test(agent) ||
    (/Macintosh/.test(agent) && (nav.maxTouchPoints ?? 0) > 1);
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0) {
    return {budgetBytes: nav.deviceMemory * GB / 2, source: `half of navigator.deviceMemory (${nav.deviceMemory} GB)`, mobile};
  }
  return mobile
    ? {budgetBytes: 1.5 * GB, source: 'mobile default (no deviceMemory)', mobile}
    : {budgetBytes: 4 * GB, source: 'desktop default (no deviceMemory)', mobile};
}

/** The JavaScript heap is over 70% of its limit (Chromium reports it; elsewhere never). */
export function heapPressured(): boolean {
  const memory = (globalThis.performance as Performance & {memory?: {usedJSHeapSize?: number; jsHeapSizeLimit?: number}})?.memory;
  const used = memory?.usedJSHeapSize, limit = memory?.jsHeapSizeLimit;
  return typeof used === 'number' && typeof limit === 'number' && limit > 0 && used > .7 * limit;
}
