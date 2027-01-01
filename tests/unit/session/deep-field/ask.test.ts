import { expect, it } from 'vitest';
import { gravityM3KgS2 } from '../../../../src/core/physics/constants';
import type { BodyEnvironment } from '../../../../src/makers/cosmos/magnetism/face';
import { valueOf } from '../../names/value';
import { visitTo } from './visited';

const spec = { seed: 713, mass: 1, age: 4.6, metals: 0, stars: 1 };

it('tells the inside and the field of the world visited, not of the Earth', async () => {
  const { system } = visitTo(spec);
  const worlds = system.bodies.filter(({ kind }) => kind === 'planet');
  expect(worlds.length).toBeGreaterThan(1);
  for (const world of worlds) {
    const visit = visitTo(spec, world.id);
    const inside = valueOf(await visit.answer('inside')) as { id: string; massKg: number; shape: { meanRadiusM: number }; zones: { massShare: number }[] };
    expect(inside).toMatchObject({ id: world.id, massKg: world.mass });
    expect(inside.zones.reduce((sum, zone) => sum + zone.massShare, 0)).toBeCloseTo(1, 6);
    expect(gravityM3KgS2 * inside.massKg / inside.shape.meanRadiusM ** 2 / (gravityM3KgS2 * world.mass / world.radius ** 2)).toBeCloseTo(1, 2);
    const face = valueOf(await visit.take('magnetism')), environment = valueOf(await face.of({ address: visit.ask.address!, moment: 0n })) as BodyEnvironment;
    const field = valueOf(await visit.answer('field')) as { id: string; surfaceEquatorialDipoleT: number };
    expect(field).toMatchObject({ id: world.id, surfaceEquatorialDipoleT: environment.field.surfaceEquatorialDipoleT });
    expect(valueOf(await visit.answer('wind'))).toMatchObject({ id: world.id, loss: environment.kind === 'world' && environment.loss });
  }
});

it('finds a neighbour by its letter, the star of the world for deep star, and a preset only by its name', async () => {
  const { system } = visitTo(spec), world = system.bodies.find(({ kind }) => kind === 'planet')!, star = system.bodies.find(({ kind }) => kind === 'star')!;
  const visit = visitTo(spec, world.id);
  expect(valueOf(await visit.answer('inside', star.id.toLowerCase()))).toMatchObject({ id: star.id });
  expect(valueOf(await visit.answer('star'))).toMatchObject({ id: star.id });
  expect(await visit.answer('star', world.id)).toMatchObject({ ok: false, error: { kind: 'usage' } });
  expect(valueOf(await visit.answer('inside', 'jupiter'))).toMatchObject({ bodyClass: 'gas-giant' });
  expect(await visit.answer('inside', 'nowhere')).toMatchObject({ ok: false, error: { kind: 'usage' } });
});

it('says that a world must be visited, and passes on a system that is not in', async () => {
  const visit = visitTo(spec, 'A1'), unvisited = { ...visit.ask, address: null };
  const card = (await import('../../../../src/session/deep-field/plug')).default.verbs[0]!;
  expect(await card.answer({ ...unvisited, args: ['inside'] })).toEqual({ ok: false, error: { kind: 'usage', say: 'Visit a world first, or name one of deep presets' } });
  expect(await visitTo(spec, 'A1', 'magnetism').answer('inside')).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'magnetism' } });
});
