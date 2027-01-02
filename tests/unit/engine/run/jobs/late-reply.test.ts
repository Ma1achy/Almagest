import { expect, it } from 'vitest';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { template } from '../../../../../src/kinds/shared/template';

it('does not pass a late reply from the old maker to the new request', async () => {
  const calls: ((value: object) => void)[] = [];
  const jobs = new Jobs({ size: 2, stop() {}, run: () => new Promise(resolve => { calls.push(resolve); }) });
  const old = { ...template, revision: 1 }, fresh = { ...template, revision: 2 };
  const ask = (k: typeof old) => { const key = jobs.ask(k, 'fine', {}, 1); jobs.begin(k); return key; };
  const first = ask(old), second = ask(fresh);
  expect(calls.length).toBe(2);
  calls[1]!({ from: 'new' });
  calls[0]!({ from: 'old' });
  await Promise.resolve();
  const made = new Map(jobs.take(fresh, Infinity).map(d => [d.key, d.made]));
  expect(made.get(second)).toEqual({ from: 'new' });
  expect(made.get(first)).toEqual({ from: 'old' });
});

it('shares the cancellation value when a flight leaves many requests behind', async () => {
  const { Jobs, workCancelled } = await import('../../../../../src/engine/run/jobs/queue');
  const { EndlessWeb } = await import('../../../../../src/session/web/stream');
  const { positionAt, universeFrame } = await import('../../../../../src/core/physics/frames/coordinates');
  const jobs = new Jobs({ size: 1, run: () => new Promise(() => {}), stop() {} });
  const source = { id: 'tiles', jobs: { make: { estimateMs: 20 } } };
  const signals: AbortSignal[] = [], replies: Promise<unknown>[] = [];
  const web = new EndlessWeb((tile, signal) => {
    signals.push(signal);
    const reply = jobs.request<import('../../../../../src/engine/simulate/web/work').TileAnswer>(source, 'make', tile, 'going', signal);
    replies.push(reply.catch(cause => cause));
    return reply;
  }, undefined, { reach: [1] });
  try {
    web.look(positionAt(universeFrame(), [0, 0, 0]));
    expect(signals.length).toBeGreaterThan(1);
    web.cancelWork();
    for (const signal of signals) expect(signal.reason).toBe(workCancelled);
    for (const reply of await Promise.all(replies)) expect(reply).toBe(workCancelled);
    expect(workCancelled.name).toBe('AbortError');
  } finally { web.destroy(); jobs.stop(); }
});

it('makes nothing again whose answer came between the asking and the beginning', async () => {
  let made = 0;
  const calls: ((value: object) => void)[] = [];
  const jobs = new Jobs({ size: 2, stop() {}, run: () => { made++; return new Promise(resolve => { calls.push(resolve); }); } });
  jobs.ask(template, 'fine', {}, 1);
  jobs.begin(template);
  jobs.ask(template, 'fine', {}, 1);
  calls[0]!({ whole: true });
  await Promise.resolve();
  jobs.begin(template);
  expect(made).toBe(1);
  expect(jobs.active).toBe(0);
  expect(jobs.take(template, Infinity).map(d => d.made)).toEqual([{ whole: true }]);
  jobs.ask(template, 'fine', {}, 1);
  jobs.begin(template);
  expect(made).toBe(2);
});
