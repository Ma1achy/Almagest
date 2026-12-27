import { steps } from '../../src/universe/clock';
import { describe, expect, it } from 'vitest';
import { cameraPlace, cameraRotationMatrix, defaultCamera, flyBy, jumped, ride, stepFlyCamera, type CameraState } from '../../src/core/camera';
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../src/makers/galaxy/milky-way';
import { bodyFrame } from '../../src/engine/body/frame';
import { starsFrom } from '../../src/engine/body/apparent';
import { BALL_FLOATS } from '../../src/engine/body/ball-rows';
import { lightAtPoint } from '../../src/engine/body/light-at-point';
import type { Bands } from '../../src/core/bands';
import type { BodyFrame } from '../../src/engine/body/body-frame';
import { radiance } from '../../src/core/planck';
import { AU_M, limbDarkening, systemFrames, twoSuns, type BodyScene } from '../../src/engine/body/scene';
import type { V3 } from '../../src/core/sunlight';
import { flightFrames } from '../../src/universe/scene-frames';
import { convert, convertVector } from '../../src/core/frames';
import { distant, place, poses, sphere, unit } from '../body/poses';

const of = (...um: number[]): Bands => ({ channels: um.map(x => [[x, 1]]), z: 0 });
const bands = of(0.63, 0.53, 0.45);
const camera = (patch: Partial<CameraState>) => Object.assign(defaultCamera(3024, 1890), patch) as CameraState;
const F = (s: BodyScene) => flightFrames(K, systemFrames(s));
const view = (s: BodyScene, name = 'near') => bodyFrame(s, camera(poses(twoSuns(), K)[name]!), F(s), bands);
const only = (s: BodyScene, ...gone: string[]): BodyScene => ({ ...s, spheres: s.spheres.filter(x => !gone.includes(x.id)) });
const row = (f: BodyFrame, id: string) => f.order.findIndex(s => s.id === id);
const total = (f: BodyFrame, id: string, n: V3): V3 => {
  const sum: V3 = [0, 0, 0];
  f.sourceRow.forEach((_, k) => {
    const l = lightAtPoint(f, row(f, id), n, k), c = Math.max(0, l.dir[0] * n[0] + l.dir[1] * n[1] + l.dir[2] * n[2]);
    for (let i = 0; i < 3; i++) sum[i]! += l.light[i]! * c;
  });
  return sum;
};
const points = Array.from({ length: 300 }, (_, i): V3 => {
  const z = 1 - (2 * i + 1) / 300, a = 2.399963 * i, q = Math.sqrt(1 - z * z);
  return [q * Math.cos(a), q * Math.sin(a), z];
});

describe('a star system in a frame', () => {
  const s = twoSuns(), f = view(s);
  it('adds its suns', () => {
    const a = view(only(s, 'sun b')), b = view(only(s, 'sun a'));
    for (const n of points) {
      const both = total(f, 'world', n), one = total(a, 'world', n), other = total(b, 'world', n);
      for (let c = 0; c < 3; c++) expect(both[c]).toBeCloseTo(one[c]! + other[c]!, 6 - Math.ceil(Math.log10(both[c]! + 1)));
    }
  });
  it('does not care in which order they are listed', () => {
    const turned = view({ ...s, spheres: [...s.spheres].reverse() });
    expect([...turned.balls]).toEqual([...f.balls]);
    expect([...turned.sources]).toEqual([...f.sources]);
    expect([...turned.cover]).toEqual([...f.cover]);
  });
  it('makes one sun of two halves of it', () => {
    // Twins in one place would hide each other, so half the area each and no cover: compare the flux.
    const twin = (id: string) => ({ ...sphere(s, 'sun a'), id, radiusM: sphere(s, 'sun a').radiusM * Math.SQRT1_2 });
    const two = view({ ...s, spheres: [twin('p'), twin('q'), sphere(s, 'world')] }), one = view(only(s, 'sun b', 'moon'));
    for (let i = 0; i < 3; i++) expect((two.sources[i]! + two.sources[8 + i]!) / one.sources[i]!).toBeCloseTo(1, 6);
  });
  it('adds the bands a channel mixes', () => {
    const c = camera(poses(s, K).near!), one = bodyFrame(s, c, F(s), of(10, 5, 2)), other = bodyFrame(s, c, F(s), of(20, 8, 3));
    const mix = bodyFrame(s, c, F(s), { channels: [[[10, 0.5], [20, 0.25]], [[5, 1]], [[2, 1]]], z: 0 }), o = row(mix, 'sun a') * BALL_FLOATS + 12;
    // Of its whole face: the darker edge is another in each band.
    const all = (g: BodyFrame) => g.balls[o]! * (1 - g.balls[o + 4]! / 3);
    expect(all(mix) / (0.5 * all(one) + 0.25 * all(other))).toBeCloseTo(1, 5);
  });
  it('ranks its suns in the bands in use', () => {
    const lead = (um: number[], small: number) => {
      const t = twoSuns();
      sphere(t, 'sun a').radiusM *= small;
      const g = bodyFrame(t, camera(poses(t, K).near!), F(t), of(...um));
      return g.order[g.sourceRow[0]!]!.id;
    };
    expect(lead([0.63, 0.53, 0.45], 0.7)).toBe('sun a');
    expect(lead([12, 11, 10], 0.7)).toBe('sun b');
  });
  it('lights nothing where every sun has set', () => {
    const suns = f.sourceRow.map(r => (['x', 'y', 'z'] as const).map((_, i) => f.pairs[(row(f, 'world') * 4 + r) * 4 + i]!));
    let dark = 0;
    for (const n of points) {
      if (suns.some(d => (d[0]! * n[0] + d[1]! * n[1] + d[2]! * n[2]) / Math.hypot(...d) > -0.01)) continue;
      dark++;
      expect(total(f, 'world', n)).toEqual([0, 0, 0]);
    }
    expect(dark).toBeGreaterThan(80);
  });
  it('lists the moon before the world and no world before the moon', () => {
    const k = f.sourceRow.findIndex(r => f.order[r]!.id === 'sun a'), n = f.sourceRow.length;
    expect(f.cover[row(f, 'world') * n + k]! >>> row(f, 'moon') & 1).toBe(1);
    expect(f.cover[row(f, 'moon') * n + k]! >>> row(f, 'world') & 1).toBe(0);
  });
  it('draws spheres from the nearest and says where they are to a centimetre at 10 m', () => {
    const ground = poses(s, K).ground!, a = bodyFrame(s, camera(ground), F(s), bands);
    const lift = structuredClone(ground);
    lift.place!.at.offset[2] += 0.01;
    const b = bodyFrame(s, camera(lift), F(s), bands), power = 7;
    expect(a.order[0]!.id).toBe('world');
    // Over the ground, whose own height the frame does not know.
    const stands = F(s).solid!.find(x => x.height)!, eye = cameraPlace(camera(ground), F(s)), land = stands.height!(unit([...convert(eye, stands.ground).offset] as V3));
    const height = (g: BodyFrame) => { const k = g.balls[power]!; return k / (3389.5 + Math.sqrt(3389.5 ** 2 + k)) * 1e3 - land; };
    expect(height(a)).toBeCloseTo(10, 2);
    expect(height(b)).not.toBe(height(a));
    expect(Math.abs(height(b) - height(a))).toBeLessThan(0.0101);
  });
  it('holds the world still in the narrowest field from 100 pc', () => {
    const c = camera({});
    distant(c, s, K, [0.3, -0.9, 0.1], 100, 1.6);
    const g = bodyFrame(s, c, F(s), bands), o = row(g, 'world') * BALL_FLOATS, focal = c.height / 2 / Math.tan(c.fovYDeg! * Math.PI / 360);
    expect(g.balls[o + 10]).toBe(1);
    expect(Math.hypot(g.balls[o + 8]!, g.balls[o + 9]!) * focal).toBeLessThan(20);
    expect(g.balls[o + 4]! * focal).toBeCloseTo(c.height / 2 / 1.6, 0);
  });
  it('flies in steps of a centimetre at 10 m', () => {
    const c = camera(poses(s, K).ground!), frames = F(s), w = sphere(s, 'world');
    const from = [...cameraPlace(c, frames).offset] as V3, up = from.map((x, i) => (x - w.position[i]!) / (w.radiusM + 10)) as V3;
    const side = [-up[1], up[0], 0].map(x => x / Math.hypot(up[0], up[1]) * .01) as V3;
    let last = from, worst = 0;
    for (let i = 0; i < 200; i++) {
      flyBy(c, convertVector(side, s.frame, frames.scene) as V3, frames);
      const to = cameraPlace(c, frames).offset as V3;
      worst = Math.max(worst, Math.hypot(...to.map((x, j) => x - last[j]! - side[j]!)));
      last = [...to];
    }
    expect(worst).toBeLessThan(1e-4);
    expect(Math.hypot(...last.map((x, j) => x - from[j]!))).toBeCloseTo(2, 3);
  });
  it('carries a camera on the ground of a turning planet', () => {
    const t = twoSuns(), c = camera(poses(t, K).ground!), was = bodyFrame(t, c, F(t), bands), W = sphere(t, 'world');
    expect(cameraPlace(c, F(t)).frame.id).toBe('two-suns/world/ground');
    t.time = steps(W.spin!.periodS / 4);
    ride(c, F(t));
    const now = bodyFrame(t, c, F(t), bands), a = was.eyeKm[row(was, 'world')]!, b = now.eyeKm[row(now, 'world')]!;
    // The ground keeps its place in the picture to a micrometre; the suns have moved.
    expect(Math.hypot(...a.map((x, i) => x - b[i]!))).toBeLessThan(1e-9);
    expect(Math.hypot(...was.eyeKm[row(was, 'sun a')]!.map((x, i) => x - now.eyeKm[row(now, 'sun a')]![i]!))).toBeGreaterThan(1e8);
    t.time = steps(W.spin!.periodS);
    ride(c, F(t));
    expect(Math.max(...cameraRotationMatrix(c).map((x, i) => Math.abs(x - cameraRotationMatrix(camera(poses(twoSuns(), K).ground!))[i]!)))).toBeLessThan(1e-9);
  });
  it('flies from the ground into space on one key, and stops short of the ground', () => {
    const t = twoSuns(), frames = F(t), c = camera(poses(t, K).ground!), W = sphere(t, 'world');
    const h = () => { const p = bodyFrame(t, c, frames, bands); return Math.hypot(...p.eyeKm[row(p, 'world')]!) * 1e3 - W.radiusM; };
    const fly = (up: number, s: number) => { for (let i = 0; i < 60 * s; i++) stepFlyCamera(c, { forward: 0, right: 0, up, roll: 0, yawDeltaRad: 0, pitchDeltaRad: 0 }, 1 / 60, [], frames); };
    fly(1, 13);
    expect(h()).toBeGreaterThan(1e8);
    c.flyVel = [0, 0, 0];
    fly(-1, 30);
    expect(h()).toBeGreaterThan(0);
  });
  it('starts the stars beyond the system only inside it', () => {
    const usual = 2e16;
    expect(starsFrom(f, usual)).toBeLessThan(20 * AU_M);
    const c = camera(place(s, K, [0, 0, 1e18], [0, 0, -1], [0, 1, 0], 30));
    expect(starsFrom(bodyFrame(s, c, F(s), bands), usual)).toBe(usual);
  });
});

describe('light from a temperature', () => {
  it('meets the Sun and a room', () => {
    // 1.8e-12 W m-2 Hz-1 at 1 AU and 0.55 um; 9.4 W m-2 um-1 sr-1 at 10 um and 290 K.
    expect(Math.PI * radiance(5772, 0.55) * (6.957e8 / AU_M) ** 2 * 3.631e-32 / 1.8e-12).toBeCloseTo(1, 0);
    expect(radiance(290, 10) * 3.631e-32 * 299792458 / 1e-10 * 1e-6 / 9.4).toBeGreaterThan(0.85);
    expect(limbDarkening(5772, 0.55)).toBeCloseTo(0.67, 2);
    expect(limbDarkening(5772, 10)).toBeCloseTo(0.23, 1);
  });
});

it('does not fly into a hill, and slows down before the ground and not before the sphere', () => {
  const s = twoSuns(), c = camera(poses(s, K).ground!), frames = F(s), solid = frames.solid!.find(x => x.height)!;
  const over = () => { const o = convert(cameraPlace(c, frames), solid.ground).offset, d = Math.hypot(...o); return d - solid.radius - solid.height!(o.map(x => x / d) as V3); };
  expect(over()).toBeCloseTo(10, 3);
  const down = unit([...convert(cameraPlace(c, frames), solid.ground).offset] as V3).map(x => -x) as V3, step = (m: number) => flyBy(c, convertVector(down.map(x => x * m) as V3, solid.ground, frames.scene), frames);
  step(4); expect(over()).toBeCloseTo(6, 3);
  step(50); expect(over()).toBeCloseTo(0.005, 4);
  // Sideways, over land that rises and falls by hundreds of metres.
  const side = unit([-down[1], down[0], 0]);
  let least = Infinity;
  for (let i = 0; i < 100; i++) { flyBy(c, convertVector(side.map(x => x * 100) as V3, solid.ground, frames.scene), frames); least = Math.min(least, over()); }
  expect(least).toBeGreaterThan(0.0049);
});
it('tells a flight from a jump, on the ground and far out', () => {
  const s = twoSuns(), frames = F(s), w = sphere(s, 'world'), up = unit([0.4, 0.8, 0.1]);
  // Metres over the world, looking across it.
  const land = frames.solid!.find(x => x.height)!.height!;
  const over = (h: number, dir: V3 = up, fov = 40) => camera(place(s, K, w.position.map((x, k) => x + dir[k]! * (w.radiusM + land(dir) + h)) as V3, unit([-0.8, 0.4, 0]), up, fov));
  for (const h of [10, 1e3, 1e6, 1e8]) {
    expect(jumped(over(h), over(h), frames)).toBe(false);
    expect(jumped(over(h), over(1.15 * h), frames)).toBe(false);
    expect(jumped(over(h), over(3 * h), frames)).toBe(true);
    expect(jumped(over(h), over(h, up, 100), frames)).toBe(true);
    expect(jumped(over(h), over(h, unit([-0.4, 0.8, 0.1])), frames)).toBe(true);
  }
});
