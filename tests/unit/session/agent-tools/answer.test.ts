import { afterEach, expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { inquired } from '../../../../src/session/agent-tools/answer';
import type { PictureReply } from '../../../../src/engine/render/frame/questions';

afterEach(() => { vi.restoreAllMocks(); });

function picture(reply: () => Promise<PictureReply>) {
  let nowMs = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  return { inquire: reply, failure: () => 'nothing-there place-l-meadow', turn: async () => { nowMs += 600; } };
}

it('gives a question its own answer while the picture keeps a fault', async () => {
  expect(await inquired(picture(async () => succeeded('late')), { of: 'late' })).toEqual(succeeded('late'));
});

it('does not take a fault of the picture for the answer to a question that nobody answered', async () => {
  const unheard = await inquired(picture(() => new Promise(() => undefined)), { of: 'late' });
  expect(!unheard.ok && unheard.error.say).toMatch(/^The frame worker gave no answer to '\w+', which was asked with the picture and given up after 10 s\. The picture itself has these faults, which need not be why: nothing-there/);
  const refused = await inquired(picture(async () => failed({ kind: 'picture failed', say: 'closed' })), { of: 'late' });
  expect(!refused.ok && refused.error.say).toMatch(/^The frame worker failed: closed/);
});

it('asks the frame worker again until it has chosen its first picture', async () => {
  const told = [null, null, { late: ['web'] }], aside = vi.fn(() => Promise.resolve(succeeded(told.shift())));
  const answer = await inquired({ aside, inquire: vi.fn(), failure: () => '', turn: () => Promise.resolve() } as never, { of: 'late' });
  expect(answer).toEqual(succeeded({ late: ['web'] }));
  expect(aside).toHaveBeenCalledTimes(3);
});

it('says after a while that no picture is chosen, where none comes', async () => {
  let ms = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => ms += 100);
  const answer = await inquired({ aside: () => Promise.resolve(succeeded(null)), inquire: vi.fn(), failure: () => '', turn: () => Promise.resolve() } as never, { of: 'late' });
  clock.mockRestore();
  expect(answer).toMatchObject({ ok: false, error: { say: 'The frame worker has not chosen a picture yet' } });
});
