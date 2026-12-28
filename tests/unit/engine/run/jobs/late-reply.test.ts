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
