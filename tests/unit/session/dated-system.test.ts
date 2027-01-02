import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../src/core/result';
import { SystemRecords, systemOfFrame } from '../../../src/engine/run/worlds/records';
import { defaultCamera } from '../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../src/engine/render/debug-picture/scene';
import { DEBUG } from '../../../src/engine/run/config/debug-overlay';
import plug from '../../../src/session/star-systems/plug';
import { facesFor } from '../../../src/session/plug/faces';
import { SystemScenes } from '../../../src/session/star-systems/births/dated';
import { formationView } from '../../../src/session/star-systems/births/formation-view';
import { stateAt, type AgeState } from '../../../src/universe/ages/face';
import { ageRefusal } from '../../../src/universe/ages/addressed';
import type { Face } from '../../../src/universe/address/faces';
import { NONE } from '../../../src/universe/common';
import { steps } from '../../../src/universe/time/clock';
import { sceneFrame } from '../../../src/universe/time/scene-frames';
import { makeSystem } from '../../../src/universe/systems/make';
import { AU } from '../../../src/universe/systems/record';
import { systemAt } from '../../../src/universe/births/face';
import { causalRingsOf } from '../../../src/universe/births/satellites/rings';
import { ringsOf } from '../../../src/kinds/cosmos/ring/record';
import ages from '../../../src/session/ages/plug';
import { valueOf } from '../names/value';
import { lifeJourney } from '../universe/ages/catalogue-journey';

const first = makeSystem({ seed: 5, mass: 1, age: 4.6, metals: 0 });
const second = makeSystem({ seed: 33, mass: 1, age: 4.6, metals: 0 });
const parent = sceneFrame(1);
const a = { parent, address: 'stars/5', atGalaxyUnits: [0, 0, 0] } as const;
const b = { parent, address: 'stars/33', atGalaxyUnits: [0.1, 0, 0] } as const;
const moment = steps(43200);
const universe = { seed: 1, how: NONE };

it('holds two addressed systems under their tree frames and samples their orbits at the asked moment', async () => {
  const of = vi.fn<Face<AgeState>['of']>(async ({ address, moment }) => {
    const system = address === a.address ? first : second;
    return succeeded({
      phase: 'living', stage: 'living', ageGyr: system.spec.age, born: 0n, changes: [],
      system: { ageGyr: system.spec.age, moment, system, tracks: new Map(), water: { innerAu: 0, outerAu: 0 }, gone: new Map() },
    });
  });
  const take = facesFor([plug, {
    id: 'ages', name: 'Ages', ticket: 'ages', gives: { ages: { open: async () => ({ of }) } },
  }], universe)(plug);
  const scenes = new SystemScenes();
  const [atA, atB] = await Promise.all([scenes.at(take, { ...a, moment: 0n }), scenes.at(take, { ...b, moment })]);
  const laterA = await scenes.at(take, { ...a, moment });
  const thenB = await scenes.at(take, { ...b, moment });

  expect(of.mock.calls.map(([ask]) => ask)).toEqual([
    { address: a.address, moment: 0n }, { address: b.address, moment },
    { address: a.address, moment }, { address: b.address, moment },
  ]);
  if (!atA.ok || !atB.ok || !laterA.ok || !thenB.ok) throw new Error('Expected both dated systems');
  expect(atA.value.frame.parent).toBe(parent);
  expect(atB.value.frame.parent).toBe(parent);
  expect(atA.value.frame.id).not.toBe(atB.value.frame.id);
  expect(laterA.value.frame).toBe(atA.value.frame);
  expect(thenB.value.frame).toBe(atB.value.frame);
  expect(systemOfFrame(atA.value.frame)).toBe(first);
  expect(systemOfFrame(atB.value.frame)).toBe(second);
  expect(new SystemRecords().changes([parent, atA.value.frame, atB.value.frame])).toEqual(
    new Map([[atA.value.frame.id, first], [atB.value.frame.id, second]]),
  );
  const moving = first.bodies.find(body => body.orbit)!;
  expect(atA.value.spheres.find(sphere => sphere.id === moving.id)?.position).not.toEqual(
    laterA.value.spheres.find(sphere => sphere.id === moving.id)?.position,
  );
  expect(laterA.value.time).toBe(moment);
});

it('keeps the frame address when the owner supplies a changed record at a later moment', async () => {
  const later = { ...first, bodies: first.bodies.filter(body => body.kind === 'star'), belts: [] };
  const take = facesFor([plug, {
    id: 'ages', name: 'Ages', ticket: 'ages', gives: { ages: { open: async () => ({
      of: async ({ moment }) => succeeded({
        phase: 'living', stage: 'living', ageGyr: first.spec.age, born: 0n, changes: [],
        system: { ageGyr: first.spec.age, moment, system: moment === 0n ? first : later, tracks: new Map(), water: { innerAu: 0, outerAu: 0 }, gone: new Map() },
      }),
    }) } },
  }], universe)(plug);
  const scenes = new SystemScenes();
  const after = await scenes.at(take, { ...a, moment });
  const before = await scenes.at(take, { ...a, moment: 0n });
  if (!after.ok || !before.ok) throw new Error('Expected both dated records');
  expect(after.value.frame.id).toBe(before.value.frame.id);
  expect(after.value.frame.offset).toEqual(before.value.frame.offset);
  expect(systemOfFrame(after.value.frame)).toBe(later);
  expect(systemOfFrame(before.value.frame)).toBe(first);
  expect(before.value.spheres.length).toBeGreaterThan(after.value.spheres.length);
});

it('returns a named missing face result and preserves a refusal from the owner', async () => {
  const scenes = new SystemScenes(), asked = { ...a, moment: 0n };
  const missing = facesFor([plug], universe)(plug);
  expect(await scenes.at(missing, asked)).toEqual(failed({ kind: 'not-in-yet', face: 'ages', asker: plug.id }));

  const refusal = failed({ kind: 'outside-law', law: 'stellar evolution', says: 'The law ends before this moment' });
  const take = facesFor([plug, {
    id: 'ages', name: 'Ages', ticket: 'ages', gives: { ages: { open: async () => ({ of: async () => refusal }) } },
  }], universe)(plug);
  expect(await scenes.at(take, asked)).toBe(refusal);
});

it('passes every body of a dated system to the picture-size selector', async () => {
  const own = first.bodies.find(body => body.orbit)!;
  const bodies = Array.from({ length: 40 }, (_, i) => ({ ...own, id: `body-${i}` }));
  const system = { ...first, bodies: [...first.bodies, ...bodies] };
  const take = facesFor([plug, {
    id: 'ages', name: 'Ages', ticket: 'ages', gives: { ages: { open: async () => ({ of: async ({ moment }) => succeeded({
      phase: 'living', stage: 'living', ageGyr: system.spec.age, born: 0n, changes: [],
      system: { system, moment, ageGyr: system.spec.age, tracks: new Map(), water: { innerAu: 0, outerAu: 0 }, gone: new Map() },
    }) }) } },
  }], universe)(plug);
  const scene = valueOf(await new SystemScenes().at(take, { ...a, moment }, [0, 0, 0]));
  expect(scene.omittedBalls).toBe(0);
  expect(scene.spheres.map(sphere => sphere.id)).toEqual(expect.arrayContaining(bodies.map(body => body.id)));
});

it('draws a ring only when its dated origin exists and passes its formation record to the ring table', async () => {
  const parent = first.bodies.find(body => body.kind === 'planet')!;
  const ringed = { ...parent, ring: { inner: 1.2 * parent.radius, outer: 2.5 * parent.radius, depth: 0.5, ice: 0.9, seed: 5 } };
  const system = { ...first, bodies: first.bodies.map(body => body === parent ? ringed : body) };
  const born = valueOf(systemAt(first.spec, 0n));
  const initial = causalRingsOf(system, 0n, first.spec.age * 1000).find(ring => ring.hostBodyId === ringed.id)!;
  const origin = { ...initial, outerM: 2.25 * ringed.radius };
  const take = facesFor([plug, {
    id: 'ages', name: 'Ages', ticket: 'ages', gives: { ages: { open: async () => ({ of: async ({ moment }) => succeeded({
      phase: 'living', stage: 'main sequence', ageGyr: first.spec.age, born: 0n, changes: [],
      system: { system, moment, ageGyr: first.spec.age, tracks: new Map(), water: { innerAu: 0, outerAu: 0 }, gone: new Map() },
    }) }) } },
  }, {
    id: 'births', name: 'Births', ticket: 'births', gives: { births: { open: async () => ({ of: async ({ moment, address }) =>
      succeeded({ ...born, system, moment, address, rings: moment === 0n ? [] : [origin] }),
    }) } },
  }], universe)(plug);
  const scene = new SystemScenes();
  const earlier = valueOf(await scene.at(take, { ...a, moment: 0n }));
  const later = valueOf(await scene.at(take, { ...a, moment }));
  expect(earlier.spheres.find(sphere => sphere.id === ringed.id)?.ring).toBeUndefined();
  const after = later.spheres.find(sphere => sphere.id === ringed.id)?.ring;
  expect(after).toMatchObject({ outer: origin.outerM, origin });
  expect(ringsOf(after!, ringed.radius)).toEqual(ringsOf(ringed.ring, ringed.radius, origin));
});

it('places the seeded catalogue cloud, disc and white dwarf and retraces the same scene', async () => {
  const catalogue = facesFor([plug, ages], universe)(plug);
  // source: the first star selected by catalogueJourney in seed 1
  const address = '10/297/449/222/0>14/-1/0/0/15';
  const journey = await lifeJourney(valueOf(await catalogue('ages')), address);
  if (!journey) expect.fail(address + ' must have a dated cloud, disc and white dwarf');
  const { dates, spec } = journey;
  const of: Face<AgeState>['of'] = async asked => {
    expect(asked.address).toBe(address);
    const reading = stateAt({ spec }, asked.moment);
    return reading.ok ? reading : ageRefusal(reading.error, asked.address);
  };
  const take = facesFor([plug, { ...ages, gives: { ages: { open: async () => ({ of }) } } }], universe)(plug);
  const scenes = new SystemScenes();
  const picture = async (moment: bigint) => {
    const reading = await scenes.at(take, { ...a, address, moment });
    if (!reading.ok) expect.fail(`${address} at ${moment}: ${JSON.stringify(reading.error)}`);
    return reading.value;
  };
  const before: Awaited<ReturnType<typeof picture>>[] = [];
  for (const time of dates) before.push(await picture(time));
  expect(before[0]?.spheres).toEqual([]);
  const cloudRecord = valueOf(await of({ address, moment: dates[0] })).system!.formation!.cloud;
  expect(before[0]!.frame.radius).toBe(cloudRecord.coreRadiusAu * AU);
  expect(before[1]?.spheres.some(sphere => sphere.birth)).toBe(true);
  expect(before[2]?.spheres.some(sphere => sphere.star)).toBe(true);
  expect(before[3]!.spheres[0]!.radiusM).toBeGreaterThan(before[2]!.spheres[0]!.radiusM);
  expect(before[4]?.spheres.some(sphere => sphere.compact?.star.kind === 'white dwarf')).toBe(true);
  const overlay = formationView({ take, wake() {} }), camera = defaultCamera(640, 480), debug = { ...DEBUG, system: 'star-systems/formation' };
  const lines = (scene: (typeof before)[number]) => {
    const out = new FlatScene();
    const frames = { scene: parent, known: [parent, scene.frame] };
    const request = { address, time: scene.time, camera, frames, debug, viewChanged: true };
    overlay.levels({ request, camera, bodies: scene });
    overlay.drawView!(out, 'formation', request);
    return out.lines.words.slice(0, out.lines.count * out.lines.stride);
  };
  const cloud = lines(before[0]!);
  expect(cloud.length).toBeGreaterThan(0);
  expect(lines(before[1]!).length).toBeGreaterThan(0);
  expect(lines(before[4]!).length).toBe(0);
  for (const [index, time] of [...dates].reverse().entries()) {
    const back = await picture(time);
    expect(back).toEqual(before.at(-1 - index));
    if (time === dates[0]) expect(lines(back)).toEqual(cloud);
  }
  const card = plug.verbs.find(verb => verb.name === 'births')!;
  const cloudReading = valueOf(await card.answer({ args: ['picture', address], flags: {}, take, address, moment: dates[0]!, ...universe }));
  expect(cloudReading).toMatchObject({ address, stage: 'cloud', cloudRadiusAu: expect.any(Number), bodies: [] });
}, 60000);
