import { expect, it } from 'vitest';
import ages from '../../../../src/session/ages/plug';
import { facesFor } from '../../../../src/session/plug/faces';
import { NONE } from '../../../../src/universe/common';
import { YEAR_STEPS } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

it('reads simultaneous, running and stopped light through the ages command', async () => {
  const universe = { seed: 1, how: NONE }, take = facesFor([ages], universe)(ages);
  const answer = (flags: Record<string, string>, moment = 0n) => ages.verbs[0]!.answer({
    ...universe, take, flags, moment, address: '9/-7/7/-12/1', args: ['seen', '10/273/448/247/0'],
  });
  const simultaneous = valueOf(await answer({ mode: 'everywhere' }));
  const running = valueOf(await answer({ mode: 'light-running' }));
  const stopped = valueOf(await answer({ mode: 'light-stopped', stopped: '0' }, YEAR_STEPS));
  expect(simultaneous).toMatchObject({ mode: 'everywhere', seenMoment: '0', lightGyr: 0 });
  expect(running).toMatchObject({ mode: 'light-running', seenMoment: expect.stringMatching(/^-/) });
  expect(stopped).toMatchObject({ mode: 'light-stopped', seenMoment: (running as { seenMoment: string }).seenMoment });
  expect(await answer({ mode: 'light-stopped' })).toMatchObject({ ok: false, error: { kind: 'usage' } });
});
