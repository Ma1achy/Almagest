import { expect, it } from 'vitest';
import ages from '../../../../src/session/ages/plug';
import { facesFor } from '../../../../src/session/plug/faces';
import { NONE } from '../../../../src/universe/common';
import { UniverseClock } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';
import { catalogueJourney } from './catalogue-journey';

it('retraces a catalogue system from cloud to white dwarf on the same clock', async () => {
  const take = facesFor([ages], { seed: 1, how: NONE })(ages);
  const face = valueOf(await take('ages')), clock = new UniverseClock();
  const { address, dates } = await catalogueJourney(face);
  const seek = async (date: bigint) => {
    clock.now = date;
    const reading = await face.of({ address, moment: clock.now });
    if (!reading.ok) expect.fail(`${address} at ${date}: ${JSON.stringify(reading.error)}`);
    return reading.value;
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
