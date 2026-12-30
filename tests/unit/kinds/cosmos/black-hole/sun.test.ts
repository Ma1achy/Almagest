import { stellarDisc, stellarLight } from '../../../../../src/makers/cosmos/holes/stellar';
import { pairSystem } from '../../../../../src/universe/systems/stars/feeding/record';
import { EDDINGTON_W_PER_MSUN } from '../../../../../src/core/physics/light/stellar';
import { expect, it } from 'vitest';
import ages from '../../../../../src/session/ages/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import { sceneOrbits } from '../../../../../src/session/star-systems/placement';
import { sunParts } from '../../../../../src/session/star-systems/sun';
import { NONE } from '../../../../../src/universe/common';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { stars } from '../../../../../src/universe/systems/record';
import { gravityRadius, SHADOW_RG } from '../../../../../src/universe/systems/stars/hole';
import { valueOf } from '../../../names/value';

// source: FarStars blocks and rings about the centre of the seed-1 galaxy.
const galaxy = '10/273/448/247/0';
const take = facesFor([ages], { seed: 1, how: NONE })(ages);

for (const [star, id, count] of [[[6, -1, 0, -1, 4126], 'A', 1], [[10, -1, 0, 1, 51], 'B', 2]] as const) {
  it('keeps the dark shadow at the orbit of ' + placeKey({ galaxy, star, body: id }), async () => {
    const history = valueOf(await take('ages'));
    const asked = { address: placeKey({ galaxy, star }), moment: 0n };
    const system = valueOf(await history.of(asked)).system!.system;
    const suns = stars(system);
    expect(suns).toHaveLength(count);
    const hole = suns.find(body => body.id === id)!;
    expect(hole.gone?.kind).toBe('black hole');
    const orbit = sceneOrbits(system, asked.moment);
    const scene = sunParts(system, suns, orbit);
    expect(scene.map(s => s.id)).toEqual(suns.map(b => b.id));
    expect(scene.find(s => s.id === id)).toEqual({
      id, position: orbit.positionM(id), radiusM: SHADOW_RG * gravityRadius(hole.mass), temperatureK: 0,
    });
  }, 60000);
}

it('uses the donor power of the existing binary and refuses a missing orbit', () => {
  const system = pairSystem({ seed: 4, age: 1, mass: 8, metals: 0, compact: 'hole-pair' });
  const [body] = stars(system);
  const disc = stellarDisc(system, body!);
  const light = valueOf(stellarLight(system, body!, 0n, disc));
  const scene = sunParts(system, stars(system), sceneOrbits(system, 0n));
  const powerW = scene[0]!.eats!.feeds.point! * 1e-7;
  expect(light.eddington).toBeGreaterThan(0);
  expect(light.eddington * light.massSun * EDDINGTON_W_PER_MSUN / powerW).toBeCloseTo(1);
  expect(stellarLight({ ...system, pairs: [] }, body!, 0n, disc)).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
});
