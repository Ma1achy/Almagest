import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { STAGES } from '../../../../src/app/measure/chip.dev';
import { STAGE_MINUTES, minutesFor, outerLimit } from '../../../../tools/measure/limit.mjs';

beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });
it('every stage has a limit, and it can only be made shorter', () => { for (const s of STAGES) expect(STAGE_MINUTES[s]).toBeGreaterThan(0); expect(minutesFor('quarter', 60)).toBe(5); expect(minutesFor('quarter', 1)).toBe(1); expect(minutesFor('run')).toBe(10); });
it('ends the process when the time is over, also where the browser does not close', async () => {
  for (const close of [async () => {}, () => { throw Error('gone'); }, () => new Promise(() => {})]) { const exit = vi.fn(), say = vi.fn(); outerLimit(1, { close, exit, say }); await vi.advanceTimersByTimeAsync(59000); expect(exit).not.toHaveBeenCalled(); await vi.advanceTimersByTimeAsync(4100); expect(exit).toHaveBeenCalledWith(86); expect(say).toHaveBeenCalledOnce(); }
});
it('does nothing once it is called off', async () => { const exit = vi.fn(); outerLimit(1, { close: () => {}, exit, say: () => {} })(); await vi.advanceTimersByTimeAsync(100000); expect(exit).not.toHaveBeenCalled(); });
