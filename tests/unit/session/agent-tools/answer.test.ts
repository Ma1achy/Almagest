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
