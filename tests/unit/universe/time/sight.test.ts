import { expect, it } from 'vitest';
import { valueOf } from '../../names/value';
import { seenAt } from '../../../../src/universe/ages/seen';
import { commonIn, cosmicSystemKey, NONE } from '../../../../src/universe/common';
import type { Place } from '../../../../src/universe/interface';
import { momentFromDeltaGyr } from '../../../../src/universe/time/now';
import { eyeOf, readSight, SIGHT_WORDS, USUAL_SIGHT, writtenSight, type Sight } from '../../../../src/universe/time/sight';
import { clockOf } from '../../../../src/universe/time/sight-clock';
import { wallOf } from '../../../../src/universe/time/wall';

const home: Place = { cell: [0, 0, 0], offset: [0, 0, 0] }, far: Place = { cell: [800, -3, 2], offset: [1234.5, -0.25, 1e-7] };
const stopped: Sight = { mode: 'light-stopped', stoppedAt: { moment: momentFromDeltaGyr(-1), place: far } };

it('writes each sight and reads it back to the bit', () => {
  for (const sight of [USUAL_SIGHT, { mode: 'light-running' } as const, stopped]) expect(valueOf(readSight(writtenSight(sight)))).toEqual(sight);
  expect(Object.keys(SIGHT_WORDS)).toHaveLength(3);
});
it('refuses text that is no sight', () => {
  for (const text of ['', 'light-stopped', 'light-stopped@0@1,2@0,0,0', 'light-stopped@x@0,0,0@0,0,0', 'light-stopped@0@0,0,0@0,0,', writtenSight(stopped) + '@1'])
    expect(readSight(text).ok, text).toBe(false);
});
it('looks further back the further out, and not at all when seen all at once', () => {
  const at = (sight: Sight) => valueOf(seenAt(far, eyeOf(sight, 0n, home, NONE)))!;
  expect(at(USUAL_SIGHT)).toBe(0n);
  expect(at({ mode: 'light-running' }) < 0n).toBe(true);
  expect(valueOf(clockOf(stopped, 0n, home, NONE))!.origin).toEqual(far);
  expect(valueOf(clockOf(USUAL_SIGHT, 0n, home, NONE))!.s).toBe(0);
});
it('has a wall of first light only when light takes time, centred where the light is gathered', () => {
  expect(valueOf(wallOf(USUAL_SIGHT, 0n, home, NONE))).toBeNull();
  const run = valueOf(wallOf({ mode: 'light-running' }, 0n, home, NONE))!, then = valueOf(wallOf(stopped, 0n, home, NONE))!;
  expect(run.centre).toEqual(home);
  expect(then.centre).toEqual(far);
  expect(then.radiusMpc).toBeLessThan(run.radiusMpc);
  const slow = commonIn({ systems: { [cosmicSystemKey('hubbleOver100')]: 0.55 } });
  expect(valueOf(wallOf({ mode: 'light-running' }, 0n, home, slow))!.radiusMpc).not.toBe(run.radiusMpc);
});
