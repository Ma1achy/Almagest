import { expect, it } from 'vitest';
import ages from '../../../../src/session/ages/plug';
import { facesFor } from '../../../../src/session/plug/faces';
import { NONE } from '../../../../src/universe/common';
import { UniverseClock } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

// source: FarStars.ring around the benchmark ocean-world system in the seed-one catalogue.
const address = '10/297/449/222/0>14/11265/1/0/2';
// source: this system’s birth, disc, reference date, giant tip and remnant dates from the formation and stellar tracks.
const dates = [
  -11376630409602770480793600n,
  -11186876005686423060480000n,
  0n,
  3356193236715142029626572800n,
  3358821949454745148745318400n,
];

it('retraces a catalogue system from cloud to white dwarf on the same clock', async () => {
  const take = facesFor([ages], { seed: 1, how: NONE })(ages);
  const face = valueOf(await take('ages')), clock = new UniverseClock();
  const seek = async (date: bigint) => {
    clock.now = date;
    return valueOf(await face.of({ address, moment: clock.now }));
  };
  const snapshots = [];
  for (const date of dates) snapshots.push(await seek(date));
  const [cloud, disc, sun, giant, dead] = snapshots;
  expect(cloud).toMatchObject({ phase: 'not yet', system: { formation: { stage: 'cloud' } } });
  expect(disc).toMatchObject({ phase: 'being born', system: { formation: { stage: 'disc' } } });
  expect(giant!.star!.radiusSuns).toBeGreaterThan(sun!.star!.radiusSuns);
  expect(dead?.body?.compact?.kind).toBe('white dwarf');
  for (const [index, date] of [...dates].reverse().entries()) {
    expect(await seek(date)).toEqual(snapshots[dates.length - index - 1]);
  }
});
