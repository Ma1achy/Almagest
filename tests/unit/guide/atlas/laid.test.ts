import { expect, it } from 'vitest';
import { nodOn } from '../../../../src/engine/simulate/nods/stand';
import { atlasOn, fitsBody, landedOn } from '../../../../src/guide/atlas/meet';
import { all } from '../../../../src/guide/atlas/record';
import { atlasVerb } from '../../../../src/guide/atlas/verb';
import { laidAt } from '../../../../src/makers/shared/laid/face';
import { keptPlaces } from '../../../../src/makers/shared/laid/homes';
import { HOME_GALAXY_KEY, HOME_SYSTEM_KEY } from '../../../../src/makers/shared/laid/real-sky';
import { NONE, type Common } from '../../../../src/universe/common';
import { makeSystem } from '../../../../src/universe/systems/make';
import { places } from '../../../../src/universe/systems/orbits/orbit';

const realOverAny: Common = { ...NONE, systems: { 'laid-records.realSky': 2 } };
const systems = Array.from({ length: 1500 }, (_, i) => makeSystem({ seed: 1000 + 7919 * i, mass: 0.7 + (i % 7) / 10, age: 4.6, metals: 0 }));

it('lays the real sky over a second universe only when the setting asks for it', () => {
  expect(laidAt({ seed: 2, how: NONE }, { address: HOME_SYSTEM_KEY, moment: 0n }).ok).toBe(false);
  const sky = laidAt({ seed: 2, how: realOverAny }, { address: HOME_GALAXY_KEY, moment: 0n });
  expect(sky.ok && sky.value.nearStars?.length).toBe(8785);
});

it('gives the little system and every atlas globe a home of its own in each universe', () => {
  const two = keptPlaces(2), three = keptPlaces(3), little = two.find(p => p.id === 'little-system')!;
  expect(two.length).toBe(8 + 237);
  expect(new Set(two.map(p => p.address)).size).toBe(two.length);
  expect(three.find(p => p.id === 'little-system')!.address).not.toBe(little.address);
  expect(keptPlaces(2)).toEqual(two);
  const laid = laidAt({ seed: 2, how: NONE }, { address: little.address, moment: 0n });
  expect(laid.ok && laid.value.system?.bodies.length).toBe(17);
  expect(laidAt({ seed: 3, how: NONE }, { address: little.address, moment: 0n }).ok).toBe(false);
});

it('lays each atlas home as a system whose worlds can be placed', () => {
  for (const place of keptPlaces(3).filter(p => p.kind === 'Atlas world')) {
    const laid = laidAt({ seed: 3, how: NONE }, { address: place.address, moment: 0n });
    if (!laid.ok || !laid.value.system) throw new Error(place.id);
    const system = laid.value.system, where = places(system, 0n);
    expect(new Set(system.bodies.map(b => b.id)).size, place.id).toBe(system.bodies.length);
    for (const b of system.bodies) expect(where.get(b.id)!.every(Number.isFinite), `${place.id} ${b.id}`).toBe(true);
  }
});

it('puts finds where the rule puts them: by the world, rarely, the same when asked again', () => {
  const found = systems.flatMap(s => s.bodies.filter(b => b.make === 'rock' || b.make === 'ice').flatMap(b => nodOn(s, b, null, 2) ? [[s.spec, b.id, nodOn(s, b, null, 2)!.id] as const] : []));
  expect(found.length).toBeGreaterThan(0);
  expect(found.length).toBeLessThan(200);
  for (const [spec, id, nod] of found) { const s = makeSystem(spec); expect(nodOn(s, s.bodies.find(b => b.id === id)!, null, 2)!.id).toBe(nod); }
});

it('meets atlas worlds by chance on worlds that fit, with land, and life and peoples only when asked for', () => {
  const met = systems.flatMap(s => s.bodies.flatMap(b => { const m = atlasOn(s, b, NONE); return m ? [{ s, b, m }] : []; }));
  expect(met.length).toBeGreaterThan(5);
  expect(met.length / systems.reduce((n, s) => n + s.bodies.length, 0)).toBeLessThan(0.02);
  for (const { s, b, m } of met) {
    expect(fitsBody(all().find(w => w.id === m.world.id)!, s, b), m.world.id).toBe(true);
    expect(m.world.life).toBeNull();
    expect(m.world.people).toBeNull();
    expect(m.land.imagined).toBeUndefined();
    expect(m.world.honesty).not.toBe('invented');
  }
  const peopled = all().find(w => w.people && w.life && w.body.kind === 'planet')!;
  const full = landedOn(peopled, { imagined: 1, peoples: 1 });
  expect(full.world.people?.who).toBe(peopled.people!.who);
  expect(full.land.imagined).toBe(peopled.seed);
  expect(landedOn(peopled, { imagined: 1, peoples: 0 }).world.people).toBeNull();
});

it('answers the atlas verb', async () => {
  const ask = { flags: {}, seed: 3, how: NONE, moment: 0n, address: null, take: async () => { throw new Error('unused'); } };
  const listed = await atlasVerb({ ...ask, args: ['list'] });
  expect(listed.ok && (listed.value as { count: number; met: number })).toMatchObject({ count: 256, met: 237 });
  const met = await atlasVerb({ ...ask, args: ['meet'] });
  expect(met.ok).toBe(true);
  expect((await atlasVerb({ ...ask, args: ['on'] })).ok).toBe(false);
});
