import { expect, it, vi } from 'vitest';
import { workerBundle } from '../../../../../tools/cli/twin/bundle.mjs';

it('reads the real geology maker beside the module in a twin worker even when the page is open', async () => {
  vi.stubGlobal('document', {});
  vi.stubGlobal('window', {});
  try {
    const made = await workerBundle(`
      import { geoHeights } from './src/makers/land/terrain-processes/geology/index';
      export const seesPage = typeof document !== 'undefined' || typeof window !== 'undefined';
      export const sample = () => geoHeights({ geology: 'anvil', cells: 64 }, [1, 0, 0], 200);
    `, {});
    expect(made.seesPage).toBe(false);
    const first = made.sample();
    expect(first.length).toBeGreaterThan(0);
    expect(first.every(Number.isFinite)).toBe(true);
    expect(made.sample()).toEqual(first);
  } finally { vi.unstubAllGlobals(); }
}, 60000);
