import { afterEach, expect, it, vi } from 'vitest';
import { deviceMemoryBudget } from '../../../../../../src/engine/render/gpu/memory/budget';

afterEach(() => vi.unstubAllGlobals());
it('counts no more than 8 GB of what the browser says: it is not the memory of the card', () => {
  const gb = (deviceMemory?: number) => { vi.stubGlobal('navigator', { userAgent: 'X Chrome/148.0.0.0', deviceMemory }); return deviceMemoryBudget().budgetBytes / 2 ** 30; };
  expect([gb(2), gb(8), gb(16), gb(32), gb()]).toEqual([1, 4, 4, 4, 4]);
});
