import { expect, it } from 'vitest';
import { len, sub, type Vector3 } from '../../../src/core/math/vec';
import { childFrame, PC_PER_KM, universeFrame } from '../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../src/core/result';
import { smallBodyFace } from '../../../src/makers/cosmos/small-bodies/face';
import { birthAt } from '../../../src/universe/births/answer';
import { datedScene, systemDate } from '../../../src/session/star-systems/births/dated';
import { outward } from '../../../src/universe/systems/orbits/outward';
import { places } from '../../../src/universe/systems/orbits/orbit';
import type { Take } from '../../../src/universe/address/faces';
import { placeKey } from '../../../src/universe/address/place-key';
import { stateAt } from '../../../src/universe/ages/face';
import { NONE } from '../../../src/universe/common';
import { makeSystem } from '../../../src/universe/systems/make';
import { steps } from '../../../src/universe/time/clock';
import { valueOf } from '../names/value';

const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] }), moment = steps(1e6), FOCAL = 900;
const spec = Array.from({ length: 200 }, (_, seed) => ({ seed: seed + 1, mass: 1, age: 4.6, metals: 0 })).find(one => { const { belts, bodies } = makeSystem(one); return belts.length && bodies.some(({ ring }) => ring); })!;
const frame = childFrame(universeFrame(), { id: address, kind: 'system', unitPc: PC_PER_KM / 1000 });

function takeOf(withDebris = true) {
  const asked: string[] = [];
  const take = (async (face: string) => {
    asked.push(face);
    if (face === 'ages') return succeeded({ of: async (at: { moment: bigint }) => { const state = valueOf(stateAt({ spec }, at.moment)); return succeeded(state); } });
    if (face === 'births') return succeeded({ of: (at: never) => birthAt(take, { seed: 1, how: NONE }, at) });
    return withDebris ? succeeded(smallBodyFace(take)) : { ok: false, error: { kind: 'not-in-yet', face, asker: 'test' } };
  }) as unknown as Take;
  return { take, asked };
}
const dateWith = async (withDebris = true) => { const { take, asked } = takeOf(withDebris); return { date: valueOf(await systemDate(take, { address, moment })), asked }; };

it('shows the pieces of a belt and a ring beside the eye as bodies of the scene, where the small-bodies face puts them', async () => {
  const { date, asked } = await dateWith(), { system } = date, debris = valueOf(date.debris!), flip = outward(system);
  expect(asked).toContain('small-bodies');
  const block = valueOf(debris.member(system.belts[0]!.id, 0)), ring = debris.rings[0]!, piece = valueOf(debris.piece(ring.body, 0));
  for (const one of [block, piece]) {
    const at = flip(one.posM), eye: Vector3 = [at[0] + 40 * one.small.radiusM, at[1], at[2]];
    const scene = datedScene(date, frame, eye, FOCAL);
    const seen = scene.spheres.find(({ id }) => address + '>' + id === one.address);
    expect(seen).toMatchObject({ radiusM: one.small.radiusM, reflects: one.reflects });
    expect(len(sub(seen!.position as Vector3, at))).toBeLessThan(1);
    // source: Newton, the pull on its own ground
    expect(seen!.gravity).toBeCloseTo(6.6743e-11 * one.small.massKg / one.small.radiusM ** 2, 6);
  }
  const world = system.bodies.find(({ kind }) => kind === 'planet')!, by = flip(places(system, moment).get(world.id)!);
  const far = datedScene(date, frame, [by[0], by[1], by[2] + 1e12], FOCAL).spheres;
  expect(far.filter(({ id }) => id.includes('>thing'))).toEqual([]);
}, 120_000);

it('leaves the pieces out when the face is not in, and passes the reason on', async () => {
  const { date } = await dateWith(false), at = outward(date.system)([1e11, 0, 0]);
  expect(date.debris).toMatchObject({ ok: false, error: { kind: 'not-in-yet' } });
  expect(datedScene(date, frame, at, FOCAL).spheres.some(({ id }) => id.includes('>thing'))).toBe(false);
}, 120_000);
