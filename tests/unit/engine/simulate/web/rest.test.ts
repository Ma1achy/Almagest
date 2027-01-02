import { afterEach, expect, it, vi } from 'vitest';
import { webTile } from '../../../../../src/engine/simulate/web/work';
import { catalogueOf } from '../../../../../src/universe/catalogue/shared';
import { FINEST } from '../../../../../src/universe/web/tree';
import { simulateDeadlines } from '../../run/jobs/turn';
import { kernels } from '../../../../../src/universe/kernels';
import { valueOf } from '../../../names/value';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('lets the finest fields of the web go one after another once no tile is asked for, and keeps those above the last place', async () => {
  const { web } = catalogueOf(1), levels = () => [...web.held.values()].map(({ level }) => level).sort();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  simulateDeadlines();
  for (const x of [0, 8, 16]) valueOf(webTile({ seed: 1, level: FINEST + 1, cell: [x, 0, 0] }));
  const fine = levels().filter(level => level === FINEST).length;
  expect(fine).toBe(3);
  await vi.advanceTimersByTimeAsync(2900);
  expect(levels().filter(level => level === FINEST)).toHaveLength(fine);
  await vi.advanceTimersByTimeAsync(150);
  expect(levels().filter(level => level === FINEST)).toHaveLength(fine - 1);
  await vi.advanceTimersByTimeAsync(5000);
  expect(levels()).not.toContain(FINEST);
  expect(web.held.size).toBeGreaterThan(0);
  expect(web.bytes).toBeLessThanOrEqual(30e6);
  expect([...web.held.values()].reduce((sum, { bytes }) => sum + bytes, 0)).toBe(web.bytes);

  const made = web.made;
  valueOf(webTile({ seed: 1, level: FINEST + 1, cell: [16, 0, 0] }));
  expect(web.made - made).toBeLessThanOrEqual(1);
});

it('lets the memory of the kernels go at rest, which the last field for a place alone leaves behind', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  simulateDeadlines();
  const bytes = () => kernels().memory.buffer.byteLength;
  catalogueOf(2).knot(6, [1, 1, 1]);
  expect(bytes()).toBeGreaterThan(30e6);
  await vi.advanceTimersByTimeAsync(3100);
  expect(bytes()).toBeLessThan(5e6);
});
