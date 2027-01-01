import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { flightTarget } from '../../../../src/session/flight/address';
import { flightLens } from '../../../../src/engine/render/camera/flight/field-of-view';
import { cameraFovYDeg, defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { flightOptions } from '../../../../src/session/flight/options';
import { findAsked } from '../../../../src/search/find/verb';
import type { FinderCard } from '../../../../src/universe/address/find';
import { findRinged, findGiants } from '../../../../src/kinds/land/planet/find';
import { findBlooms } from '../../../../src/makers/life/star-life/find';
import { findNebulae } from '../../../../src/makers/cosmos/galaxy/physics/nebular/find';
import { findClusters } from '../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/tree/find';
import { NONE } from '../../../../src/universe/common';
import type { FaceName, Faces, Take } from '../../../../src/universe/address/faces';
import { catalogueAddress } from '../../../../src/universe/catalogue/address';
import { makeSystem } from '../../../../src/universe/systems/make';
import { steps } from '../../../../src/universe/time/clock';
import { placeParts } from '../../../../src/universe/address/place-key';

const galaxy = '10/273/448/247/0';
const star = galaxy + '>11/0/0/0/39';
const giant = star + '>A1';
const ground = giant + '>ground 0/0/0/0';
const region = giant + '>thing region/4';
const town = region + '/settlement/7';
const building = town + '/bldg/a';
const item = ground + '>thing reed:0:1';
const cloud = galaxy + '>0/3/0/0/35>dark-cloud';
const nebula = galaxy + '>0/3/0/0/36>planetary-nebula';
const cluster = galaxy + '>0/3/0/0/39>young-cluster';
const heart = galaxy + '>0/3/1/0/0';
const moment = steps(2), how = { ...NONE, imagined: 1, peoples: 1 };
const universe = { seed: 1, how };
const main = makeSystem({ seed: 1, mass: 1, age: 4, metals: 0 });
const primary = main.bodies.find(body => body.kind === 'star')!;
const planet = { ...main.bodies.find(body => body.kind === 'planet')!, id: 'A1', make: 'giant', ring: { depth: 0.4, outer: 30_000_000 } };
const system = { ...main, bodies: [primary, planet] };
const entry = { address: star, atPc: [0, 0, 0], place: [11, 0, 0, 0, 39] };
const part = (address: string, what: string) => failed({ kind: 'nothing-there', address, what });
const face = (value: unknown) => ({ of: async () => succeeded(value) });
const nebulae = [
  { address: cloud, atPc: [0, 5, 0], radiusPc: 2, kind: 'dark', form: 'dark-cloud' },
  { address: nebula, atPc: [1, 0, 0], radiusPc: 0.5, kind: 'planetary', form: 'planetary-nebula' },
];
const records = {
  ages: { of: async ({ address }: { address: string }) => address === star
    ? succeeded({ phase: 'living', catalogue: entry, system: { system } }) : part(address, 'star at this date') },
  ground: face({ reliefAt: () => succeeded(8) }),
  peoples: face({
    world: async () => succeeded({ regions: [{ regionAddress: region, centreDir: [1, 0, 0], angularRadiusRad: 0.1 }] }),
    town: async () => succeeded({ centreDir: [1, 0, 0], town: { centre: [0, 0], radiusM: 13 }, directionAt: () => [1, 0, 0] }),
  }),
  buildings: face({ plot: { areaM2: 64, centre: [0, 0] }, site: { centreDir: [1, 0, 0] } }),
  facts: { of: async () => failed({ kind: 'part-not-in-yet', what: 'placed item facts' }) },
  things: face({ near: () => succeeded([{ address: item, atM: [0, 3, 0], heightM: 2 }]) }),
  'star-life': face({ stage: 'bloom', coverMean: 0.05 }),
  'hole-records': face({ holes: [{ address: heart, kind: 'nucleus', gravityRadiusM: 1e8 }] }),
  'star-tree': face({ branches: { clusters: [{ address: cluster, atPc: [0, 0, 3], radiusPc: 2, count: 20, kind: 'young-cluster' }] },
    near: (centre: number[], radius: number) => Math.hypot(...centre) <= radius ? [entry] : [] }),
  'nebula-location': { of: async ({ address }: { address: string }) => {
    const found = nebulae.find(child => child.address === address);
    return found ? succeeded({ atPc: found.atPc, radiusPc: found.radiusPc }) : failed({ kind: 'nothing-there', address, what: 'nebula at this date' });
  } },
  nebulae: face({ children: nebulae }),
};
const take: Take = async <F extends FaceName>(name: F) => {
  const opened = (records as unknown as Partial<Faces>)[name];
  return opened ? succeeded(opened) : failed({ kind: 'not-in-yet', face: name, asker: 'catalogue target test' });
};

it('reads galaxy, star, body, ground, region, settlement, building, nebula, cluster, hole, cloud and an item by their full addresses', async () => {
  const scopes = [
    [galaxy, 'galaxy'], [star, 'system'], [giant, 'system'], [ground, 'system'], [region, 'system'],
    [town, 'system'], [building, 'system'], [nebula, 'space'], [cluster, 'space'], [heart, 'space'], [cloud, 'space'], [item, 'system'],
  ];
  for (const [address, kind] of scopes) {
    await expect(flightTarget(take, universe, { address: address!, moment })).resolves.toMatchObject({ ok: true, value: { address, kind } });
  }
  await expect(flightTarget(take, universe, { address: item, moment })).resolves.toMatchObject({
    ok: true, value: { site: { spot: { direction: [0, 1, 0] }, reliefM: 8, figureRiseM: 0 } },
  });
  await expect(flightTarget(take, universe, { address: star + '>X', moment })).resolves.toMatchObject({ ok: false, error: { what: 'body X at this date' } });
  await expect(flightTarget(take, universe, { address: galaxy + '>0/3/0/0/37>planetary-nebula', moment })).resolves.toMatchObject({
    ok: false, error: { what: 'nebula at this date' },
  });
  expect(catalogueAddress('10//448/247/0').ok).toBe(false);
  expect(placeParts(galaxy + '>11//0/0/39').ok).toBe(false);
  expect(placeParts(giant + '>ground 0/0/0/0>thing ').ok).toBe(false);
});

it('uses five registered finder records and returns framed dated flights with a search bound', async () => {
  const finders: FinderCard[] = [
    { names: ['ringed world'], read: findRinged },
    { names: ['giant'], read: findGiants },
    { names: ['star life'], read: findBlooms },
    { names: ['planetary nebula'], read: ask => findNebulae(ask, ['planetary']) },
    { names: ['cluster'], read: findClusters },
  ];
  const expected = [giant, giant, star, nebula, cluster];
  for (const [index, card] of finders.entries()) {
    const sought = await findAsked({ ...universe, take, address: galaxy, moment, args: [card.names[0]!, 'near', star], flags: { within: '15', budget: '1' },
      finders: [{ card, take }] });
    expect(sought).toMatchObject({ ok: true, value: {
      covered: { radiusPc: 15, budget: 1 }, matches: [{ address: expected[index], dateS: 2,
        go: expect.stringContaining(`go "${expected[index]}" --distance`), why: expect.any(String) }],
    } });
  }
});

it('validates the dated flight and camera settings together', () => {
  expect(flightOptions({ at: '2', aim: '90,-12', lens: '38', height: '18', spot: '0,0' })).toMatchObject({
    ok: true, value: { moment, aimDeg: [90, -12], lensDeg: 38, heightM: 18, spot: [1, 0, 0] },
  });
  const invalid: Record<string, string>[] = [{ at: '2', ticks: '0' }, { height: '2', distance: '90' }, { aim: '90,' }, { lens: '180' }, { stand: '8.2,0' }, { stand: '8.2,,0' }, { stand: '8,0,0', distance: '9' }];
  expect(flightOptions({ stand: '8.2,0,0.02' })).toMatchObject({ ok: true, value: { standKpc: [8.2, 0, 0.02] } });
  for (const flags of invalid) {
    expect(flightOptions(flags).ok).toBe(false);
  }
});

it('honours the flight field of view with physical camera optics fitted', () => {
  const camera = { ...defaultCamera(960, 600), focalLength_mm: 50, sensorShortMm: 24, framingCrop: 2 };
  const aimed = flightLens(camera, 40);
  expect(cameraFovYDeg(aimed)).toBeCloseTo(40, 12);
  expect(aimed.focalLength_mm).toBe(50);
  expect(aimed.sensorShortMm).toBe(24);
  expect(camera.framingCrop).toBe(2);
});
