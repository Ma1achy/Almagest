import { expect, it, vi } from 'vitest';
import { failed } from '../../../../src/core/result';
import { SystemReading } from '../../../../src/session/star-systems/births/reading';

it('delivers only the current date when clock answers arrive out of order', async () => {
  const reading = new SystemReading(), tell = vi.fn();
  const late = failed({ kind: 'nothing-there', address: 'test', what: 'older system' });
  const current = failed({ kind: 'nothing-there', address: 'test', what: 'current system' });
  let finish!: (answer: typeof late) => void;
  const delayed = new Promise<typeof late>(answer => { finish = answer; });
  expect(reading.at(0n, () => delayed, tell)).toBeUndefined();
  const older = reading.ready;
  expect(reading.at(1n, async () => current, tell)).toBeUndefined();
  await reading.ready;
  finish(late);
  await older;
  expect(tell.mock.calls).toEqual([[current]]);
});
