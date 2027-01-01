import type { BodyScene } from '../../../src/engine/simulate/worlds/scene';
import { lateness } from '../../../src/ui/agent/settled';
import { formOf } from '../../../src/makers/cosmos/small-bodies/form';
import { expect, it } from 'vitest';
import { len, sub, type Vector3 } from '../../../src/core/math/vec';
import { childFrame, PC_PER_KM, universeFrame } from '../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../src/core/result';
import { smallBodyFace } from '../../../src/makers/cosmos/small-bodies/face';
import { birthAt } from '../../../src/universe/births/answer';
import { worldLandAt } from '../../../src/session/deep-field/dated-surface';
import { datedScene, systemDateWithPieces } from '../../../src/session/star-systems/births/dated';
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
const dateWith = async (withDebris = true) => { const { take, asked } = takeOf(withDebris); return { date: valueOf(await systemDateWithPieces(take, { address, moment })), asked }; };

it('shows the pieces of a belt and a ring beside the eye as bodies of the scene, where the small-bodies face puts them', async () => {
  const { date, asked } = await dateWith(), { system } = date, debris = valueOf(date.debris!), flip = outward(system);
  expect(asked).toContain('small-bodies');
  const member = (index: number) => valueOf(debris.member(system.belts[0]!.id, index)), round = member(0), block = member(200), ring = debris.rings[0]!, piece = valueOf(debris.piece(ring.body, 0));
  // source: Lineweaver & Norman 2010, rock pulls itself round from some 250 km of radius
  expect(round.small.radiusM).toBeGreaterThan(2.5e5);
  expect(block.small.radiusM).toBeLessThan(2e5);
  for (const one of [round, block, piece]) {
    const at = flip(one.posM), eye: Vector3 = [at[0] + 40 * one.small.radiusM, at[1], at[2]];
    const scene = datedScene(date, frame, eye, FOCAL);
    const seen = scene.spheres.find(({ id }) => address + '>' + id === one.address);
    expect(seen).toMatchObject({ radiusM: one.small.radiusM, reflects: one.reflects });
    const axes = seen!.spin!.axes!, centre = one === round ? [0, 0, 0] : formOf(one.small).mass, centreOfMassM = [0, 1, 2].map(q => seen!.position[q]! + one.small.radiusM * centre.reduce((sum, m, k) => sum + m * axes[3 * k + q]!, 0)) as Vector3;
    expect(len(sub(centreOfMassM, at))).toBeLessThan(1);
    expect(seen!.land).toBeDefined();
    expect(seen!.land!.small).toEqual(one === round ? undefined : { body: one.small, stuff: one.stuff });
    expect(seen!.spin!.periodS).toBeCloseTo(one.small.dayS, 6);
    expect(datedScene(date, frame, eye, FOCAL).spheres.find(({ id }) => id === seen!.id)!.land).toEqual(seen!.land);
    // source: Newton, the pull on its own ground
    expect(seen!.gravity).toBeCloseTo(6.6743e-11 * one.small.massKg / one.small.radiusM ** 2, 6);
  }
  const from = flip(block.posM), dot = datedScene(date, frame, [from[0] + FOCAL * block.small.radiusM, from[1], from[2]], FOCAL).spheres.find(({ id }) => address + '>' + id === block.address);
  expect(dot, 'a pixel wide it is there').toMatchObject({ radiusM: block.small.radiusM, reflects: block.reflects });
  expect(dot!.land, 'and asks for no ground').toBeUndefined();
  const world = system.bodies.find(({ kind }) => kind === 'planet')!, by = flip(places(system, moment).get(world.id)!);
  const far = datedScene(date, frame, [by[0], by[1], by[2] + 1e12], FOCAL).spheres;
  expect(far.filter(({ id }) => id.includes('>thing'))).toEqual([]);
}, 120_000);

it('keeps a piece where it is, as large and turned as it was, when its ground comes from the maker', async () => {
  const { take } = takeOf(), { date } = await dateWith(), { system } = date, debris = valueOf(date.debris!), flip = outward(system);
  for (const one of [valueOf(debris.member(system.belts[0]!.id, 0)), valueOf(debris.member(system.belts[0]!.id, 200)), valueOf(debris.piece(debris.rings[0]!.body, 0))]) {
    const at = flip(one.posM), eye: Vector3 = [at[0] + 40 * one.small.radiusM, at[1], at[2]], far: Vector3 = [at[0] + FOCAL * one.small.radiusM, at[1], at[2]];
    const asked: string[] = [], made = valueOf(await worldLandAt(take, { address: one.address, moment }));
    const look = (from: Vector3, isIn: boolean) => datedScene(date, frame, from, FOCAL, undefined, undefined, id => { asked.push(address + '>' + id); return isIn ? made.recipe : undefined; }).spheres.find(({ id }) => address + '>' + id === one.address)!;
    const small = look(far, true);
    expect(asked).not.toContain(one.address);
    const plain = look(eye, false), { land, ...ground } = look(eye, true);
    expect(asked).toContain(one.address);
    expect(plain.land).toBeUndefined();
    expect(land).toBe(made.recipe!.land);
    const { seed, small: form } = datedScene(date, frame, eye, FOCAL).spheres.find(({ id }) => address + '>' + id === one.address)!.land!;
    expect(land).toMatchObject({ seed, ...form && { small: form } });
    expect(plain).toEqual(ground);
    expect(small).toEqual(plain);
  }
}, 120_000);

it('owes the picture a belt until its orbits are laid out, and shows the same pieces from then on', async () => {
  const { date } = await dateWith(), [belt, ...others] = date.system.belts, system = { ...date.system, belts: [{ ...belt!, thick: belt!.thick * 1.01 }, ...others] };
  const ages = (async () => succeeded({ of: async () => succeeded({ system: { ...date, system } }) })) as unknown as Take, debris = await smallBodyFace(ages).of({ address, moment });
  const at = outward(system)(valueOf(valueOf(debris).member(belt!.id, 300)).posM), late = (scene: BodyScene) => lateness({ flat: { answer: { reading: { late: [] } }, numbers: {} }, gpu: { faults: {} }, travel: { stars: scene } } as never).late;
  const look = () => datedScene({ ...date, system, debris }, frame, [at[0] + 2e4, at[1], at[2] + 2e6], FOCAL), pieces = ({ spheres }: BodyScene) => spheres.filter(({ id }) => id.includes('>thing')).map(({ id, position }) => [id, ...position]);
  let scene = look(), frames = 1;
  expect(scene.piecesOwed).toBe(true);
  expect(late(scene)).toHaveLength(1);
  for (; scene.piecesOwed && frames < 1000; frames++) scene = look();
  const settled = pieces(scene);
  expect(settled.length).toBeGreaterThan(0);
  expect(late(scene)).toEqual([]);
  for (let i = 0; i < 200; i++) scene = look();
  expect(pieces(scene)).toEqual(settled);
}, 120_000);

it('leaves the pieces out when the face is not in, and passes the reason on', async () => {
  const { date } = await dateWith(false), at = outward(date.system)([1e11, 0, 0]);
  expect(date.debris).toMatchObject({ ok: false, error: { kind: 'not-in-yet' } });
  expect(datedScene(date, frame, at, FOCAL).spheres.some(({ id }) => id.includes('>thing'))).toBe(false);
}, 120_000);
