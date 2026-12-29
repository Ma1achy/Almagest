import { assert, expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../../../src/core/result';
import { placeKey } from '../../../../../../../src/universe/address/place-key';
import { steps } from '../../../../../../../src/universe/time/clock';
import { DAY } from '../../../../../../../src/universe/systems/record';
import { NONE } from '../../../../../../../src/universe/common';
import { facesFor } from '../../../../../../../src/session/plug/faces';
import type { Plug } from '../../../../../../../src/session/plug/contract';
import type { Lens } from '../../../../../../../src/engine/simulate/light/lens/gives';
import type { MicrolensTrack } from '../../../../../../../src/engine/simulate/light/lens/micro/gives';
import { brighter, einstein, MAS } from '../../../../../../../src/engine/simulate/light/lens/micro/single';
import microlensing from '../../../../../../../src/engine/simulate/light/lens/micro/plug';

const galaxy = '10/273/448/247/0';
const lens = placeKey({ galaxy, star: [8, 1, 2, 3, 0] });
const source = placeKey({ galaxy, star: [8, 1, 2, 3, 1] });
const theta = einstein(1, 4, 8).mas * MAS;
const track: MicrolensTrack = {
  lens, source, lensMassSun: 1, lensDistanceKpc: 4, sourceDistanceKpc: 8,
  sourceRadiusRad: .001 * theta, offsetRad: [-2 * theta, .5 * theta], relativeRadPerS: [theta / DAY, 0],
};
const universe = { seed: 1, how: NONE };
const unavailable = () => failed({ kind: 'part-not-in-yet', what: 'ray tracing' });

function askWith(tracks?: Lens['localMicrolensTracks']) {
  const lensPlug: Plug = { id: 'light-lens', name: 'Lens', ticket: 'lens', gives: { lens: { open: async () => ({
    of: async () => succeeded({ trace: unavailable, masses: unavailable, localMicrolensTracks: tracks }),
  }) } } };
  const take = facesFor([microlensing, lensPlug], universe)(microlensing);
  const field = [galaxy, '0', '0', '3', '0.001'];
  return (action: string, moment: bigint, durationS: number, ...rest: string[]) => microlensing.verbs[0]!.answer({
    ...universe, take, args: [action, ...field, String(durationS), ...rest], moment, address: galaxy, flags: { 'lens-origin': '0,0,0' },
  });
}

it('finds the closest crossing in the window and follows the same event through its peak', async () => {
  const ask = askWith((_origin, direction, solidAngleSr, until) => {
    expect(direction).toEqual([0, 0, 1]);
    expect(solidAngleSr).toBe(.001);
    assert.isTrue(until > 0n);
    return succeeded([track, { ...track, offsetRad: [-theta, 2 * theta] }]);
  });
  expect(await ask('survey', 0n, DAY)).toMatchObject({ ok: true, value: { events: [] } });
  expect(await ask('survey', 0n, 2 * DAY)).toMatchObject({ ok: true, value: { events: [] } });
  const id = `${lens}:${source}`;
  expect(await ask('survey', 0n, 4 * DAY)).toMatchObject({ ok: true, value: { events: [
    { id, peak: steps(2 * DAY), einsteinDays: 1, impact: .5, source, lens },
  ] } });
  const followed = await ask('follow', 0n, 4 * DAY, id);
  assert.isTrue(followed.ok);
  const { samples } = followed.value as { samples: { moment: bigint; magnification: number }[] };
  expect(samples.map(row => row.moment)).toEqual([1, 1.5, 2, 2.5, 3].map(day => steps(day * DAY)));
  expect(samples[2]!.magnification).toBeCloseTo(brighter(.5), 5);
  expect(samples[0]!.magnification).toBeLessThan(samples[2]!.magnification);
  expect(samples[0]!.magnification).toBe(samples[4]!.magnification);
});

it('names unavailable tracks and refuses a lens behind its source', async () => {
  expect(await askWith()('survey', 0n, DAY)).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet', what: expect.stringContaining('tracks') } });
  const ask = askWith(() => succeeded([{ ...track, lensDistanceKpc: 9 }]));
  expect(await ask('survey', 0n, DAY)).toMatchObject({ ok: false, error: { kind: 'outside-law', law: 'microlens track' } });
});
