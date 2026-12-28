// source: ESTIMATE, GPU budget (half deviceMemory <=8 GB; 1.5 GB mobile, 4 GB desktop)

import { isMobile } from '../../../../core/runtime/browser';

export interface DeviceMemoryBudget {
  budgetBytes: number;
  source: string;
  mobile: boolean;
}

const GB = 1 << 30;

export function deviceMemoryBudget(): DeviceMemoryBudget {
  const nav = (globalThis.navigator ?? {}) as Partial<Navigator> & {deviceMemory?: number};
  const mobile = isMobile(nav);
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0) {
    return {budgetBytes: Math.min(nav.deviceMemory, 8) * GB / 2, source: `half of navigator.deviceMemory (${nav.deviceMemory} GB, at most 8 count)`, mobile};
  }
  return mobile
    ? {budgetBytes: 1.5 * GB, source: 'mobile default (no deviceMemory)', mobile}
    : {budgetBytes: 4 * GB, source: 'desktop default (no deviceMemory)', mobile};
}

export function heapPressured(): boolean {
  const memory = (globalThis.performance as Performance & {memory?: {usedJSHeapSize?: number; jsHeapSizeLimit?: number}})?.memory;
  const used = memory?.usedJSHeapSize, limit = memory?.jsHeapSizeLimit;
  return typeof used === 'number' && typeof limit === 'number' && limit > 0 && used > .7 * limit;
}
