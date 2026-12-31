import { expect, it } from 'vitest';
import { broken } from '../../../../src/core/result';
import { dot, len, sub, unit } from '../../../../src/core/math/vec';
import { reefPlace, reefPlaceScene } from '../../../../src/makers/life/reef/places';
import { seaSeen } from '../../../../src/makers/life/alien-seas/places';
import { designedFace } from '../../../../src/session/worlds/design/face';
import { designNamed } from '../../../../src/session/worlds/design';
import { groundDesignNames, imaginedDesignNames } from '../../../../src/session/worlds/design/ground';
import type { Ground } from '../../../../src/kinds/land/planet/land/ground/gives';
import type { Waters } from '../../../../src/makers/land/waters/gives';
import type { Answer, Face, Take } from '../../../../src/universe/address/faces';

const absent: Face<unknown> = { of: async () => broken('A design answers for itself') };
const take: Take = face => broken('A design must open without the catalogue face ' + face);

it('reaches imagined places by name alone and leaves them out of what stands by default', () => {
  expect(imaginedDesignNames).toEqual(expect.arrayContaining(['alien-sea-shallows', 'alien-dyad', 'alien-tethra', 'alien-foamcoast']));
  expect(groundDesignNames.filter(name => name.startsWith('alien-'))).toEqual([]);
});

it.each(['shallows', 'purple', 'vents'] as const)('opens the sea of %s with its own water over its own bed', async sea => {
  const { eye, under, sea: { chl }, dyes } = seaSeen(sea);
  const design = designNamed('alien-sea-' + sea)!, asked = { address: design.address, moment: 0n };
  const world = design.scene.spheres.find(({ id }) => id === design.body)!, seen = sub(design.scene.look!.eye, world.position);
  expect(len(seen) - world.radiusM).toBeCloseTo(eye[2] - under, 1);
  expect(Math.abs(dot(design.scene.look!.fwd, design.scene.look!.up))).toBeLessThan(0.3);
  const waters = await designedFace('waters', absent, take).of(asked) as Answer<Waters>;
  if (!waters.ok) return broken(JSON.stringify(waters.error));
  const read = waters.value.at({ direction: unit(seen), cellM: 0.5 });
  if (!read.ok) return broken(JSON.stringify(read.error));
  expect(read.value.bodyKind).toBe('sea');
  expect(read.value.bedHeightM).toBeLessThan(eye[2] - under);
  expect(Math.abs(read.value.stillLevelM)).toBeLessThan(1);
  expect(read.value.column.optics.extinctionLmsPerM[1]).toBeGreaterThan(dyes.length ? 0.15 : 0.03);
  expect(read.value.column.optics.pigmentScatteringPerM).toBeCloseTo(0.3 * chl ** 0.62, 5);
  const ground = await designedFace('ground', absent, take).of(asked) as Answer<Ground>;
  if (!ground.ok) return broken(JSON.stringify(ground.error));
  const bed = ground.value.heightAt!({ direction: unit(seen), cellM: 0.5 });
  if (!bed.ok) return broken(JSON.stringify(bed.error));
  expect(Math.abs(bed.value - read.value.bedHeightM)).toBeLessThan(0.5);
});

it('opens the reef garden at the camera of its old picture, with its colonies above the ground', async () => {
  const design = designNamed('reef-garden-2m')!, asked = { address: design.address, moment: 0n };
  const world = design.scene.spheres.find(({ id }) => id === design.body)!, seen = sub(design.scene.look!.eye, world.position);
  const { want } = reefPlace('garden-2m');
  expect(len(seen) - world.radiusM).toBeCloseTo(want.eye[2], 1);
  const ground = await designedFace('ground', absent, take).of(asked) as Answer<Ground>;
  if (!ground.ok) return broken(JSON.stringify(ground.error));
  const bed = ground.value.heightAt!({ direction: unit(seen), cellM: 0.5 });
  expect(bed.ok && bed.value).toBeLessThan(want.eye[2] - 0.6);
  const { meshes, copies } = reefPlaceScene('garden-2m');
  expect(meshes.length).toBeGreaterThan(20);
  expect([...copies].length).toBeGreaterThan(300);
});
