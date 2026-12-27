import { vi } from 'vitest';
import type { UniverseChanges } from '../../../../src/names/change/updates';

export function changeWork(store: UniverseChanges) {
  return [store['own'], store['over']].map(index => {
    const { all } = index;
    const look = vi.spyOn(index, 'starKeys'), read = vi.spyOn(all, 'get'), write = vi.spyOn(all, 'set');
    const scans = [vi.spyOn(all, 'values'), vi.spyOn(all, 'keys'), vi.spyOn(all, 'entries'),
      vi.spyOn(all, Symbol.iterator), vi.spyOn(all, 'forEach')];
    return {
      get lookups() { return look.mock.calls.length; },
      get reads() { return read.mock.calls.length; },
      get writes() { return write.mock.calls.length; },
      get scans() { return scans.reduce((sum, op) => sum + op.mock.calls.length, 0); },
    };
  });
}
