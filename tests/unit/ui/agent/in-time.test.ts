import { afterEach, expect, it, vi } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { heardBy } from '../../../../src/engine/run/fields/asks';
import type { Answer, Face } from '../../../../src/universe/address/faces';
import { inTime } from '../../../../src/ui/agent/subjects/in-time.dev';

afterEach(() => { vi.restoreAllMocks(); });

it('says what a late question waits for, lets the next one in, and gives an answer in time as it is', async () => {
  let nowMs = 0;
  const expiry = new AbortController();
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(expiry.signal);
  const never: Face<unknown> = { of: () => new Promise<Answer<unknown>>(() => {}) }, late = vi.fn();
  const told = heardBy('buildings', 'peoples', succeeded(never));
  if (!told.ok) throw Error('no face');
  const asked = inTime('building', told.value.of({ address: '10/1/1/1/0', moment: 0n }), 5, late);
  expect(timeout).toHaveBeenLastCalledWith(5000);
  nowMs = 5000;
  expiry.abort();
  expect(await asked).toMatchObject({ ok: false, error: { kind: 'usage', say: expect.stringMatching(/^No answer to building in 5 s\. These wait: buildings for peoples at 10\/1\/1\/1\/0\. /) } });
  expect(late).toHaveBeenCalledOnce();
  expect(await inTime('next', Promise.resolve(succeeded(7)), 5, late)).toEqual(succeeded(7));
  expect(late).toHaveBeenCalledOnce();
});
