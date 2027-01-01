import { describe, expect, it } from 'vitest';
import { briskHeat, groundHeat } from '../../../../../../src/engine/simulate/worlds/light/heat';
import { dayOf } from '../../../../../../src/engine/simulate/worlds/light/day';
import { ringsOf } from '../../../../../../src/kinds/cosmos/ring/record';
import { MOST_EVER, placed, systemFrame } from '../../../../../../src/session/star-systems/scene';
import { outward } from '../../../../../../src/universe/systems/orbits/outward';
import { systemFrames, type BodyScene } from '../../../../../../src/engine/simulate/worlds/scene';
import { convertVector } from '../../../../../../src/core/physics/frames/coordinates';
import { sceneFrame } from '../../../../../../src/universe/time/scene-frames';
import { steps } from '../../../../../../src/universe/time/clock';
import { makeSystem } from '../../../../../../src/universe/systems/make';
import { places, poleOf } from '../../../../../../src/universe/systems/orbits/orbit';
import { periodOf, stars, type StarSystem, type Vector3 } from '../../../../../../src/universe/systems/record';
import { unit } from '../../../../../body/poses';

const K = 3;
const make = (seed: number, more = {}) => makeSystem({ seed, mass: 1, age: 4.6, metals: 0, ...more });
const at = (s: StarSystem, t = 0n, eye: Vector3 | null = null, most = 16): BodyScene => placed(s, systemFrame(s, sceneFrame(K), [1, 2, .1]), t, eye, most);
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, sub = (a: Vector3, b: Vector3): Vector3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

describe('a system in the picture', () => {
  it('holds all suns and what is brightest, never more than asked, and always the ball one is at', () => {
    const s = make(5); for (const most of [4, 16, 99]) { const n = at(s, 0n, null, most).spheres; expect(n.length).toBeLessThanOrEqual(Math.min(most, MOST_EVER)); expect(n.filter(x => x.albedo === undefined).length).toBe(stars(s).length); }
    const c = s.bodies.find(b => b.kind === 'comet')!, p = outward(s)(places(s, 0n).get(c.id)!); expect(at(s, 0n, [p[0] + 10 * c.radius, p[1], p[2]], 4).spheres.some(x => x.id === c.id)).toBe(true);
  });
  it('turns the way its orbits run, a locked moon with one face to its planet', () => {
    const s = make(2), m = s.bodies.find(b => b.kind === 'moon' && b.locked && b.orbit!.e < .02)!; let first: Vector3 | null = null;
    for (const k of [0, .21, .48, .9]) {
      const scene = at(s, steps(k * periodOf(s, m.id)), null, 32), full = scene.spheres.length < s.bodies.length ? placed({ ...s, bodies: s.bodies.filter(b => [m.id, m.about, 'A'].includes(b.id)) }, scene.frame, scene.time, null, 32) : scene;
      const a = full.spheres.find(x => x.id === m.id)!, b = full.spheres.find(x => x.id === m.about)!, ground = systemFrames(full).solid.find(x => x.frame.id.endsWith('/' + m.id))!.ground, to = unit(convertVector(unit(sub(b.position, a.position)), full.frame, ground) as Vector3);
      first ??= to; expect(dot(to, first)).toBeGreaterThan(.998); const R = ground.rotation; expect(R[0]! * (R[4]! * R[8]! - R[5]! * R[7]!) - R[1]! * (R[3]! * R[8]! - R[5]! * R[6]!) + R[2]! * (R[3]! * R[7]! - R[4]! * R[6]!)).toBeCloseTo(1, 9);
    }
  });
  it('knows which way its day goes, as the old road through the ground frame finds it', () => {
    const s = make(10), scene = at(s), suns = scene.spheres.filter(x => x.albedo === undefined);
    for (const b of scene.spheres.filter(x => x.albedo !== undefined)) {
      const day = dayOf(scene, b, suns), soon = steps(1e-3 * b.spin!.periodS), next = placed(s, scene.frame, soon, null).spheres.find(x => x.id === b.id)!, on = (x: typeof b, v: Vector3) => { const a = x.spin!.axes!; return [0, 3, 6].map(i => a[i]! * v[0] + a[i + 1]! * v[1] + a[i + 2]! * v[2]) as Vector3; };
      const g = on(b, day.noon), a = next.spin!.axes!, moved = [0, 1, 2].map(i => a[i]! * g[0] + a[3 + i]! * g[1] + a[6 + i]! * g[2]) as Vector3; expect(Math.sign(dot(moved, day.side)), b.id).toBe(Math.sign(day.spin)); expect(dot(b.spin!.pole, outward(s)(poleOf(s, s.bodies.find(x => x.id === b.id)!)))).toBeCloseTo(1, 9);
    }
  });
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
  it('lie between their edges, thinner in places, by their record alone', () => {
    const r = { inner: 7e7, outer: 1.4e8, depth: 1, ice: .9, seed: 9 }, p = ringsOf(r, 6e7).sheets[0]!, d = [...p.tau], mean = d.reduce((a, b) => a + b, 0) / d.length;
    expect(ringsOf(r, 6e7).sheets[0]).toEqual(p); expect(d[0]).toBeLessThan(.02); expect(d.at(-1)).toBeLessThan(.02); expect(mean).toBeGreaterThan(.4); expect(mean).toBeLessThan(2.5); expect(Math.min(...d.slice(1200, 7600))).toBeLessThan(.6 * mean); expect([...d, ...p.w].every(Number.isFinite)).toBe(true);
  });
});
