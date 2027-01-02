import { expect, it } from 'vitest';
import { valueOf } from '../../names/value';
import { seenAt } from '../../../../src/universe/ages/seen';
import { addressRow, keyOf, openCatalogue, placeOf } from '../../../../src/universe/catalogue';
import { NONE } from '../../../../src/universe/common';
import type { Vec3 } from '../../../../src/universe/interface';
import { momentFromDeltaGyr } from '../../../../src/universe/time/now';
import { eyeOf, type Sight } from '../../../../src/universe/time/sight';
import { clockOf } from '../../../../src/universe/time/sight-clock';
import { wallOf } from '../../../../src/universe/time/wall';

const home = placeOf([0, 0, 0]);
const sights: readonly Sight[] = [{ mode: 'everywhere' }, { mode: 'light-running' }, { mode: 'light-stopped', stoppedAt: { moment: momentFromDeltaGyr(-3), place: home } }];

it('shows one galaxy now, as seen from home, and as it stood when the eye set out', () => {
  const sky = openCatalogue({ seed: 1 }), now = valueOf(clockOf(sights[0]!, 0n, home, NONE))!;
  const rows = sky.around(placeOf([400, 0, 0]), 25, now, 3e12), address = addressRow(rows, 0);
  const shown = sights.map(sight => {
    const clock = valueOf(clockOf(sight, 0n, home, NONE))!;
    return valueOf(sky.recordNow(address, clock.etaNow, false, clock.s ? clock.origin : undefined))!;
  });
  const [all, seen, set] = shown;
  console.log(keyOf(address), shown.map(r => `${r.galaxy.t.toFixed(3)} Gyr ${r.galaxy.stars.toPrecision(4)}`).join(' | '));
  expect(seen!.galaxy.t).toBeLessThan(all!.galaxy.t);
  expect(set!.galaxy.t).toBeLessThan(seen!.galaxy.t);
  expect(seen!.galaxy.name).toEqual(all!.galaxy.name);
  expect(set!.galaxy.name).toEqual(all!.galaxy.name);
  expect(set!.galaxy.stars).toBeLessThanOrEqual(all!.galaxy.stars);
}, 120000);

it('goes from home to first light in one way, each step older than the last', () => {
  const eye = eyeOf({ mode: 'light-running' }, 0n, home, NONE), wall = valueOf(wallOf({ mode: 'light-running' }, 0n, home, NONE))!;
  const out = [0, 1, 100, 1000, 5000, 10000, wall.radiusMpc * 0.999999].map(x => valueOf(seenAt(placeOf([x, 0, 0] as Vec3), eye))!);
  out.slice(1).forEach((t, i) => expect(t < out[i]!, `step ${i}`).toBe(true));
  expect(Math.abs(Number(out.at(-1)! - wall.emitted) / Number(momentFromDeltaGyr(0.001)))).toBeLessThan(1);
});
