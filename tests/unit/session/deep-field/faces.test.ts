import { expect, it } from 'vitest';
import plug from '../../../../src/session/deep-field/plug';
import histories from '../../../../src/makers/cosmos/interiors/plug';
import { facesFor } from '../../../../src/session/plug/faces';
import type { Plug } from '../../../../src/session/plug/contract';
import { NONE } from '../../../../src/universe/common';
import { succeeded } from '../../../../src/core/result';
import { systemAt } from '../../../../src/universe/births/face';
import { placeKey } from '../../../../src/universe/address/place-key';
import { YEAR_STEPS } from '../../../../src/universe/time/clock';
import { lifeOfSystem } from '../../../../src/universe/ages/system';
import { elapsedGyr } from '../../../../src/universe/time/now';
import { valueOf } from '../../names/value';

it('reads an aged planet and its interior and magnetic field through the same birth face', async () => {
  const spec = { seed: 713, mass: 1, age: 4.6, metals: 0, stars: 2 };
  const at = systemAt(spec, 0n);
  expect(at.ok).toBe(true);
  if (!at.ok) return;
  const planet = at.value.system.bodies.find(body => body.kind === 'planet');
  expect(planet).toBeDefined();
  if (!planet) return;
  const provider: Plug = {
    id: 'test-births', name: 'Test births', ticket: 'test',
    gives: { births: { open: async () => ({
      of: async asked => succeeded({ ...at.value, system: valueOf(lifeOfSystem(at.value.system.spec).at(asked.moment)).system, moment: asked.moment, ageMyr: 4600 + 1000 * elapsedGyr(asked.moment) }),
    }) } },
  };
  const read = facesFor([provider, plug, histories], { seed: spec.seed, how: NONE })({
    id: 'test', name: 'Test', ticket: 'test', reads: ['interior', 'magnetism', 'planet', 'crust', 'worldPast'],
  });
  const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: planet.id });
  const interior = await read('interior');
  const magnetism = await read('magnetism');
  const record = await read('planet');
  expect(interior.ok && magnetism.ok && record.ok).toBe(true);
  if (!interior.ok || !magnetism.ok || !record.ok) return;
  const moment = 1_000_000_000n * YEAR_STEPS;
  const later = { address, moment };
  const first = await interior.value.of({ address, moment: 0n });
  const aged = await interior.value.of(later);
  const field = await magnetism.value.of(later);
  expect(first).toMatchObject({ ok: true, value: { ageGyr: 4.6 } });
  expect(aged).toMatchObject({ ok: true, value: { ageGyr: 5.6 } });
  expect(field).toMatchObject({ ok: true, value: { kind: 'world', inside: { ageGyr: 5.6 } } });
  const then = valueOf(lifeOfSystem(at.value.system.spec).at(moment)).system.bodies.find(body => body.id === planet.id)!;
  expect(then.warmth).not.toBe(planet.warmth);
  expect(await record.value.of(later)).toMatchObject({ ok: true, value: { body: { id: planet.id }, meanK: then.warmth, airPa: then.air } });
  expect(await interior.value.of({ address: address + '-missing', moment })).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  const crust = await read('crust');
  expect(crust.ok).toBe(true);
  if (!crust.ok) return;
  const solid = at.value.system.bodies.find(body => body.kind === 'planet' && body.make === 'rock');
  expect(solid).toBeDefined();
  if (!solid) return;
  const solidAddress = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: solid.id });
  const [ground, tileCrust] = await Promise.all([
    crust.value.of({ address: solidAddress, moment }),
    crust.value.of({ address: solidAddress + '>ground 0/0/0/0', moment }),
  ]);
  expect(tileCrust).toBe(ground);
  expect(ground.ok).toBe(true);
  if (!ground.ok) return;
  const history = valueOf(await valueOf(await read('worldPast')).of({ address: solidAddress, moment }));
  const dated = valueOf(history.at(moment));
  expect(ground.value.surface).toMatchObject({
    radiusM: solid.radius,
    land: { seed: expect.any(Number) },
    weathering: { p: dated.airPa, T: dated.warmthK, age: 5.6e9, heat: dated.heatWm2 },
    past: { now: { ...dated, fieldT: expect.closeTo(dated.fieldT, 15) } },
  });
  expect(ground.value.at({ direction: [1, 0, 0], cellM: 1000 })).toMatchObject({ ok: true, value: { heatWm2: expect.any(Number) } });
  expect(ground.value.at({ direction: [0, 0, 0], cellM: 1000 })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});
