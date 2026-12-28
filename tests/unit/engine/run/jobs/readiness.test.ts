import { afterEach, expect, it, vi } from 'vitest';
import { workerFaults } from '../../../../../src/core/workers/spawn';
import { answer, workerCrew } from '../../../../../src/engine/run/jobs/crew';
import { Setbacks } from '../../../../../src/engine/run/jobs/setbacks';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('retires retries on success, supersession and shutdown without polling by timer', () => {
  let callback!: FrameRequestCallback, now = 0;
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { callback = f; return 1; });
  const cancelled = vi.fn(), wake = vi.fn();
  vi.stubGlobal('cancelAnimationFrame', cancelled);
  const failures = new Setbacks(() => now);
  failures.add('old', 'first', wake);
  failures.over('old');
  expect(cancelled).toHaveBeenCalledOnce();
  failures.add('live', 'first', wake);
  failures.add('live', 'second', wake);
  callback(now = 1000);
  expect(wake).not.toHaveBeenCalled();
  callback(now = 2000);
  expect(wake).toHaveBeenCalledOnce();
  failures.add('live', 'third', wake);
  failures.clear();
  callback(now = 7000);
  expect(wake).toHaveBeenCalledOnce();
});

it('replies with the missing job and rejects an unpostable call with its cause', async () => {
  const call = { id: 2, source: 'land', job: 'rock', data: null };
  expect(answer([])(call)).toEqual({ reply: { id: 2, error: "No job 'rock' of 'land'" }, move: [] });
  const cause = Error('transfer refused');
  const crew = workerCrew(() => ({ postMessage() { throw cause; }, terminate() {} }), 1);
  await expect(crew.run('land', 'rock', null, 1)).rejects.toBe(cause);
  expect(crew.available?.()).toBe(true);
  crew.stop();
});

it('tells of the lost worker before passing the work to another', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const hands: import('../../../../../src/engine/run/jobs/crew').CrewPort[] = [];
  const crew = workerCrew(() => {
    const worker = { postMessage() {}, terminate() {} };
    hands.push(worker);
    return worker;
  }, 1);
  const made = crew.run('land', 'rock', null, 1);
  hands[0]!.onerror!({ message: 'lost' } as ErrorEvent);
  expect(workerFaults.join()).toContain('A worker stopped');
  expect(hands).toHaveLength(2);
  crew.stop();
  await expect(made).rejects.toThrow('Crew stopped');
});

it('reports failure to a message-driven host and checks the deadline on its next request', () => {
  vi.stubGlobal('requestAnimationFrame', undefined);
  let now = 0;
  const failures = new Setbacks(() => now), wake = vi.fn();
  const delay = failures.add('ground', 'no room', wake);
  expect(wake).toHaveBeenCalledOnce();
  expect(failures.waits('ground')).toBe(true);
  now += delay;
  expect(failures.waits('ground')).toBe(false);
  failures.over('ground');
  expect(failures.retries).toEqual([]);
});
