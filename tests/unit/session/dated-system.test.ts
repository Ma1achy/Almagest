import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../src/core/result';
import { SystemRecords, systemOfFrame } from '../../../src/engine/run/worlds/records';
import plug from '../../../src/session/star-systems/plug';
import { facesFor } from '../../../src/session/plug/faces';
import { SystemScenes } from '../../../src/session/star-systems/dated';
import type { AgeState } from '../../../src/universe/ages/face';
import type { Face } from '../../../src/universe/address/faces';
import { NONE } from '../../../src/universe/common';
import { steps } from '../../../src/universe/time/clock';
import { sceneFrame } from '../../../src/universe/time/scene-frames';
import { makeSystem } from '../../../src/universe/systems/make';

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
