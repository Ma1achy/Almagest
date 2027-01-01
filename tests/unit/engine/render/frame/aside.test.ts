import { afterEach, expect, it, vi } from 'vitest';
import { AsideQuestions, type AsideRequest } from '../../../../../src/engine/render/frame/aside';
import { inquired } from '../../../../../src/session/agent-tools/answer';
import { succeeded } from '../../../../../src/core/result';

afterEach(() => { vi.useRealTimers(); });

it('gives each question the answer to its own number, in any order, and ends one that nobody answers', async () => {
  vi.useFakeTimers();
  const aside = new AsideQuestions(), sent: AsideRequest[] = [], send = (request: AsideRequest) => succeeded(sent.push(request));
  const [first, second, silent] = [aside.ask({ of: 'late' }, send), aside.ask({ of: 'survey' }, send), aside.ask({ of: 'late' }, send, 5000)];
  aside.answer(sent[1]!.aside, 'second');
  aside.answer(sent[0]!.aside, 'first');
  aside.answer(99, 'nobody asked');
  expect([await first, await second]).toEqual([succeeded('first'), succeeded('second')]);
  await vi.advanceTimersByTimeAsync(5000);
  expect(await silent).toMatchObject({ ok: false, error: { kind: 'no answer', say: expect.stringContaining('no answer in 5 s') } });
});
it('asks aside where it can, and never calls a standing fault of the picture the reason of a silence', async () => {
  const live = { inquire: vi.fn(async () => succeeded('by the frame')), failure: () => 'There is no galaxy at place-l-meadow', turn: async () => {} };
  expect(await inquired({ ...live, aside: async () => succeeded('aside') }, { of: 'late' })).toEqual(succeeded('aside'));
  expect(live.inquire).not.toHaveBeenCalled();
  vi.useFakeTimers({ toFake: ['performance'] });
  const silent = await inquired({ ...live, inquire: () => new Promise(() => {}), turn: async () => { vi.advanceTimersByTime(1000); } }, { of: 'what' });
  expect(silent).toMatchObject({ ok: false, error: { say: expect.stringMatching(/gave no answer in 10 s\. Why is not known.*need not be the reason: There is no galaxy/) } });
});
