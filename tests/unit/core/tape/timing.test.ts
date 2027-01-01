import { afterEach, expect, it, vi } from 'vitest';
import { mark } from '../../../../src/core/tape/start';
import { Tape } from '../../../../src/core/tape/record.dev';
import { nextTurn } from '../../../../src/core/workers/turn';
import { workerFaults } from '../../../../src/core/workers/spawn';
import { Setbacks } from '../../../../src/engine/run/jobs/setbacks';
import { frameAction } from '../../../../src/core/workers/frame-action';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('keeps a refused mark out of the completed stages and tells why', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const write = vi.spyOn(performance, 'mark').mockImplementationOnce(() => { throw Error('invalid time'); });
  mark('read the clock');
  expect(workerFaults).toContain('Could not record the start of read the clock\nError: invalid time');
  mark('read the clock');
  mark('read the clock');
  expect(write).toHaveBeenCalledTimes(2);
});

it('measures work and retry eligibility against the supplied clock', () => {
  let now = 12;
  const tape = new Tape(undefined, () => now), retry = new Setbacks(() => now);
  const due = retry.add('a', 'busy');
  now += 7;
  tape.step('kept', {}, {});
  expect(tape.steps[0]!.ms).toBe(7);
  expect(retry.waits('a')).toBe(true);
  now = 12 + due;
  expect(retry.waits('a')).toBe(false);
});

it('hands control to the message queue and releases both ports', async () => {
  const close = vi.fn(), postMessage = vi.fn();
  const port1 = { close, onmessage: vi.fn() };
  vi.stubGlobal('MessageChannel', class { port1 = port1; port2 = { close, postMessage }; });
  const done = vi.fn(), wait = nextTurn().then(done);
  await Promise.resolve();
  expect(postMessage).toHaveBeenCalledOnce();
  expect(done).not.toHaveBeenCalled();
  port1.onmessage();
  await wait;
  expect(done).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledTimes(2);
});

it('finishes a gesture on the first eligible frame and cancels abandoned gestures', () => {
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (call: FrameRequestCallback) => { frames.set(++id, call); return id; });
  vi.stubGlobal('cancelAnimationFrame', (n: number) => frames.delete(n));
  const finger = frameAction(), tap = vi.fn();
  finger.at(100, tap);
  frames.get(1)!(99);
  expect(tap).not.toHaveBeenCalled();
  frames.get(2)!(102);
  expect(tap).toHaveBeenCalledExactlyOnceWith(102);
  finger.at(200, tap);
  finger.cancel();
  expect(frames.has(3)).toBe(false);
});
