import { afterEach, expect, it, vi } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { heardBy } from '../../../../src/engine/run/fields/asks';
import type { Answer, Face } from '../../../../src/universe/address/faces';
import { inTime } from '../../../../src/ui/agent/subjects/in-time.dev';

afterEach(() => { vi.useRealTimers(); });

it('says what a late question waits for, lets the next one in, and gives an answer in time as it is', async () => {
  vi.useFakeTimers();
  const never: Face<unknown> = { of: () => new Promise<Answer<unknown>>(() => {}) }, late = vi.fn();
  const told = heardBy('buildings', 'peoples', succeeded(never));
  if (!told.ok) throw Error('no face');
  const asked = inTime('building', told.value.of({ address: '10/1/1/1/0', moment: 0n }), 5, late);
  await vi.advanceTimersByTimeAsync(5000);
  expect(await asked).toMatchObject({ ok: false, error: { kind: 'usage', say: expect.stringMatching(/^No answer to building in 5 s\. These wait: buildings for peoples at 10\/1\/1\/1\/0\. /) } });
  expect(late).toHaveBeenCalledOnce();
  expect(await inTime('next', Promise.resolve(succeeded(7)), 5, late)).toEqual(succeeded(7));
  expect(late).toHaveBeenCalledOnce();
});
