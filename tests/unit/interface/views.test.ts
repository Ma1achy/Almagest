import { describe, expect, it } from 'vitest';
import { convertVector } from '../../../src/core/frames';
import { answer } from '../../../src/photometric/body/arrive-worker';
import { systemFrames } from '../../../src/photometric/body/scene';
import { add, dot, unit, type V3 } from '../../../src/ui/travel';
import { steps } from '../../../src/universe/clock';
import { rig } from './rig';

const DEG = 180 / Math.PI;
describe('views worth having', () => {
  it('comes to a world with its light from the side, not full in the face', () => {
    const { engine, run } = rig(); engine.loadScene('two-suns');
    for (const id of ['world', 'moon']) {
      engine.go(id); run(20); const s = engine.system!, b = engine.sphere(id)!, sun = unit(add(engine.sphere('sun a')!.position, b.position, -1)), out = unit(add(engine.axes()[2], [0, 0, 0]));
      const phase = Math.acos(dot(out as V3, sun as V3)) * DEG; expect(phase).toBeGreaterThan(55); expect(phase).toBeLessThan(140); expect(s.spheres.length).toBe(4); expect(engine.mode).toBe('orbit');
    }
  });
  it('knows where the suns will stand, finds a place, and goes there', async () => {
    const { engine, session, run } = rig(); engine.loadScene('two-suns'); engine.land(); run(20);
    const job = engine.standJob(false, 2)!; expect(job.ways[0]).toHaveLength(193); expect(job.dayS).toBeCloseTo(86164, 0);
    // The suns' ways in the job are those of the scene when the clock gets there.
    const w = engine.sphere('world')!, t0 = engine.system!.time;
    for (const i of [0, 48, 150]) { const scene = { ...engine.system!, time: t0 + steps(i / 192 * job.dayS) }, solid = systemFrames(scene).solid.find(x => x.frame.id.endsWith('/world'))!, way = unit(convertVector(add(engine.sphere('sun a')!.position, w.position, -1) as V3, scene.frame, solid.ground!) as V3); expect(dot(way, job.ways[0]![i]!)).toBeGreaterThan(.99995); }
    const found = answer(job); expect(found.length).toBeGreaterThan(0); expect(found[0]!.sunUp).toBeGreaterThan(1); expect(found[0]!.sunOff).toBeLessThan(140);
    const before = session.clock.now; engine.see(found[0]!, true); run(20); expect(session.clock.now).toBeGreaterThanOrEqual(before + steps(found[0]!.wait)); expect(engine.over(engine.sphere('world')!).height).toBeCloseTo(found[0]!.high, 0);
    const f = engine.system!, solid = systemFrames(f).solid.find(x => x.frame.id.endsWith('/world'))!, up = engine.up(), sun = unit(add(engine.sphere('sun a')!.position, w.position, -1)); expect(solid).toBeTruthy(); expect(Math.abs(Math.asin(dot(up, sun as V3)) * DEG - found[0]!.sunUp)).toBeLessThan(1);
  }, 60000);
  it('comes down near where one aimed, at a place and to a side that the chooser likes, at the hour the clock says; whoever moves on meanwhile is left alone', async () => {
    const { engine, session, run } = rig(); engine.loadScene('two-suns'); run(20);
    for (const [lat, lon] of [[30, -10], [-12, 60]] as const) {
      engine.land(lat, lon, 2e4); run(30); await engine.landWell(lat, lon); const trip = engine.trip!; expect(trip).toBeTruthy(); run(30);
      const w = engine.sphere('world')!, at = engine.over(w), off = Math.hypot(at.lat - lat, (at.lon - lon) * Math.cos(lat / DEG)) / DEG * w.radiusM; expect(off).toBeLessThan(1100); expect(at.height).toBeCloseTo(1.7, 0); expect(engine.walking).toBe(true);
    }
    engine.land(30, -10, 2e4); run(30); const t0 = session.clock.now, job = engine.standJob(false, 1, { way: [1, 0, 0], reachM: 1000 })!; expect(job.now).toBe(true); const found = answer(job); for (const v of found) expect(v.wait).toBe(0); expect(session.clock.now).toBe(t0);
    const asked = engine.landWell(30, -10); engine.look(40, 0); await asked; expect(engine.trip).toBeNull();
  }, 120000);
});
