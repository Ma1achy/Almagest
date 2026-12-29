import { simulateDeadlines } from '../engine/run/jobs/turn';
import { expect, it, vi } from 'vitest';
import { workerFaults } from '../../../src/core/workers/spawn';
import { untilLoaded } from '../../../src/session/until-loaded';

it('tells of what did not load and loads it again, later each time', async () => {
  vi.useFakeTimers(); const deadline = simulateDeadlines();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const load = vi.fn<() => Promise<string>>().mockRejectedValueOnce(Error('offline')).mockRejectedValueOnce(Error('offline')).mockResolvedValue('makers');
  const loaded = untilLoaded('The makers', load);
  await vi.advanceTimersByTimeAsync(999);
  expect(load).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(load).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(2000);
  expect(await loaded).toBe('makers');
  expect(workerFaults.join()).toContain('The makers did not load');
  deadline.mockRestore(); vi.unstubAllGlobals(); vi.useRealTimers();
});
