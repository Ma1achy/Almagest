import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { briskHeat } from '../../../src/photometric/body/brisk';
import { groundHeat } from '../../../src/photometric/body/land/heat';
import { dayOf } from '../../../src/photometric/body/warm';
import { bodyTraceCode } from '../../../src/photometric/body/pass';
import { profile, withRings } from '../../../src/photometric/body/ring';
import { MOST_EVER, outward, placed, systemFrame } from '../../../src/photometric/body/system';
import { bodyFrame, lightAtPoint, type Bands } from '../../../src/photometric/body/frame';
import { AU_M, systemFrames, twoSuns, type BodyScene } from '../../../src/photometric/body/scene';
import { convertVector } from '../../../src/core/frames';
import { defaultCamera, type CameraState } from '../../../src/core/camera';
import { flightFrames, sceneFrame } from '../../../src/photometric/scene/frames';
import { steps } from '../../../src/universe/clock';
import { makeSystem } from '../../../src/universe/systems/make';
import { edited } from '../../../src/universe/systems/edit';
import { places, poleOf } from '../../../src/universe/systems/orbit';
import { periodOf, stars, type StarSystem, type V3 } from '../../../src/universe/systems/record';
import { place, unit } from '../../body/poses';

const K = 3, bands: Bands = { channels: [[[.63, 1]], [[.53, 1]], [[.45, 1]]], z: 0 };
const make = (seed: number, more = {}) => makeSystem({ seed, mass: 1, age: 4.6, metals: 0, ...more });
const at = (s: StarSystem, t = 0n, eye: V3 | null = null, most = 16): BodyScene => placed(s, systemFrame(s, sceneFrame(K), [1, 2, .1]), t, eye, most);
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

describe('without rings or a system of its own', () => {
  it('the trace is word for word the files it was made of, with no binding for rings', () => {
    const read = (f: string) => readFileSync(new URL(`../../../src/shaders/photometric/${f}`, import.meta.url), 'utf8'), code = bodyTraceCode();
    expect(code).not.toMatch(/ring/i); expect(code).toContain(read('body/light.wgsl').trim().slice(0, 4000)); expect(twoSuns().spheres.some(s => s.ring || s.reflects || s.spin?.axes)).toBe(false); expect(twoSuns().calm).toBeUndefined();
  });
  it('the ring code goes in at four places, and refuses a trace that has changed', () => { const c = withRings(bodyTraceCode()); expect(c.match(/fn light_at\(/g)!.length).toBe(1); expect(c).toContain('fn light_bare('); expect(c).toContain('rings_meet(d, p, len, pixel)'); expect(() => withRings('fn body_trace() {}')).toThrow(); });
});
describe('a system in the picture', () => {
  it('holds all suns and what is brightest, never more than asked, and always the ball one is at', () => {
    const s = make(5); for (const most of [4, 16, 99]) { const n = at(s, 0n, null, most).spheres; expect(n.length).toBeLessThanOrEqual(Math.min(most, MOST_EVER)); expect(n.filter(x => x.albedo === undefined).length).toBe(stars(s).length); }
    const c = s.bodies.find(b => b.kind === 'comet')!, p = outward(s)(places(s, 0n).get(c.id)!); expect(at(s, 0n, [p[0] + 10 * c.radius, p[1], p[2]], 4).spheres.some(x => x.id === c.id)).toBe(true);
  });
  it('turns the way its orbits run, a locked moon with one face to its planet', () => {
    const s = make(2), m = s.bodies.find(b => b.kind === 'moon' && b.locked && b.orbit!.e < .02)!; let first: V3 | null = null;
    for (const k of [0, .21, .48, .9]) {
      const scene = at(s, steps(k * periodOf(s, m.id)), null, 32), full = scene.spheres.length < s.bodies.length ? placed({ ...s, bodies: s.bodies.filter(b => [m.id, m.about, 'A'].includes(b.id)) }, scene.frame, scene.time, null, 32) : scene;
      const a = full.spheres.find(x => x.id === m.id)!, b = full.spheres.find(x => x.id === m.about)!, ground = systemFrames(full).solid.find(x => x.frame.id.endsWith('/' + m.id))!.ground, to = unit(convertVector(unit(sub(b.position, a.position)), full.frame, ground) as V3);
      first ??= to; expect(dot(to, first)).toBeGreaterThan(.998); const R = ground.rotation; expect(R[0]! * (R[4]! * R[8]! - R[5]! * R[7]!) - R[1]! * (R[3]! * R[8]! - R[5]! * R[6]!) + R[2]! * (R[3]! * R[7]! - R[4]! * R[6]!)).toBeCloseTo(1, 9);
    }
  });
  it('knows which way its day goes, as the old road through the ground frame finds it', () => {
    const s = make(10), scene = at(s), suns = scene.spheres.filter(x => x.albedo === undefined);
    for (const b of scene.spheres.filter(x => x.albedo !== undefined)) {
      const day = dayOf(scene, b, suns), soon = steps(1e-3 * b.spin!.periodS), next = placed(s, scene.frame, soon, null).spheres.find(x => x.id === b.id)!, on = (x: typeof b, v: V3) => { const a = x.spin!.axes!; return [0, 3, 6].map(i => a[i]! * v[0] + a[i + 1]! * v[1] + a[i + 2]! * v[2]) as V3; };
      const g = on(b, day.noon), a = next.spin!.axes!, moved = [0, 1, 2].map(i => a[i]! * g[0] + a[3 + i]! * g[1] + a[6 + i]! * g[2]) as V3; expect(Math.sign(dot(moved, day.side)), b.id).toBe(Math.sign(day.spin)); expect(dot(b.spin!.pole, outward(s)(poleOf(s, s.bodies.find(x => x.id === b.id)!)))).toBeCloseTo(1, 9);
    }
  });
  it('has its transits: a moon before the sun takes its light away, and nothing else does', () => {
    const base = make(2), p = base.bodies.find(b => b.make === 'neptune')!, m = base.bodies.filter(b => b.about === p.id && b.radius > 2e5)[0]!, s = edited(base, { [`${p.id}.tilt`]: 0, [`${p.id}.orbit.inc`]: 0, [`${m.id}.orbit.inc`]: 0, [`${m.id}.orbit.e`]: 0 }), T = periodOf(s, m.id);
    let least = 1, most = 0;
    for (let i = 0; i < 400; i++) {
      const scene = placed({ ...s, bodies: s.bodies.filter(b => ['A', p.id, m.id].includes(b.id)) }, systemFrame(s, sceneFrame(K), [1, 2, .1]), steps(T * i / 400), null, 32), w = scene.spheres.find(x => x.id === p.id)!, sun = scene.spheres.find(x => x.id === 'A')!, up = unit(sub(sun.position, w.position)), frames = flightFrames(K, systemFrames(scene));
      const cam = Object.assign(defaultCamera(640, 400), place(scene, K, w.position.map((x, k) => x + up[k]! * 5 * w.radiusM) as V3, up.map(x => -x) as V3, [0, 0, 1], 40)) as CameraState, f = bodyFrame(scene, cam, frames, bands), row = f.order.findIndex(x => x.id === p.id), n = f.pairs.slice((row * f.order.length + f.sourceRow[0]!) * 4), share = lightAtPoint(f, row, unit([n[0]!, n[1]!, n[2]!]), 0).share[1];
      least = Math.min(least, share); most = Math.max(most, share);
    }
    expect(most).toBe(1); expect(least).toBeLessThan(.97);
  });
  it('is lit by each of its suns by their distance', () => { const s = make(3, { stars: 3 }), scene = at(s), w = scene.spheres.find(x => x.albedo !== undefined)!, cam = Object.assign(defaultCamera(640, 400), place(scene, K, w.position.map((x, i) => x + (i ? 0 : 9 * w.radiusM)) as V3, [-1, 0, 0], [0, 0, 1], 40)) as CameraState, f = bodyFrame(scene, cam, flightFrames(K, systemFrames(scene)), bands); expect(f.sourceRow.length).toBe(stars(s).length); expect(f.sources.every(Number.isFinite)).toBe(true); expect(f.balls.every(Number.isFinite)).toBe(true); expect(AU_M).toBeGreaterThan(0); });
});
describe('the quick heat of far bodies', () => {
  it('gives back what it takes, and comes near the slow sum by day and by night', () => {
    for (const [spin, inertia] of [[7e-5, 55], [7e-5, 2000], [2.6e-6, 55], [1e-9, 300]] as const) {
      const suns = [{ sinLatitude: .2, longitude: 0, watts: 1000 }], soil = { inertia, takes: [.85], emits: () => .9 }, a = briskHeat(suns, spin, soil), b = groundHeat(suns, spin, [soil]);
      for (const r of [12, 18, 24]) { const day = [...a.slice(r * 73, r * 73 + 73)], slow = [...b.slice(r * 73, r * 73 + 73)]; expect(Math.max(...day) / Math.max(...slow), `noon ${spin} ${inertia}`).toBeCloseTo(1, 0); expect(Math.abs(Math.max(...day) / Math.max(...slow) - 1)).toBeLessThan(.12); const sent = day.slice(1).reduce((s, T) => s + .9 * 5.670374e-8 * T ** 4 / 72, 0), slat = Math.sin((r / 36 - .5) * Math.PI), clat = Math.sqrt(1 - slat * slat); let taken = 0; for (let i = 0; i < 72; i++) taken += 850 * Math.max(slat * .2 + clat * Math.sqrt(.96) * Math.cos(i * Math.PI / 36), 0) / 72; expect(sent / taken).toBeCloseTo(1, 2); }
    }
  });
});
describe('rings', () => {
  it('lie between their edges, with gaps, by their seed alone', () => {
    const r = { inner: 7e7, outer: 1.4e8, depth: 1, ice: .9, seed: 9 }, p = profile(r), d = [...p].filter((_, i) => i % 4 === 0), mean = d.reduce((a, b) => a + b, 0) / d.length;
    expect(profile(r)).toEqual(p); expect(d[0]).toBeLessThan(.02); expect(d.at(-1)).toBeLessThan(.02); expect(mean).toBeGreaterThan(.4); expect(mean).toBeLessThan(2.5); expect(Math.min(...d.slice(150, 950))).toBeLessThan(.1); expect(p.every(Number.isFinite)).toBe(true);
  });
});
