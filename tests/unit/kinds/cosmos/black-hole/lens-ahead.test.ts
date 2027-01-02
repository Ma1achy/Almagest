import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { gravityM3KgS2, lightSpeedMS } from '../../../../../src/core/physics/constants';
import { childFrame, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../src/core/result';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import lensPlug from '../../../../../src/engine/render/light/lens/plug';
import type { Bending } from '../../../../../src/engine/render/light/lens/ahead';
import { FRAME_POINT_WORDS } from '../../../../../src/engine/render/picture/contract';
import { openHoles } from '../../../../../src/kinds/cosmos/black-hole/picture/host.gpu';
import picturePlug from '../../../../../src/kinds/cosmos/black-hole/picture/plug';
import { gravity } from '../../../../../src/makers/cosmos/galaxy/physics/gravity';
import { stellarHole } from '../../../../../src/makers/cosmos/holes/stellar';
import { facesFor } from '../../../../../src/session/plug/faces';
import type { Plug } from '../../../../../src/session/plug/contract';
import { systemFrame } from '../../../../../src/session/star-systems/placement';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { outward } from '../../../../../src/universe/systems/orbits/outward';
import { places } from '../../../../../src/universe/systems/orbits/orbit';
import type { StarSystem } from '../../../../../src/universe/systems/record';

beforeAll(() => { vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 4, STORAGE_BINDING: 8, COPY_DST: 2, COPY_SRC: 1, RENDER_ATTACHMENT: 16 }); });
afterAll(() => { vi.unstubAllGlobals(); });

const place = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const }, address = placeKey(place), moment = 0n;

function holeSystem(): StarSystem {
  for (let seed = 1; seed < 4000; seed++) {
    const system = makeSystem({ seed, mass: 25, age: 1, metals: 0, dead: 25 });
    if (system.bodies.some(body => stellarHole(body) && !body.fed)) return system;
  }
  throw new Error('No system with a bare black hole among the seeds');
}
const system = holeSystem(), hole = system.bodies.find(stellarHole)!;
const galaxyFrame = childFrame(universeFrame(), { id: place.galaxy, kind: 'galaxy', unitPc: 1000 });
const frame = systemFrame(system, galaxyFrame, [0, 0, 0], address);
const ages: Plug = { id: 'ages-here', name: 'Ages', ticket: 'test', gives: { ages: { open: async () => ({ of: async () => succeeded({ system: { system, ageGyr: 1, moment } } as never) }) } } };
const nothing = () => failed({ kind: 'part-not-in-yet', what: 'galaxy' } as const);
const gravityHere = (given: boolean): Plug => ({ id: 'gravity-here', name: 'Gravity', ticket: 'test', reads: ['ages', 'galaxy'], gives: { gravity: { from: ['ages', 'galaxy'], open: async take => given ? gravity(take)
  : { of: async () => succeeded({ at: nothing, pullMS2: nothing, potentialM2S2: nothing }) } } } });

const distanceM = 2e9, focalPx = 1000;
const at = outward(system)(places(system, moment).get(hole.id)!);
const eye = [at[0], at[1], at[2] - distanceM] as const;
const einsteinRad = Math.sqrt(4 * gravityM3KgS2 * hole.mass / (lightSpeedMS ** 2 * distanceM));

const galaxyAsked = vi.fn();

async function starsSeen(bending: Bending | undefined, given = true) {
  const galaxy: Plug = { id: 'galaxy-here', name: 'Galaxy', ticket: 'test', gives: { galaxy: { open: async () => ({ of: async () => { galaxyAsked(); return succeeded({ record: { address: place.galaxy } } as never); } }) } } };
  const take = facesFor([ages, galaxy, gravityHere(given), lensPlug, picturePlug as Plug], { seed: 1, how: NONE })(picturePlug as Plug);
  const asked: string[] = [], host = await openHoles({ device: { adapterInfo: {}, limits: {}, createTexture: () => ({ createView: () => ({}), destroy() {} }), createSampler: () => ({}) } } as never,
    face => { asked.push(face); return take(face); });
  const faults: string[] = [], floats = Float32Array.from([...Array(8).fill(0), 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0]);
  const seen = {
    camera: { width: 400, height: 400, sensorShortMm: 400, focalLength_mm: focalPx }, reading: { faults },
    scene: { spaces: [{ frame, bending }] }, points: { light: { bands: visibleBands, revision: 1 }, view: { rows: { stride: 20, floats }, eye: () => [...eye] } },
  } as never;
  host.prepare(seen);
  // source: OURS, the lens face opens with its first import, which has no set time
  await vi.waitFor(() => { expect(host.waiting).toBeFalsy(); }, { timeout: 60_000, interval: 10 });
  host.prepare(seen);
  const beside = einsteinRad / 2, starM = 1e15, data = new Float32Array(2 * FRAME_POINT_WORDS);
  data.set([eye[0] + starM * Math.sin(beside), eye[1], eye[2] + starM * Math.cos(beside), 0, 1, 1, 1, 0, 1]);
  data.set([eye[0] + starM * Math.sin(.15), eye[1], eye[2] + starM * Math.cos(.15), 0, 1, 1, 1, 0, 1], FRAME_POINT_WORDS);
  const scene = { framePointBatches: [{ count: 2, data, hasOpaque: false, generalCandidates: 0 }], view: { width: 400, height: 400, focalPx } };
  host.giveLight!(seen, scene as never, {} as never);
  host.destroy();
  const [batch] = scene.framePointBatches, turns = Array.from({ length: batch!.count }, (_, i) => Math.atan2(batch!.data[i * FRAME_POINT_WORDS]! - eye[0], batch!.data[i * FRAME_POINT_WORDS + 2]! - eye[2]));
  return { turns, asked, faults };
}

it('bends the stars behind a dark hole of a system by the masses the lens face gives', async () => {
  const { turns, asked, faults } = await starsSeen({ system: address, frame, moment });
  expect(faults).toEqual([]);
  expect(asked).toEqual(['lens']);
  expect(galaxyAsked, 'the bodies of a system bend without the record of its galaxy').not.toHaveBeenCalled();
  expect(turns).toHaveLength(3);
  // source: Schneider, Ehlers & Falco 1992, the point lens, (β ± √(β² + 4 θE²)) / 2
  const root = Math.sqrt(.25 + 4);
  expect(turns[0]! / (einsteinRad * (.5 + root) / 2)).toBeCloseTo(1, 1);
  expect(turns[1]! / (einsteinRad * (.5 - root) / 2)).toBeCloseTo(1, 1);
  expect(turns[2]).toBeCloseTo(.15, 5);
});

it('leaves the sky as it is where no mass is given, and says why', async () => {
  expect((await starsSeen(undefined)).turns).toHaveLength(2);
  const { turns, faults } = await starsSeen({ system: address, frame, moment }, false);
  expect(turns).toHaveLength(2);
  expect(faults.join()).toContain('Not in yet');
});
