import { expect, it } from 'vitest';
import { scale, type Vector3 } from '../../../../../../src/core/math/vec';
import { gravityM3KgS2, kiloparsecM, lightSpeedMS, parsecM, solarMassKg } from '../../../../../../src/core/physics/constants';
import { childFrame, positionAt, universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../../src/core/result';
import lensPlug from '../../../../../../src/engine/render/light/lens/plug';
import type { LensSight } from '../../../../../../src/engine/simulate/light/lens/gives';
import galaxy from '../../../../../../src/makers/cosmos/galaxy/laws/plug';
import type { GravityMass } from '../../../../../../src/makers/cosmos/galaxy/physics/gives';
import { gravityWithWeb, webPullVerb } from '../../../../../../src/makers/cosmos/galaxy/physics/gravity';
import gravity from '../../../../../../src/makers/cosmos/galaxy/physics/plug';
import { galaxyIn } from '../../../../../../src/session/galaxy/frame';
import type { Plug } from '../../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../../src/session/plug/faces';
import { WHOLE_UNIVERSE } from '../../../../../../src/universe/address/place-key';
import { keyOf, openCatalogue } from '../../../../../../src/universe/catalogue';
import { galaxiesOf } from '../../../../../../src/universe/census/causes';
import { NONE } from '../../../../../../src/universe/common';
import { TILE } from '../../../../../../src/universe/interface';
import { valueOf } from '../../../../names/value';

const moment = 0n;
const address = '10/273/448/247/0';
const universe = { seed: 1, how: NONE };
const root = universeFrame();
const inspect = { id: 'inspect-sight', name: 'Inspect sight', ticket: 'test', reads: ['galaxy', 'gravity', 'lens'] } satisfies Plug;

it('opens a real galaxy’s dated smooth matter and bends rays in its frame', async () => {
  const take = facesFor([galaxy, gravity, lensPlug], universe)(inspect);
  const lens = valueOf(await valueOf(await take('lens')).of({ address, moment }));
  const disc = childFrame(root, { id: address, kind: 'galaxy', unitPc: 1 });
  const sight = { from: positionAt(disc, [-8200, 0, -1e6]), direction: [0, 0, 1], wideRad: 0.01, farthestM: 2e6 * parsecM } satisfies LensSight;
  const read = valueOf(lens.trace(sight, 1, [0, 0, 0]));
  expect(read.massScope).toBe('galaxy');
  expect(read.massCount).toBe(1);
  expect(read.sourceDirection?.[0]).toBeGreaterThan(0);
  expect(read.sourceDirection?.[1]).toBeCloseTo(0, 14);
  const reverse = valueOf(lens.trace({ ...sight, from: positionAt(disc, [8200, 0, -1e6]) }, 1, [0, 0, 0]));
  expect(reverse.sourceDirection?.[0]).toBeCloseTo(-read.sourceDirection![0], 14);
  expect(lens.trace({ ...sight, from: positionAt(root, [0, 0, 0]) }, 1, [0, 0, 0])).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  expect(lens.trace({ ...sight, maxErrorRad: 1e-8 }, 1, [0, 0, 0])).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
});

it.each([11, 23, 37])('approaches the known exterior bending angle for a catalogue galaxy at seed %i', async seed => {
  const sky = openCatalogue({ seed, causes: galaxiesOf(NONE) });
  const [level, ...coordinates] = address.split('/').map(Number);
  const tile = valueOf(sky.hosts(level!, coordinates.slice(0, 3).map(axis => Math.floor(axis / TILE)) as Vector3));
  expect(tile.count).toBeGreaterThan(0);
  const galaxyAddress = { level: level!, cell: [tile.lattice[0]!, tile.lattice[1]!, tile.lattice[2]!] as Vector3, path: [tile.slot[0]!] };
  const { frame } = valueOf(galaxyIn(sky, root, galaxyAddress));
  const asked = { address: keyOf(galaxyAddress), moment };
  const take = facesFor([galaxy, gravity, lensPlug], { ...universe, seed })(inspect);
  const laws = valueOf(await valueOf(await take('galaxy')).of(asked));
  const lens = valueOf(await valueOf(await take('lens')).of(asked));
  const impactM = 100 * laws.contractedHalo.dark.shape.edge * kiloparsecM;
  const depthM = 10 * impactM;
  const from = positionAt(frame, scale([-impactM, 0, -depthM], 1 / (frame.unitPc * parsecM)));
  const sight = { from, direction: [0, 0, 1], wideRad: 0.2, farthestM: 2 * depthM } satisfies LensSight;
  const mass = valueOf(lens.matterAlong!(sight, 1)).records[0]!;
  const ray = valueOf(lens.trace(sight, 1, [0, 0, 0]));
  const outsideRad = 4 * gravityM3KgS2 * mass.massKg / (lightSpeedMS ** 2 * impactM) * depthM / Math.hypot(depthM, impactM);
  expect(ray.sourceDirection![0] / outsideRad).toBeCloseTo(1, 1);
});

function fromWeb(record: GravityMass, seed: number, coverageErrorRad = 0) {
  const missing = () => failed({ kind: 'part-not-in-yet', what: 'web density' });
  const web = { id: 'test-web', name: 'Test web', ticket: 'test', gives: { web: { open: async () => ({
    of: async () => succeeded({ overdensity: missing, flowKmS: missing, galaxies: () => [], gravityMasses: {
      along: () => succeeded({ records: [record], coverageErrorRad }),
      around: () => succeeded({ records: [record], coverageErrorMS2: 0 }),
    } }),
  }) } } } satisfies Plug;
  const withWeb = { ...gravity, gives: { gravity: { from: ['galaxy', 'web'], open: async take => gravityWithWeb(take) } } } satisfies Plug;
  return facesFor([web, withWeb, lensPlug], { ...universe, seed })(inspect);
}

it.each([11, 23, 37])('uses one mass for web pull and bending in test universe %i', async seed => {
  const massKg = seed * 1e13 * solarMassKg, impactM = 1e6 * parsecM, depthM = 1e8 * parsecM;
  const scaleM = impactM / 2;
  const frame = childFrame(root, { id: 'rotated', kind: 'galaxy', unitPc: 2, rotation: [0, 1, 0, -1, 0, 0, 0, 0, 1] });
  const at = positionAt(frame, [0, 0, 0]);
  const lensAt = positionAt(root, [0, impactM / parsecM, depthM / parsecM]);
  const take = fromWeb({ address, place: lensAt, massKg, profile: { kind: 'extended', scaleM, at(offsetM) {
    // source: Plummer (1911) potential −GM/√(r²+a²) and its gradient.
    const softenedM = Math.hypot(...offsetM, scaleM);
    const potentialM2S2 = -gravityM3KgS2 * massKg / softenedM;
    return { potentialM2S2, pullMS2: scale(offsetM, potentialM2S2 / softenedM ** 2) };
  } } }, seed);
  const asked = { address: WHOLE_UNIVERSE, moment };
  const local = valueOf(await valueOf(await take('gravity')).of(asked));
  const pull = valueOf(local.webPull!({ at, cellM: impactM, most: 1, maxErrorMS2: 0 }));
  const distanceM = Math.hypot(impactM, depthM);
  const softenedM = Math.hypot(distanceM, scaleM);
  expect(Math.hypot(...pull.pullMS2) / (gravityM3KgS2 * massKg * distanceM / softenedM ** 3)).toBeCloseTo(1, 12);
  expect(pull.pullMS2[0]).toBeGreaterThan(0);
  expect(pull.pullMS2[1]).toBe(0);
  const command = await webPullVerb.answer({ take, moment, args: ['0', '0', '0', String(impactM), '0', '1'] });
  expect(command).toEqual(succeeded({ pullMS2: [0, pull.pullMS2[0], pull.pullMS2[2]], coverageErrorMS2: 0 }));
  const lens = valueOf(await valueOf(await take('lens')).of(asked));
  const sight = { from: at, direction: [0, 0, 1], wideRad: 0.1, farthestM: 2 * depthM, maxErrorRad: 0 } satisfies LensSight;
  const ray = valueOf(lens.trace(sight, 1, [0, 0, 0]));
  // source: integrating transverse Plummer acceleration between equal distances D on either side of the lens.
  const expected = 4 * gravityM3KgS2 * massKg * impactM * depthM / (lightSpeedMS ** 2 * (impactM ** 2 + scaleM ** 2) * softenedM);
  expect(ray.sourceDirection![0] / expected).toBeCloseTo(1, 8);
  expect(ray.sourceDirection![1]).toBe(0);
  expect(ray.massScope).toBe('web');
  expect(ray.coverageErrorRad).toBe(0);
});

it.each([11, 23, 37])('traces an exterior stellar ray and a Schwarzschild hole in test universe %i', async seed => {
  const massKg = seed * solarMassKg;
  const gravityM = gravityM3KgS2 * massKg / lightSpeedMS ** 2;
  const impactM = 2e10, depthM = 1e13;
  const from = positionAt(root, [0, 0, 0]);
  const sight = { from, direction: [0, 0, 1], wideRad: 0.1, farthestM: 2 * depthM, maxErrorRad: 0 } satisfies LensSight;
  const asked = { address: WHOLE_UNIVERSE, moment };
  const basis = { address, massKg, place: positionAt(root, [impactM / parsecM, 0, depthM / parsecM]) };
  const star = fromWeb({ ...basis, profile: { kind: 'opaque-sphere', radiusM: 4e9 } }, seed);
  const starLens = valueOf(await valueOf(await star('lens')).of(asked));
  const measured = valueOf(starLens.trace(sight, 1, [0, 0, 0]));
  expect(measured.sourceDirection![0] / (4 * gravityM / impactM)).toBeCloseTo(1, 5);

  const hole = fromWeb({ ...basis, profile: { kind: 'hole', spin: [0, 0, 0] } }, seed);
  const holeLens = valueOf(await valueOf(await hole('lens')).of(asked));
  const exact = valueOf(holeLens.trace(sight, 1, [0, 0, 0]));
  expect(exact.sourceDirection![0] / (4 * gravityM / impactM)).toBeCloseTo(1, 4);
  const unknown = fromWeb({ ...basis, profile: { kind: 'hole' } }, seed);
  const lens = valueOf(await valueOf(await unknown('lens')).of(asked));
  expect(lens.trace(sight, 1, [0, 0, 0])).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  expect(valueOf(lens.trace({ ...sight, metric: 'weak-field' }, 1, [0, 0, 0]))).toEqual(measured);
});

it('rejects a cut whose omitted bending exceeds the requested error', async () => {
  const from = positionAt(root, [0, 0, 0]);
  const take = fromWeb({ address, place: positionAt(root, [1, 0, 100]), massKg: solarMassKg, profile: { kind: 'opaque-sphere', radiusM: 1e8 } }, 1, 2e-8);
  const lens = valueOf(await valueOf(await take('lens')).of({ address: WHOLE_UNIVERSE, moment }));
  const sight = { from, direction: [0, 0, 1], farthestM: 200 * parsecM, wideRad: 0.1, maxErrorRad: 1e-8 } satisfies LensSight;
  expect(lens.trace(sight, 1, [0, 0, 0])).toMatchObject({ ok: false, error: { kind: 'outside-law', law: 'gravity resolution' } });
});
