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
    const asked = engine.landWell(30, -10); engine.halt(); await asked; expect(engine.trip).toBeNull();
  }, 120000);
  it('starts down at once and is steered to the place when the chooser names it late, without a jump and without sliding along the ground', async () => {
    const { engine, run } = rig(), E = engine as unknown as { searched(j: unknown): Promise<unknown[]>; here(): { offset: ArrayLike<number> } }, own = E.searched.bind(engine);
    const far = (a: V3, b: V3) => Math.hypot(...add(a, b, -1)), world = () => engine.sphere('world')!, eye = () => add([...E.here().offset as V3] as V3, world().position, -1), high = () => engine.over(world()).height;
    const way = (lat: number, lon: number) => [Math.cos(lat / DEG) * Math.cos(lon / DEG), Math.cos(lat / DEG) * Math.sin(lon / DEG), Math.sin(lat / DEG)] as V3;
    // By day, where the chooser knows a place.
    engine.loadScene('two-suns'); run(20); const aim = [-150, -110, -70, -30, 10, 50, 90, 130, 170].flatMap(lon => [[30, lon], [-12, lon]] as const).find(([lat, lon]) => answer(engine.standJob(false, 1, { way: way(lat, lon), reachM: 1000 })!).length)!; expect(aim).toBeTruthy();
    // s until the answer, and whether there is one.
    for (const [late, any] of [[2.5, true], [6, true], [60, true], [2.5, false]] as const) {
      engine.loadScene('two-suns'); run(20); let say = () => {}, named: { place: V3 } | undefined;
      E.searched = async j => { const f = await own(j); named = f[0] as typeof named; await new Promise<void>(r => { say = r; }); return any ? f : []; };
      const down = engine.landWell(...aim); expect(engine.trip).toBeTruthy(); const h0 = high(); let t = 0, was = eye(), said = false;
      for (let k = 0; k < 3; k++) await new Promise(r => { setImmediate(r); });
      while (engine.trip && t < 40) {
        const h = high(); run(1 / 30 - 1e-9); t += 1 / 30; const now = eye(), up = unit(was), step = add(now, was, -1), along = Math.sqrt(Math.max(0, dot(step, step) - dot(step, up) ** 2)); was = now;
        // Under way before there is an answer, waiting up high, and once it is there never fast for its height.
        if (t > .5 && t < 2.5) expect(h).toBeLessThan(h0);
        if (!said && t < Math.min(late, 7.9)) expect(h, `${t} s`).toBeGreaterThan(400);
        if (said && h < 5e4) expect(along, `${late}: ${t} s, ${h} m`).toBeLessThan(Math.max(20, h) * .25);
        if (!said && t >= late) { said = true; say(); await down; }
      }
      say(); expect(engine.trip).toBeNull(); expect(engine.walking).toBe(true); expect(high()).toBeCloseTo(1.7, 0); expect(t).toBeLessThan(20);
      const a = engine.over(world());
      // The one that never came in time leaves the way straight down.
      expect(named).toBeTruthy(); expect(far(way(a.lat, a.lon), late < 60 && any ? named!.place : way(aim[0], aim[1])) * world().radiusM, `${late} s`).toBeLessThan(2);
    }
  }, 240000);
});
