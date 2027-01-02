import { expect, it, vi } from 'vitest';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../src/core/result';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { WorldHost, WorldAsk } from '../../../../../src/engine/render/level/open-world';
import type { Eye } from '../../../../../src/engine/render/level/world';
import * as workers from '../../../../../src/engine/run/jobs/index';
import { cloudWorld } from '../../../../../src/kinds/land/weather/clouds';
import type { SkyRequest } from '../../../../../src/kinds/land/weather/sky/jobs';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { steps } from '../../../../../src/universe/time/clock';

const galaxy = childFrame(universeFrame(), { id: '10/1/2/3/0', kind: 'galaxy', unitPc: 1000 });
const system = childFrame(galaxy, { id: 'system', kind: 'system', unitPc: 1 });
const own = childFrame(system, { id: 'body', kind: 'body', unitPc: PC_PER_KM / 1000 });
const place = { galaxy: galaxy.id, star: [0, 0, 0, 0, 0] as const, body: own.id }, address = placeKey(place);
const radiusM = 6e6, distanceM = radiusM + 1e7;
const eye = { at: { frame: own, offset: [0, 0, distanceM] }, time: steps(0), focalPx: 100 } as Eye;
const request = { picture: true, debug: { system: 'light-picture/plain' } } as WorldAsk['request'];

function seen(sphere: object, clouds: () => Promise<object>, answer: object = succeeded({ extras: [] })) {
  const hearers = new Map<string, (moved: readonly string[]) => void>(), sent: SkyRequest[] = [], aired: number[] = [];
  const supplied = vi.spyOn(workers, 'hasWorkers').mockReturnValue(true);
  const crew = vi.spyOn(workers, 'work').mockReturnValue({ kept: async () => undefined, async request(_: unknown, job: string, data: SkyRequest) {
    if (job === 'sky-air') { aired.push(data.revision); return { result: succeeded({}) }; }
    if (job === 'sky') { sent.push(data); return { result: answer }; }
    return {};
  } } as unknown as ReturnType<typeof workers.work>);
  const faces = new Map<string, object>(), world = cloudWorld({ seed: 1, wake() {}, take: async (name: string) => {
    if (!faces.has(name)) faces.set(name, succeeded({ of: name === 'changes' ? async () => succeeded({ state: 'as made' }) : clouds, moved(hear: (moved: readonly string[]) => void) { hearers.set(name, hear); } }));
    return faces.get(name);
  } } as unknown as WorldHost);
  const body = { address, own, place, system, distanceM, sphere: { radiusM, albedo: 0.1, ...sphere } };
  function frame() {
    world.begin!(request);
    const levels = world.levels({ request } as WorldAsk), cell = [...levels['cloud-volumes']!.here(body, eye)][0]!, asks = levels['cloud-volumes']!.attached!(cell, eye);
    if (asks.includes('cloud-volumes/sky')) for (const sky of levels['cloud-volumes/sky']!.here(cell, eye)) levels['cloud-volumes/sky']!.flat(sky, eye, new FlatScene(), 100, 1);
    return asks;
  }
  return { frame, world, hearers, sent, aired, end() { supplied.mockRestore(); crew.mockRestore(); } };
}

it('asks for the sky of a world with air before the page itself has opened its weather, and for none where no air is', async () => {
  const never = () => new Promise<object>(() => {}), airy = seen({ land: {} }, never);
  expect(airy.frame()).toEqual(['cloud-volumes/sky']);
  await vi.waitFor(() => { expect(airy.sent).toHaveLength(1); });
  airy.end();
  const bare = seen({ land: {}, airless: true }, never);
  expect(bare.frame()).toEqual([]);
  bare.end();
});

it('says nothing of a world that turns out to have no sky', async () => {
  const none = seen({ land: {} }, () => new Promise<object>(() => {}), failed({ kind: 'nothing-there', address, what: 'an atmosphere' }));
  none.frame();
  await vi.waitFor(() => { expect(none.sent).toHaveLength(1); });
  await new Promise(done => { setTimeout(done); });
  none.frame();
  expect(none.world.faults).toEqual([]);
  none.end();
});

// source: an arrival at Earth on the chip (2 January 2027), the mean of its ground came after 118 s and laid the whole sky again
it('lays no sky anew when its light, the mean of its ground or the page\'s own weather, waters and crust come later, and one for each edit of its own world', async () => {
  const { frame, hearers, aired, end } = seen({ land: {} }, async () => succeeded({ sky() {} })), revisions = () => [...new Set(aired)];
  const pictures = async () => { for (let turn = 0; turn < 5; turn++) { frame(); await new Promise(done => { setTimeout(done); }); } };
  await vi.waitFor(() => { frame(); expect([...hearers.keys()]).toEqual(expect.arrayContaining(['changes', 'clouds'])); expect(revisions()).toEqual([0]); });
  for (const name of ['clouds', 'light', 'ground-mean', 'weather', 'waters', 'crust']) hearers.get(name)?.([address]);
  hearers.get('changes')!([placeKey({ ...place, body: 'another' })]);
  await pictures();
  expect(revisions()).toEqual([0]);
  hearers.get('changes')!([address]);
  await pictures();
  expect(revisions()).toEqual([0, 1]);
  end();
});
