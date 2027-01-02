import { expect, it } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { NONE } from '../../../../src/universe/common';
import { address, around } from './scape';
import { sure } from './ask';
import { answerJobs } from '../../../../src/engine/run/jobs/crew';
import { soundJobs, soundPlan } from '../../../../src/engine/sound/around/jobs';

const take = (async () => succeeded({ of: async () => succeeded({ around: async () => succeeded(around({})) }) })) as never;
const ask = async (args: string[], flags = {}) => (await import('../../../../src/engine/sound/studio.dev')).studioVerb({
  args: ['studio', ...args], seed: 12, how: NONE, take, address, moment: 0n, flags: { seconds: '0.3', ...flags },
});

it('exposes the catalogue on the bare card, exports WAV and changes causes before rendering', async () => {
  expect(sure(await ask([]))).toHaveProperty('sounds');
  const play = async (value: number) => sure(await ask(['wind-leaves'], { change: 'windMs=' + value })) as { wav: string };
  const slow = await play(5), fast = await play(12);
  expect(atob(slow.wav).slice(0, 4)).toBe('RIFF');
  expect(slow).toHaveProperty('record.causes.windMs');
  expect(slow.wav).not.toEqual(fast.wav);
  expect((await ask(['wind-leaves'], { change: 'windMs=wet' })).ok).toBe(false);
  expect((await ask(['wind-leaves'], { change: 'wrong=1' })).ok).toBe(false);
});

it('answers with a stereo WAV and source explanations at the walker, rejecting absent causes', async () => {
  const site = ['90', '0', '1.25'];
  const play = sure(await ask(site, { change: 'weightKg=72' })) as { wav: string };
  expect(atob(play.wav).charCodeAt(22)).toBe(2);
  expect(play).toMatchObject({ sources: [{ causes: { weightKg: 72 }, why: expect.any(String) }] });
  expect((await ask(site, { change: 'wrong=1' })).ok).toBe(false);
});

it('carries the same sound through a studio worker and the verb', async () => {
  const run = answerJobs(soundJobs(() => take));
  const { reply } = await run({ id: 1, source: soundPlan.id, job: 'studio', data: {
    universe: { seed: 12, how: NONE }, args: ['studio', 'wind-grass'], moment: '0', flags: { seconds: '0.3' }, address,
  } });
  expect(reply).toHaveProperty('made.value.wavBytes');
  if ('made' in reply) {
    const answer = structuredClone(reply.made) as { value: { wavBytes: Uint8Array } };
    expect(Buffer.from(answer.value.wavBytes).toString('base64')).toBe((sure(await ask(['wind-grass'])) as { wav: string }).wav);
  }
});

it('answers the existing catalogue commands without a page', async () => {
  const { studioVerb } = await import('../../../../src/engine/sound/studio.dev');
  const play = (...args: string[]) => studioVerb({ args, seed: 12, how: NONE, address, moment: 0n, flags: { seconds: '0.3' }, take });
  expect(sure(await play('list'))).toHaveProperty('media');
  expect(sure(await play('hear', 'wind-rock'))).toHaveProperty('wav');
  expect(sure(await play('explain', 'rain-rock'))).toHaveProperty('parts');
});
