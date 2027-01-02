import { Space } from '../../../../../../src/engine/simulate/solid/space';
import { STAND, STEPS, STILL, step, visitor } from '../../../../../../src/engine/simulate/solid/visitor';
import { across, add, scale, unit, type Vector3 } from '../../../../../../src/core/math/vec';
import { breathe } from './ground/under';
import type { Answer } from '../../../../../../src/universe/address/faces';
import type { LandformHere } from '../../../../../../src/makers/land/terrain/landforms/gives';
import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../../src/core/result';
import { direction, FINEST_TEXEL_M } from '../../../../../../src/core/math/geometry/cube';
import { groundFootprint } from '../../../../../../src/kinds/land/planet/land/ground/footprint';
import { DISTRICT_M } from '../../../../../../src/makers/land/terrain/landforms/erosion/deposits';
import { placeKey, placeParts } from '../../../../../../src/universe/address/place-key';
import { stateAt } from '../../../../../../src/universe/ages/face';
import births from '../../../../../../src/universe/births/plug';
import { NONE } from '../../../../../../src/universe/common';
import { wetWorld } from './wet-world';
import { facesFor } from '../../../../../../src/session/plug/faces';
import type { Plug } from '../../../../../../src/session/plug/contract';
import deep from '../../../../../../src/session/deep-field/plug';
import interiors from '../../../../../../src/makers/cosmos/interiors/plug';
import climate from '../../../../../../src/session/world-fields/climate/plug';
import minerals from '../../../../../../src/session/world-fields/minerals/plug';
import weather from '../../../../../../src/session/world-fields/weather/plug';
import waters from '../../../../../../src/session/waters/plug';
import planet from '../../../../../../src/kinds/land/planet/plug';

it('finds signed relief in thirty districts of a generated world through the dated plugs', async () => {
  const { seed, spec, body } = wetWorld();
  const catalogue: Plug = { id: 'catalogue', name: 'Test catalogue', ticket: 'test', gives: {
    ages: { open: async () => ({ of: async asked => {
      const parts = placeParts(asked.address);
      if (!parts.ok) return failed({ kind: 'nothing-there', address: asked.address, what: 'body' });
      const aged = stateAt({ spec, body: parts.value.body }, asked.moment);
      return aged.ok ? aged : failed({ kind: 'outside-law', law: 'test ages', says: aged.error.kind });
    } }) },
    changes: { open: async () => ({ of: async () => succeeded({ state: 'as made', version: 0, records: [], value: () => undefined, tile: () => undefined }) }) },
  } };
  const take = facesFor([catalogue, births, deep, interiors, climate, weather, minerals, waters, planet], { seed, how: NONE })(planet);
  const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, seed], body: body.id });
  const giver = await take('landforms');
  if (!giver.ok) expect.fail(JSON.stringify(giver.error));
  const opened = await giver.value.of({ address, moment: 0n });
  if (!opened.ok) expect.fail(JSON.stringify(opened.error));
  const ground = await (await planet.gives.ground.open(take, { seed, how: NONE })).of({ address, moment: 0n });
  if (!ground.ok) expect.fail(JSON.stringify(ground.error));
  const { contactGround, radiusM, land } = ground.value;
  const space = new Space({ relief: contactGround.relief });
  const cellM = space.ground.cellM;
  const entered = new Set<number>();
  function inside(d: Vector3, feature: number) {
    const here = ground.ok && ground.value.at({ direction: d, cellM });
    if (!here || !here.ok) expect.fail('Resolve ground at the walking cell.');
    return here.value.forms?.some(form => form.seed === feature) === true;
  }
  function walk(centre: Vector3, feature: number, widthM: number) {
    const outward = across(centre);
    const start = unit(add(scale(centre, radiusM), outward, widthM / 2 + cellM));
    if (inside(start, feature)) return;
    const eye = scale(start, radiusM + space.ground.height(start) + STAND);
    const walker = visitor(eye, scale(outward, -1));
    for (let second = 0; second < 4; second++) {
      for (let i = 0; i < STEPS; i++) step({ space, gravity: land!.gravity }, walker, { ...STILL, ahead: 1 });
      if (walker.on && inside(unit(walker.eye), feature)) {
        entered.add(feature);
        return;
      }
    }
  }
  const found = new Map<number, string>();
  const around: ReturnType<typeof direction>[] = [];
  for (let i = 0; i < 256 && (found.size < 30 || entered.size < 10); i++) {
    await breathe();
    const d = direction(i % 6, (i % 17 - 8) / 9, (i % 23 - 11) / 12);
    const neighbour = around.pop();
    const centre = neighbour ?? groundFootprint(body.radius, d, 0, DISTRICT_M)[0]!.dir;
    const before = found.size;
    const answer: Answer<readonly LandformHere[]> = opened.value.at({ direction: centre, cellM: 2 });
    if (!answer.ok) {
      if (answer.error.kind === 'part-not-in-yet' && answer.error.what.startsWith('landforms on')) continue;
      expect.fail(JSON.stringify(answer.error));
    }
    for (const form of answer.value) {
      const part = form.parts?.[0];
      if (!part?.heightChangeM || !part.widthM || !part.ageGyr) continue;
      expect(Number.isFinite(part.heightChangeM)).toBe(true);
      if (Math.abs(part.heightChangeM) < FINEST_TEXEL_M) continue;
      if (!found.size) console.log('First feature', address, centre, form.id, form.seed, part);
      found.set(form.seed, form.id);
      if (entered.size < 10 && part.heightChangeM < 0 && !entered.has(form.seed)) walk(centre, form.seed, part.widthM);
    }
    if (!neighbour && found.size > before) {
      for (const cell of groundFootprint(body.radius, centre, 2 * DISTRICT_M, DISTRICT_M)) around.push(cell.dir);
    }
  }
  console.log(address, found.size, [...new Set(found.values())], 'entered', [...entered]);
  expect(entered.size).toBe(10);
  expect(found.size, JSON.stringify([...found.values()])).toBeGreaterThanOrEqual(30);
}, 120000);
