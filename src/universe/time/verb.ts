import { failed, succeeded, type Result } from '../../core/result';
import type { AnswerFault } from '../address/faces';
import type { Common } from '../common';
import { mpcOf, placeOf } from '../catalogue';
import type { Vec3 } from '../interface';
import { read, written, type Moment } from './clock';
import { timeLimitWords } from './limit-words';
import { readSight, SIGHT_WORDS, writtenSight, type Sight } from './sight';
import { wallOf } from './wall';

type Fault = AnswerFault | { readonly kind: 'usage'; readonly say: string };
const usage = (say: string): Result<never, Fault> => failed({ kind: 'usage', say });

export function sightAsked(word: string | undefined, flags: Readonly<Record<string, string>>, clock: Moment, how: Common): Result<object, Fault> {
  let moment = clock;
  if (flags.moment !== undefined) {
    const at = read(flags.moment);
    if (!at.ok) return usage(at.error.message);
    moment = at.value;
  }
  const mpc = (flags.place ?? '0,0,0').split(',').map(part => part.trim() ? Number(part) : NaN);
  if (mpc.length !== 3 || !mpc.every(Number.isFinite)) return usage('Give the place as x,y,z in Mpc');
  const place = placeOf(mpc as Vec3);
  let sight: Sight;
  if (word === 'light-stopped') sight = { mode: word, stoppedAt: { moment, place } };
  else {
    const said = readSight(word ?? 'light-running');
    if (!said.ok) return usage(said.error.message);
    sight = said.value;
  }
  const wall = wallOf(sight, moment, place, how);
  if (!wall.ok) return failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(wall.error) });
  return succeeded({
    sight: writtenSight(sight), words: SIGHT_WORDS[sight.mode],
    wall: wall.value && { centreMpc: mpcOf(wall.value.centre), radiusMpc: wall.value.radiusMpc, temperatureK: wall.value.observedTemperatureK, leftAtGyr: wall.value.emittedGyr, leftAt: written(wall.value.emitted) },
  });
}
