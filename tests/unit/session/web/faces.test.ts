import { expect, it } from 'vitest';
import { plugs } from '../../../../src/session/plug/cards';
import { facesFor } from '../../../../src/session/plug/faces';
import { openAddress } from '../../../../src/session/workers/address';
import { NONE } from '../../../../src/universe/common';
import { addressRow, keyOf, mpcOf } from '../../../../src/universe/catalogue';
import { HOME } from '../../../../src/universe/address/home';
import { spacing, TIDE } from '../../../../src/universe/address/field';
import { seenAt } from '../../../../src/universe/ages/seen';
import { SECOND } from '../../../../src/universe/time/clock';
import { COSMOLOGY } from '../../../../src/universe/time/epochs';
import { valueOf } from '../../names/value';

const reader = { id: 'test', name: 'test', ticket: 'test', reads: ['clock', 'web'] } as const;
const seed = 1, how = { ...NONE, began: 8, gas: 0 }, address = keyOf(HOME);
const asked = { address, moment: SECOND };

it('answers the web at the given epoch and recipe and returns the same density after another date', async () => {
  const take = facesFor(plugs, { seed, how })(reader);
  const web = valueOf(await take('web'));
  const { sky, now } = valueOf(await openAddress({ at: address, seed, how }));
  const home = valueOf(sky.recordNow(HOME, now.eta)), at = mpcOf(home.place);
  const sample = valueOf(await web.of(asked)), pitch = spacing(TIDE);
  const density = valueOf(sample.overdensity(at, pitch));
  expect(density).toBe(sky.densityAt(at, COSMOLOGY.growth(now.a)) - 1);
  expect(sample.galaxies(at, 1, 100)).toContainEqual({ address: HOME, atMpc: at, haloMassSun: home.galaxy.halo, starMassSun: home.galaxy.stars });
  expect(await web.of({ ...asked, moment: -(10n ** 18n) * SECOND })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(valueOf(valueOf(await web.of(asked)).overdensity(at, pitch))).toBe(density);
});

it('keeps exact ticks everywhere, delays light by address and holds the stopped observation', async () => {
  const { sky, near, now } = valueOf(await openAddress({ at: address, seed, how }));
  const here = valueOf(sky.recordNow(HOME, now.eta)).place;
  const other = Array.from({ length: near.rows.count }, (_, i) => addressRow(near.rows, i)).find(a => keyOf(a) !== address)!;
  const there = valueOf(sky.recordNow(other, now.eta)).place;
  const stoppedAt = { place: here, moment: asked.moment };
  const delayed = valueOf(seenAt(there, { ...stoppedAt, mode: 'light-running', how }));
  expect(delayed).toBeLessThan(asked.moment);
  for (const mode of ['everywhere', 'light-running', 'light-stopped'] as const) {
    const universe = { seed, how, mode, stoppedAt };
    const clock = valueOf(await facesFor(plugs, universe)(reader)('clock'));
    const answer = valueOf(await clock.of({ ...asked, moment: mode === 'light-stopped' ? 0n : asked.moment }));
    expect(answer.mode).toBe(mode);
    expect(valueOf(answer.seen(keyOf(other)))).toBe(mode === 'everywhere' ? asked.moment : delayed);
    expect(answer.seen('unknown')).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  }
});
