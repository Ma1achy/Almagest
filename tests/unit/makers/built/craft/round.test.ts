import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { homely, room, roundsOf } from '../../../../../src/makers/built/craft/round';
import { MOST, withLife } from '../../../../../src/universe/common';
import { craftAt } from '../../../../../src/search/catalogue/craft';
import { makeSpaceWorksLevels } from '../../../../../src/engine/render/space-works/levels';
import type { Eye } from '../../../../../src/engine/render/level/world';
import { positionAt } from '../../../../../src/core/physics/frames/coordinates';
import { valueOf } from '../../../names/value';
import { datedHome } from '../space-works/home';
import { placed, systemFrame } from '../../../../../src/session/star-systems/scene';
import { outward } from '../../../../../src/universe/systems/orbits/outward';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { steps } from '../../../../../src/universe/time/clock';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { places } from '../../../../../src/universe/systems/orbits/orbit';

const bare = Array.from({ length: 2500 }, (_, i) => makeSystem({ seed: 77 + 104729 * i, mass: 0.75 + (i % 6) / 12, age: 4.6, metals: 0 })), at = (peoples: number) => bare.map(s => withLife(s, { imagined: 0, peoples })), all = at(0.5);
const met = all.flatMap(s => s.bodies.filter(b => b.kind !== 'star' && roundsOf(s, b).length).map(b => ({ s, b })));
it('go round few worlds: those where somebody could have come to building, and their neighbours', () => {
  const homes = all.reduce((a, s) => a + s.bodies.filter(b => homely(s, b)).length, 0), stations = met.filter(({ s, b }) => roundsOf(s, b).some(r => r.kind === 'space-station'));
  console.log('homely worlds', homes, 'with stations', stations.length, 'worlds with craft', met.length, 'systems', all.length);
  expect(stations.length / homes).toBeGreaterThan(MOST.peoples / 5); expect(stations.length / homes).toBeLessThan(MOST.peoples * 0.8); for (const { s, b } of stations) expect(homely(s, b)).toBe(true); expect(met.length).toBeGreaterThan(stations.length);
});
it('are the same when asked again, and lie over the air and inside the hold of their world', () => {
  for (const { s, b } of met) {
    const again = withLife(makeSystem(s.spec), { imagined: 0, peoples: 0.5 }); expect(roundsOf(again, again.bodies.find(x => x.id === b.id)!)).toEqual(roundsOf(s, b)); const [low, high] = room(s, b)!;
    for (const r of roundsOf(s, b)) { expect(r.heightM).toBeGreaterThanOrEqual(low); expect(r.heightM).toBeLessThanOrEqual(high); expect(r.shade).toBeGreaterThan(0); expect(r.shade).toBeLessThan(0.5); expect(r.sunWm2).toBeGreaterThan(0); if (b.ring) expect(b.radius + r.heightM).toBeLessThan(b.ring.inner); }
  }
});
it('are nowhere while the setting is down', () => {
  for (const s of bare.slice(0, 300)) for (const b of s.bodies) expect(roundsOf(s, b)).toEqual([]);
  const { s: { spec }, b } = met[0]!, s = makeSystem(spec), eye = outward(s)(places(s, 0n).get(b.id)!); expect(placed(s, systemFrame(s, sceneFrame(1), [0, 0, 0]), 0n, [eye[0] + 5 * b.radius, eye[1], eye[2]]).laid?.filter(l => l.kind !== 'made-thing') ?? []).toEqual([]);
});
it('stay where they are, the same to the last digit, when the setting is raised', () => {
  const rows = [0.1, 0.25, 0.5, 0.75, 1].map(k => at(k).slice(0, 1200)); let more = 0;
  for (const [i, s] of rows[0]!.entries()) for (const n of s.bodies.keys()) { let had = roundsOf(s, s.bodies[n]!); for (const row of rows.slice(1)) { const t = row[i]!, now = roundsOf(t, t.bodies[n]!); for (const r of had) expect(now).toContainEqual(r); more += now.length - had.length; had = now; } }
  expect(more).toBeGreaterThan(20);
});
it('opens the same station orbits through the dated catalogue and the shared world levels', async () => {
  const { system, home, address, bodyAddress, early, moment, take, missing, works } = await datedHome();
  const reading = valueOf(await works.of({ address, moment }));
  const stations = valueOf(await craftAt(take, { address, moment }));
  expect(stations.length).toBeGreaterThan(0);
  expect(valueOf(await craftAt(take, { address, moment: early }))).toEqual([]);
  expect(await craftAt(missing, { address, moment })).toEqual({
    ok: false, error: { kind: 'not-in-yet', face: 'peoples', asker: 'space-works' },
  });
  const frame = systemFrame(system, sceneFrame(1), [0, 0, 0]);
  const eye = { time: moment, at: positionAt(frame, [0, 0, 0]), frames: { scene: frame } } as Eye;
  const { levels } = makeSpaceWorksLevels(() => [{ systemFrame: frame, system, works: reading }]);
  const [root] = levels['space-works/system'].here({ address }, eye);
  const marks = [...levels['space-works/work-mark'].here(root!, eye)];
  expect(marks.map(mark => mark.station)).toEqual(stations.map(({ station }) => station));

  const after = moment + steps(1000);
  const moved = valueOf(await craftAt(take, { address, moment: after }));
  expect(moved.map(craft => craft.station.record.address)).toEqual(stations.map(craft => craft.station.record.address));
  expect(moved[0]!.station.orbitState.systemPositionM).not.toEqual(stations[0]!.station.orbitState.systemPositionM);
  const local = valueOf(await craftAt(take, { address: bodyAddress, moment }));
  expect(local).toEqual(stations.filter(({ station }) => station.record.placement.hostBodyId === home.id));
  for (const { station } of stations) {
    const body = system.bodies.find(b => b.id === station.record.placement.hostBodyId)!;
    const offsetM = Math.hypot(...station.orbitState.hostOffsetM);
    expect(offsetM).toBeGreaterThan(body.radius);
    if (body.ring) expect(offsetM).toBeLessThan(body.ring.inner);
  }
});
it('leave the colours of the warmth picture in every link and picture', () => { const text = readFileSync('src/engine/render/frame/export.ts', 'utf8'); for (const k of ['senseCold', 'senseWarm']) expect(text).toContain(`'${k}'`); });
