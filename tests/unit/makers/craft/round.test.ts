/** Craft that a visitor meets (src/makers/craft/round.ts): few, by causes, the same at the same world, on ways that hold. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { homely, room, roundsLaid, roundsOf } from '../../../../src/makers/craft/round';
import { MOST, withLife } from '../../../../src/universe/common';
import { placeAt } from '../../../../src/engine/way';
import { outward, placed, systemFrame } from '../../../../src/engine/worlds/system/index';
import { sceneFrame } from '../../../../src/universe/time/scene-frames';
import { WORLD_KINDS } from '../../../../src/kinds/world';
import { steps } from '../../../../src/universe/time/clock';
import { makeSystem } from '../../../../src/universe/systems/make';
import { places } from '../../../../src/universe/systems/orbits/orbit';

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
it('come into the scene of the world one is at, and their kinds set them on their way', () => {
  const { s, b } = met.find(m => roundsOf(m.s, m.b).some(r => r.kind === 'space-station'))!, frame = systemFrame(s, sceneFrame(1), [0, 0, 0]), at = outward(s)(places(s, 0n).get(b.id)!), eye = [at[0] + 5 * b.radius, at[1], at[2]] as [number, number, number];
  const scene = placed(s, frame, 0n, eye), laid = roundsLaid(s, b, outward(s)); expect(scene.laid!.filter(l => l.kind !== 'made-thing')).toEqual(laid); expect(placed(s, frame, 0n, [at[0] + 5000 * b.radius, at[1], at[2]]).laid?.some(l => l.body === b.id) ?? false).toBe(false);
  for (const id of ['space-station', 'space-ship']) {
    const kind = WORLD_KINDS.find(k => k.id === id)!, wants = kind.wanted!(scene), mine = laid.filter(l => l.kind === id); if (!mine.length) { expect(wants).toBeNull(); continue; }
    const items = [...kind.place!.items({ seed: 1, settings: wants, body: { id: b.id, radiusM: b.radius, gravity: 9 } } as never, { frame: `${frame.id}/${b.id}/ground`, level: 0, at: [0, 0, 0] })]; expect(items).toHaveLength(mine.length);
    for (const [i, it] of items.entries()) { expect(it.place.frame).toBe(`${frame.id}/${b.id}`); const p = placeAt(it.place, steps(1000), 1), r = roundsOf(s, b).filter(x => x.kind === id)[i]!; expect(Math.hypot(...p.offset) / (b.radius + r.heightM)).toBeCloseTo(1, 9); expect((it.data as { seed: number }).seed).toBe(r.seed); }
    expect([...kind.place!.items({ seed: 1, settings: wants, body: { id: b.id, radiusM: b.radius, gravity: 9 } } as never, { frame: `${frame.id}/${b.id}/ground`, level: 0, at: [3, 0, 0] })]).toHaveLength(0);
  }
});
it('leave the colours of the warmth picture in every link and picture', () => { const text = readFileSync('src/engine/frame/export.ts', 'utf8'); for (const k of ['senseCold', 'senseWarm']) expect(text).toContain(`'${k}'`); });
