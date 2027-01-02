import { each } from '../../../../../src/core/math/geometry/components';
import { describe, expect, it } from 'vitest';
import { onLand, orbitWay, placeAt } from '../../../../../src/makers/built/ways/way';
import type { LandWay } from '../../../../../src/makers/shared/records/things';
import { FramesNow } from '../../../../../src/engine/render/camera/flight/frames-now';
import { seen } from '../../../../../src/engine/run/things/items';
import { template, greyBall } from '../../../../../src/kinds/shared/template/index';
import { Things } from '../../../../../src/engine/run/things';
import { placed } from '../../../../../src/session/star-systems/scene';
import { outward } from '../../../../../src/universe/systems/orbits/outward';
import { SECOND, steps } from '../../../../../src/universe/time/clock';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { periodOf } from '../../../../../src/universe/systems/record';
import { places } from '../../../../../src/universe/systems/orbits/orbit';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { childFrame } from '../../../../../src/core/physics/frames/coordinates';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { systemFrames, twoSuns } from '../../../../../src/engine/simulate/worlds/scene';
import { standing } from '../../../../../src/core/physics/frames/stand';
import type { Cell } from '../../../../../src/engine/run/things/kind';
import { place as cameraAt } from '../../../../body/poses';
type V3 = readonly [number, number, number];
const away = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const det = ([a, b, c]: [V3, V3, V3]) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
const FLAT = [0, 0, 0, 1] as const;

describe('on an ellipse', () => {
  const [s, moon] = (() => {
    for (let seed = 11; seed < 200; seed++) {
      const s = makeSystem({ seed, mass: 1, age: 4.5, metals: 0 }), moon = s.bodies.find(b => b.kind === 'moon' && b.orbit!.e > 0);
      if (moon
        && placed(
          s,
          childFrame(sceneFrame(10), { id: 'sys', kind: 'system', unitPc: 3.2407792894443648e-17, offset: [0, 0, 0], radius: 1e14 }),
          0n,
          null,
          99
        ).spheres.some(b => b.id === moon.id)) return [s, moon] as const;
    }
    throw new Error('No such moon');
  })(),
    flip = outward(s);
  it('goes the way a moon with the same elements goes, at any time', () => {
    const w = { ...orbitWay(s, moon.about!, moon.orbit!, flip), periodS: periodOf(s, moon.id) };
    for (const t of [0, 1e5, 3.3e7, -8e9, 1e17]) {
      const all = places(s, steps(t)),
        a = all.get(moon.id)!,
        b = all.get(moon.about!)!,
        want = flip(a.map((x, i) => x - b[i]!)),
        got = placeAt({ frame: 'x', offset: [0, 0, 0], turn: FLAT, way: w }, steps(t), 1).offset;
      expect(away(got, want) / moon.orbit!.a).toBeLessThan(1e-7);
    }
  });
  it('keeps its stance: one side to the world, or along its way, never mirrored', () => {
    const o = { a: 7e6, e: .3, inc: .9, node: 2, peri: 1, phase: .2 };
    for (const keeps of ['world', 'push', 'stars'] as const) {
      const place = { frame: 'x', offset: [0, 0, 0] as [number, number, number], turn: FLAT, way: orbitWay(s, moon.about!, o, flip, keeps) }, first = placeAt(place, 0n, 1);
      for (let i = 0; i < 40; i++) {
        const t = steps(i * 211.7),
          now = placeAt(place, t, 1),
          next = placeAt(place, t + SECOND, 1),
          r = Math.hypot(...now.offset),
          up = each(i => now.offset[i]! / r),
          step = away(now.offset, next.offset),
          go = each(k => (next.offset[k]! - now.offset[k]!) / step);
        expect(det(now.own)).toBeCloseTo(1, 9);
        if (keeps === 'world') { expect(dot(now.own[2], up)).toBeCloseTo(1, 9);
        expect(dot(now.own[0], go)).toBeGreaterThan(.9);
        expect(Math.abs(dot(now.own[1], go))).toBeLessThan(1e-3); }
        if (keeps === 'push') { expect(dot(now.own[2], go)).toBeCloseTo(1, 5); expect(dot(now.own[0], up)).toBeGreaterThan(.9); }
        if (keeps === 'stars') expect(now.own).toEqual(first.own);
      }
    }
  });
  it('goes the same way round as the worlds do in the scene', () => {
    const frame = childFrame(sceneFrame(10), { id: 'sys', kind: 'system', unitPc: 3.2407792894443648e-17, offset: [0, 0, 0], radius: 1e14 }),
      at = (t: bigint) => {
        const b = placed(s, frame, t, null, 99).spheres, where = places(s, t), p = (id: string) => b.some(x => x.id === id) ? flip(where.get(id)!) : undefined;
        return [p(moon.id), p(moon.about!)] as const;
      };
    const [m, p] = at(0n); if (!m || !p) throw new Error('The moon is not among the few that are drawn: take another seed');
    const w = orbitWay(s, moon.about!, moon.orbit!, flip), got = placeAt({ frame: 'x', offset: p, turn: FLAT, way: w }, 0n, 1).offset;
    expect(away(got, m) / moon.orbit!.a).toBeLessThan(1e-6);
  });
});

describe('a round over land', () => {
  const w: LandWay = { way: 'land', periodS: 100, phase: 0, knots: [[0, 0, 0], [10, 0, .5], [20, 5, 1], [20, 5, 1], [5, 20, 0]], at: [0, .15, .3, .6, .8] },
    turnOf = (a: number, b: number) => Math.abs(a - b - 2 * Math.PI * Math.round((a - b) / (2 * Math.PI)));
  it('passes each knot at its time, is where it was a round later, and stands where it is told to', () => {
    w.knots.forEach((k, i) => expect(away(onLand(w, steps(w.at[i]! * 100) + 1n).at, k)).toBeLessThan(1e-6));
    expect(onLand(w, steps(37))).toEqual(onLand(w, steps(37 + 100 * 1024)));
    for (const t of [31, 45, 59]) expect(onLand(w, steps(t))).toMatchObject({ at: [20, 5, 1], speed: 0 });
  });
  it('never jumps, nor does the way it is headed; it goes where it is headed, at the speed it says', () => {
    let last = onLand(w, 0n); for (let t = .02; t <= 100.02; t += .02) {
      const now = onLand(w, steps(t)), gone = away(now.at, last.at); expect(gone).toBeLessThan(.05); expect(turnOf(now.heading, last.heading)).toBeLessThan(.05);
      expect(Math.abs(gone / .02 - (now.speed + last.speed) / 2)).toBeLessThan(.02);
      if (gone > .002) expect(turnOf(Math.atan2(now.at[1] - last.at[1], now.at[0] - last.at[0]), now.heading)).toBeLessThan(.05); last = now;
    }
  });
  it(
    'refuses what is no round',
    () => {
      for (const bad of [
        { knots: [[0, 0, 0]], at: [0] },
        { at: [0, .3, .2, .6, .8] },
        { at: [.1, .15, .3, .6, .8] },
        { knots: Array(5).fill([1, 1, 1]) }
      ]) expect(() => onLand({ ...w, ...bad } as LandWay, 0n)).toThrow(RangeError);
    }
  );
});

describe('in the picture', () => {
  it('stands where its way is at the scene\'s moment, and things that do not move stay to the last bit', () => {
    const scene = twoSuns(), frames = flightFrames(10, systemFrames(scene)), world = scene.spheres[2]!, ground = frames.solid![0]!.ground, high = world.radiusM + 100;
    const eye = world.position.map((v, i) => v + (i === 2 ? 0 : 20)) as [number, number, number], camera = { ...defaultCamera(640, 400), ...cameraAt(scene, 10, eye, [0, 1, 0], [0, 0, 1], 40) };
    const cell: Cell = { frame: ground.id, level: 0, at: [0, 0, 0] },
      ball = (n: number) => ({ n, data: greyBall(1), place: { frame: ground.id, offset: [.6 * high, 0, .8 * high] as [number, number, number], turn: standing([.6, 0, .8], .4) } });
    const x = new Things(),
      still = ball(0),
      goes = { ...ball(1), place: { ...ball(1).place, way: { way: 'land', periodS: 10, phase: 0, knots: [[0, 0, 0], [4, 0, 0]], at: [0, .5] } as LandWay } };
    x.index.put(cell, template, [still, goes]);
    const at = (t: bigint) => [...x.index.all()].map(e => seen(e, new FramesNow(camera, frames, t))!), [a0, b0] = at(0n), [a5, b5] = at(steps(5));
    expect(a5!.at).toEqual(a0!.at); expect(b0!.at).toEqual(a0!.at); expect(away(b5!.at, a0!.at)).toBeCloseTo(4, 4); expect(b5!.offset).not.toEqual(still.place.offset);
  });
});
