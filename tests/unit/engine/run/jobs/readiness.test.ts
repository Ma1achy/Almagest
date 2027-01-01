import { afterEach, expect, it, vi } from 'vitest';
import { workerFaults } from '../../../../../src/core/workers/spawn';
import { answer, workerCrew } from '../../../../../src/engine/run/jobs/crew';
import { Setbacks } from '../../../../../src/engine/run/jobs/setbacks';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('retires retries on success, supersession and shutdown', () => {
  let now = 0;
  const expiries: AbortController[] = [], wake = vi.fn();
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
    const expiry = new AbortController();
    expiries.push(expiry);
    return expiry.signal;
  });
  const failures = new Setbacks(() => now);
  failures.add('old', 'first', wake);
  failures.over('old');
  now = 1000;
  expiries[0]!.abort();
  expect(wake).not.toHaveBeenCalled();
  failures.add('live', 'first', wake);
  failures.add('live', 'second', wake);
  now = 2000;
  expiries[1]!.abort();
  expect(wake).not.toHaveBeenCalled();
  now = 3000;
  expiries[2]!.abort();
  expect(wake).toHaveBeenCalledOnce();
  failures.add('live', 'third', wake);
  failures.clear();
  now = 7000;
  expiries[3]!.abort();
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

it('wakes a message-driven host when a retry actually becomes eligible', () => {
  vi.stubGlobal('requestAnimationFrame', undefined);
  const expiry = new AbortController();
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(expiry.signal);
  let now = 0;
  const failures = new Setbacks(() => now), wake = vi.fn(() => failures.waits('ground'));
  const delay = failures.add('ground', 'no room', wake);
  expect(wake).not.toHaveBeenCalled();
  expect(timeout).toHaveBeenCalledWith(delay);
  expect(failures.waits('ground')).toBe(true);
  now += delay;
  expiry.abort();
  expect(wake).toHaveBeenCalledOnce();
  expect(wake).toHaveReturnedWith(false);
  failures.over('ground');
  expect(failures.retries).toEqual([]);
});

it.each(['starting', 'running'])('enforces a %s worker deadline without animation frames', async state => {
  vi.stubGlobal('requestAnimationFrame', undefined);
  const expiry = new AbortController();
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(expiry.signal);
  let now = 0;
  const port = { postMessage() {}, terminate: vi.fn() } as import('../../../../../src/engine/run/jobs/crew').CrewPort;
  const crew = workerCrew(() => port, 1, () => now);
  const pending = crew.run('land', 'rock', null, 1, undefined, undefined, [new ArrayBuffer(8)]);
  const settled = pending.then(() => 'made', (error: Error) => error.message);
  if (state === 'running') port.onmessage!({ data: { id: 0, ready: true } } as MessageEvent);
  const deadlineMs = state === 'running' ? 20_000 : 120_000;
  const requested = timeout.mock.lastCall?.[0];
  now = deadlineMs;
  expiry.abort();
  const terminated = vi.mocked(port.terminate).mock.calls.length;
  crew.stop();
  expect(requested).toBe(deadlineMs);
  expect(await settled).toContain(state === 'running' ? 'no answer' : 'did not start');
  expect(terminated).toBe(1);
});

it('sends an immutable map once per hand and keeps the right input when the next map arrives', async () => {
  const { sharedInput } = await import('../../../../../src/engine/run/jobs/crew');
  type Port = import('../../../../../src/engine/run/jobs/crew').CrewPort;
  const calls: import('../../../../../src/engine/run/jobs/crew').CrewCall[] = [];
  let sent = 0;
  const receive = sharedInput();
  const port: Port = { terminate() {}, postMessage(message) {
    if (!('job' in message)) return;
    const call = structuredClone(message);
    if ('preview' in (call.data as object)) sent++;
    receive(call);
    calls.push(call);
    port.onmessage!({ data: { id: call.id, made: {} } } as MessageEvent);
  } };
  const crew = workerCrew(() => port, 1);
  const first = { seed: 1 }, next = { seed: 2 };
  for (const preview of [first, first, next, next, first]) {
    await crew.run('planet', 'preview', { preview }, 2, undefined, undefined, undefined, undefined, undefined, 'preview');
  }
  expect(sent).toBe(3);
  expect(calls.map(call => call.data)).toEqual([first, first, next, next, first].map(preview => ({ preview })));
  crew.stop();
});

it('gives a worker that fetches the code of its job the time of one that starts, and the time of the work after that', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  let expiry = new AbortController(), waitMs = 0;
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => { waitMs = ms; expiry = new AbortController(); return expiry.signal; });
  const hands: import('../../../../../src/engine/run/jobs/crew').CrewPort[] = [], says = (data: unknown) => hands[0]!.onmessage!({ data } as MessageEvent);
  let now = 0;
  const crew = workerCrew(() => { const worker = { postMessage() {}, terminate: vi.fn() }; hands.push(worker); return worker; }, 1, () => now);
  crew.run('planet', 'form', null, 45).catch(() => {});
  const starting = waitMs;
  says({ id: 0, ready: true });
  const working = waitMs;
  expect(working).toBeLessThan(starting);
  says({ id: 1, fetching: true });
  expect(waitMs).toBe(starting);
  says({ id: 1, fetching: false });
  expect(waitMs).toBe(working);
  now = working;
  expiry.abort();
  expect(hands[0]!.terminate).toHaveBeenCalledOnce();
  expect(hands).toHaveLength(2);
  crew.stop();
});

it('takes what opens the way behind a short piece, and nothing behind a long one', () => {
  const crew = workerCrew(() => ({ postMessage() {}, terminate() {} }), 1);
  void crew.run('web', 'stands', null, 5).catch(() => {});
  expect(crew.available?.()).toBe(false);
  expect(crew.available?.(undefined, undefined, true)).toBe(true);
  void crew.run('galaxy', 'record', null, 2000).catch(() => {});
  expect(crew.available?.(undefined, undefined, true)).toBe(false);
  crew.stop();
});
