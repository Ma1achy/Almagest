import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FlightWait } from '../../src/app/flight-wait';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('allows the ground all its time, then takes the latest cells after one second across replies', async () => {
  const wait = new FlightWait(), done = vi.fn();
  const ground = { groundLate: 5, late: 5, error: '' };
  let next = ground;
  const refresh = vi.fn(() => next);
  const frame = wait.settle(ground, refresh).then(done);
  await vi.advanceTimersByTimeAsync(2500);
  expect(refresh).not.toHaveBeenCalled();
  next = { groundLate: 0, late: 17, error: '' };
  wait.wake();
  await vi.advanceTimersByTimeAsync(600);
  next = { ...next, late: 9 };
  wait.wake();
  await vi.advanceTimersByTimeAsync(399);
  expect(done).not.toHaveBeenCalled();
  next = { ...next, late: 4 };
  await vi.advanceTimersByTimeAsync(1);
  expect(done).toHaveBeenCalledExactlyOnceWith(next);
  expect(refresh).toHaveBeenCalledTimes(3);
  await frame;
});

it('returns early on completion or failure and leaves no deadline for the next frame', async () => {
  const wait = new FlightWait();
  for (const error of ['', 'Placement failed']) {
    const started = { groundLate: 0, late: 8, error: '' };
    const result = { groundLate: 0, late: error ? 8 : 0, error };
    const frame = wait.settle(started, () => result);
    expect(vi.getTimerCount()).toBe(1);
    wait.wake();
    expect(await frame).toBe(result);
    expect(vi.getTimerCount()).toBe(0);
  }
});
