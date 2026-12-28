import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { answering, heard, spawn, workerFaults } from '../../../../src/core/workers/spawn';

beforeEach(() => { workerFaults.splice(0); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('hands every failure of a worker to its owner, with the reason kept', () => {
  const w = {} as Worker, heard: string[] = [], stop = vi.fn();
  expect(spawn('test', () => w, why => heard.push(why))).toBe(w);
  w.onerror!({ type: 'error', message: 'no memory', preventDefault: stop } as never); w.onmessageerror!({ type: 'messageerror', preventDefault: stop } as never); w.onerror!({ type: 'error', preventDefault: stop } as never);
  expect(heard).toEqual(['no memory', 'an answer that cannot be read', 'the script did not start']); expect(stop).toHaveBeenCalledTimes(3);
  expect(workerFaults).toEqual(heard.map(h => `Worker 'test': ${h}`));
});
it('says the failure of work that nobody waits for, once, and nothing of work that was called off', async () => {
  heard(Promise.reject(new Error('no room')), 'The test\'s work failed'); heard(Promise.reject(new Error('no room')), 'The test\'s work failed');
  heard(Promise.reject(new DOMException('Graphics device changed', 'AbortError')), 'Called off'); heard(Promise.resolve(1), 'Fine');
  await Promise.resolve(); await Promise.resolve();
  expect(workerFaults).toHaveLength(1); expect(workerFaults[0]).toContain('The test\'s work failed\nError: no room');
});
it('lets an error after a wait inside a worker out as an error', async () => {
  const report = vi.fn(), cause = new Error('late');
  vi.stubGlobal('reportError', report);
  vi.useFakeTimers();
  answering(async () => { await Promise.resolve(); throw cause; })({});
  await Promise.resolve(); await Promise.resolve();
  expect(report).toHaveBeenCalledExactlyOnceWith(cause);
  expect(vi.getTimerCount()).toBe(0);
});
