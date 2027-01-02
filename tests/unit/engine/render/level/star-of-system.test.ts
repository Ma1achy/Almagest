import { expect, it } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { starOfSystem } from '../../../../../src/engine/render/level/system';
import { systemFrame } from '../../../../../src/session/star-systems/placement';
import { placeOf, starSeed, type StarPlace } from '../../../../../src/universe/address';
import { HOME } from '../../../../../src/universe/address/home';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { keyOf } from '../../../../../src/universe/catalogue';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { vtCellSize } from '../../../../../src/universe/web/lattice';

it('reads the place of a system from the address that names it, also of a faint star that no search by seed finds', () => {
  const faint: StarPlace = [11, 0, 1, 0, 16387], seed = starSeed(1, faint), at = [0.5, 1.5, 0.5].map(x => x * vtCellSize(11)) as [number, number, number];
  const system = makeSystem({ seed, mass: 1, age: 4.6, metals: 0, stars: 1 }), scene = (id?: string) => ({ frame: systemFrame(system, universeFrame(), at, id), time: 0n, detailed: 0, spheres: [] });
  expect(placeOf(1, seed, at)).toBeNull();
  expect(starOfSystem(scene(placeKey({ galaxy: keyOf(HOME), star: faint })))).toEqual(faint);
  expect(starOfSystem(scene())).toBeUndefined();
  expect(starOfSystem({ ...scene(), of: faint })).toEqual(faint);
});
