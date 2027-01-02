import { expect, it } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import ages from '../../../../src/session/ages/plug';
import { stopOf } from '../../../../src/journey/trip/order';
import { zoomed } from '../../../../src/session/map/camera';
import map from '../../../../src/session/map/plug';
import { starAround } from '../../../../src/search/distance/around';
import type { Plug } from '../../../../src/session/plug/contract';
import { facesFor } from '../../../../src/session/plug/faces';
import { HOME } from '../../../../src/universe/address/home';
import { spacing } from '../../../../src/universe/address/field';
import { placeKey, placeParts } from '../../../../src/universe/address/place-key';
import births from '../../../../src/universe/births/plug';
import { NONE } from '../../../../src/universe/common';
import { keyOf } from '../../../../src/universe/rows';
import { valueOf } from '../../names/value';

const galaxy = keyOf(HOME), star = '10/273/448/247/0>14/-1/0/0/16403';
const homeMpc = HOME.cell.map(i => i * spacing(HOME.level)) as [number, number, number];
const view = { widthPx: 800, heightPx: 600, most: 64 };
const moment = 0n;
let radiusM = 1;

// source: test fixture, a flat ground with one river
const sky: Plug = {
  id: 'test-sky', name: 'Fixed sky and ground', ticket: 'test',
  gives: {
    web: { open: async () => ({ of: async () => succeeded({
      overdensity: () => succeeded(0), flowKmS: () => succeeded([0, 0, 0]),
      galaxies: () => [{ address: HOME, atMpc: homeMpc, haloMassSun: 1e12, starMassSun: 5e10 }],
    }) }) },
    'star-tree': { open: async () => ({ of: async () => succeeded({
      near: () => [{ address: star, place: [14, -1, 0, 0, 16403], atPc: [8000, 0, 0], massSun: .08, ageGyr: 6, lightLsunR: .16 }],
      starsPerPc3: () => succeeded(.1),
      branches: { cells: [], clusters: [], star: () => succeeded({ address: star, place: [14, -1, 0, 0, 16403], atPc: [8000, 0, 0], massSun: .08, ageGyr: 6, lightLsunR: .16, ironDex: 0 }) } as never,
    }) }) },
    'star-around': { from: ['star-tree'], open: async (take, universe) => starAround(take, universe) },
    ground: { open: async () => ({ of: async () => succeeded({
      radiusM, at: ({ direction }) => succeeded({ reliefM: 10, figureRiseM: 0, normal: direction, rockId: 'basalt', looseM: 0, flowM3S: direction[2] > 0 ? 3 : 0 }),
    }) }) },
  },
};
const observer = { id: 'test', name: 'Observer', ticket: 'test', reads: ['map', 'births'] } satisfies Plug;
const open = () => facesFor([births, ages, map, sky], { seed: 1, how: NONE })(observer);
const of = async (address: string) => valueOf(await valueOf(await open()('map')).of({ address, moment }));

it('opens at once and answers the web of galaxies, then a galaxy and its stars', async () => {
  const web = await of('');
  expect(valueOf(web.view(view)).coming).toEqual(['the place']);
  const picture = valueOf(await web.settle(view));
  expect(picture.marks.map(mark => mark.kind)).toContain('galaxy');
  const inside = await of(galaxy);
  const near = valueOf(await inside.settle(view));
  const close = { ...near.camera, offsetM: [8000 * 3.0857e16, 0, 0] as [number, number, number], spanM: 10 * 3.0857e16 };
  const stars = valueOf(await inside.settle(view, close));
  expect(stars.marks.filter(mark => mark.kind === 'star system').map(mark => mark.address)).toContain(star);
});

it('goes from a system to a world, to its ground and down to metres, marking without moving anyone', async () => {
  const born = valueOf(await valueOf(await open()('births')).of({ address: star, moment }));
  radiusM = born.system.bodies.find(body => body.id === 'A5')!.radius;
  const system = await of(star);
  const whole = valueOf(await system.settle(view));
  expect(whole.marks.map(mark => mark.kind)).toContain('planet');
  const parts = valueOf(placeParts(star));
  const world = placeKey({ ...parts, body: 'A5' });
  const body = await of(world);
  const globe = valueOf(await body.settle(view));
  const ground = globe.marks.filter(mark => mark.kind === 'ground' || mark.kind === 'water');
  expect(ground.length).toBeGreaterThan(10);
  expect(ground[0]!.name).toContain('basalt 10 m');
  const spot = ground.find(mark => mark.address.startsWith(world + '>ground '))!;
  expect(valueOf(body.pick(view, spot.xPx, spot.yPx, globe.camera))).toMatchObject({ address: spot.address });
  const down = await of(spot.address);
  const near = valueOf(await down.settle(view));
  const metres = valueOf(await down.settle(view, zoomed(near.camera, near.camera.spanM / 100)));
  expect(metres.ruler.lengthM).toBe(20);
  expect(metres.marks.length).toBeGreaterThan(20);
  expect(metres.missing).toEqual([expect.objectContaining({ kind: 'not-in-yet', face: 'works' })]);
});

it('refuses a viewport and a span it cannot draw', async () => {
  const system = await of(star);
  expect(system.view({ ...view, widthPx: 0 })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  const picture = valueOf(await system.settle(view));
  expect(system.view(view, { ...picture.camera, spanM: 0 })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});

it('plans a route from a marked spot of the ground and draws it on the galaxy map', async () => {
  const born = valueOf(await valueOf(await open()('births')).of({ address: star, moment }));
  radiusM = born.system.bodies.find(body => body.id === 'A5')!.radius;
  const world = placeKey({ ...valueOf(placeParts(star)), body: 'A5' });
  const body = await of(world);
  const globe = valueOf(await body.settle(view));
  const mark = globe.marks.find(mark => mark.address.startsWith(world + '>ground '))!;
  const from = valueOf(stopOf(mark.address));
  expect(from.address).toBe(world);
  expect(from.spot).toBeDefined();
  const galaxyMap = await of(galaxy);
  const { itinerary, path } = valueOf(await galaxyMap.route({ from, to: { address: star + '>A3' }, pushMps2: 12, departMoment: moment }, 32));
  expect(itinerary.legs.map(leg => leg.kind)).toEqual(['transfer']);
  expect(path.pointsM).toHaveLength(32);
}, 300_000);
