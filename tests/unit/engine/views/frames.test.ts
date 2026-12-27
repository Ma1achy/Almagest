import { describe, expect, test } from 'vitest';
import {
  LEAVE, PC_PER_AU, PC_PER_KM, UNIVERSE_CELL_PC, at, childFrame, commonFrame, convert, convertVector, move, separationPc, settle,
  universeFrame, type Frame, type FramePosition, type Vec3,
} from '../../../../src/core/camera/frames';
import { cameraPlace, defaultCamera, flyBy, stepFlyCamera, type CameraState } from '../../../../src/core/camera/state';
import { flightFrames, sceneFrame } from '../../../../src/universe/time/scene-frames';

/** A proper rotation about a skew axis. */
function rotation(a: number, b: number): number[] {
  const c = Math.cos(a), s = Math.sin(a), d = Math.cos(b), e = Math.sin(b);
  return [c, -s, 0, s * d, c * d, -e, s * e, c * e, d];
}
const universe = universeFrame();
const near = childFrame(universe, { id: 'near', kind: 'galaxy', unitPc: 3600, radius: 40, cell: [0, 0, 0], offset: [1200, -300, 50], rotation: rotation(.4, 1.1) });
const mpc = childFrame(universe, { id: 'mpc', kind: 'galaxy', unitPc: 3600, radius: 40, cell: [1, 0, 0], offset: [2e5, -4e5, 1e5], rotation: rotation(1.3, .2) });
const gpc = childFrame(universe, { id: 'gpc', kind: 'galaxy', unitPc: 2900, radius: 40, cell: [600, -640, 480], offset: [123456.789, -98765.4321, 5], rotation: rotation(-2, .7) });
const systemIn = (g: Frame, id: string) => childFrame(g, { id, kind: 'system', unitPc: PC_PER_AU, radius: 1e5,
  offset: [8000 / g.unitPc * .6, 8000 / g.unitPc * .8, 20 / g.unitPc], rotation: rotation(.9, -.6) });
const bodyIn = (s: Frame, id: string) => childFrame(s, { id, kind: 'body', unitPc: PC_PER_KM, radius: 1e6, offset: [.6, -.8, .01], rotation: rotation(2.2, .3) });
// A star system 8 kpc from the centre of a galaxy that is here, 1 Mpc away and 1 Gpc away.
const hosts: [string, Frame][] = [['8 kpc', near], ['1 Mpc', mpc], ['1 Gpc', gpc]];
const norm = (v: readonly number[]) => Math.hypot(...v);
const gap = (a: FramePosition, b: FramePosition) => norm(separationPc(a, b));

describe('nested frames', () => {
  test('a cell is carried without rounding', () => {
    const p = at(universe, [UNIVERSE_CELL_PC * 3 + .125, -UNIVERSE_CELL_PC * .75, .1]);
    expect(p.cell).toEqual([3, -1, 0]);
    expect(p.offset).toEqual([.125, UNIVERSE_CELL_PC * .25, .1]);
    expect(() => at(near, [0, 0, 0], [1, 0, 0])).toThrow(RangeError);
  });

  test.each(hosts)('tiny moves beside a body are exact at %s', (_name, galaxy) => {
    const system = systemIn(galaxy, 's'), body = bodyIn(system, 'b');
    // One millimetre at a time, 7000 km from the centre: a galaxy-frame double could not hold one step of this (28 km).
    const start = at(body, [7000, -20, 3]);
    let p = start;
    for (let i = 0; i < 1000; i++) p = move(p, [1e-6, 0, -2e-6]);
    const km = separationPc(start, p).map(x => x / PC_PER_KM);
    // separationPc answers on the axes of the common frame, here the body itself.
    expect(Math.abs(km[0]! - 1e-3)).toBeLessThan(1e-9);
    expect(Math.abs(km[2]! + 2e-3)).toBeLessThan(1e-9);
    // In the galaxy frame the same move is below its resolution.
    expect(gap(convert(start, galaxy), convert(p, galaxy))).toBeLessThan(1e-11);
  });

  test.each(hosts)('relative positions inside a galaxy are as good at %s', (_name, galaxy) => {
    const home = at(galaxy, [8000 / galaxy.unitPc, .1, .002]);
    for (const step of [1e-6, 1e-3, 1]) {
      const d = separationPc(home, move(home, [step / galaxy.unitPc, 0, 0]));
      expect(Math.abs(d[0] - step)).toBeLessThan(2e-12);
      expect([d[1], d[2]]).toEqual([0, 0]);
    }
  });

  test('distance between galaxies: cells cancel before anything is rounded', () => {
    const a = at(gpc, [2.2, 0, 0]), b = move(a, [1e-6, 0, 0]);
    const far = at(near, [0, 0, 0]);
    expect(gap(far, a) / 1e9).toBeGreaterThan(.9);
    // A cell's offsets are good to 1.2e-10 pc however many cells away it is.
    expect(Math.abs(gap(convert(a, universe), convert(b, universe)) - 1e-6 * gpc.unitPc)).toBeLessThan(5e-10);
  });

  test.each(hosts)('round trips between frames at %s', (_name, galaxy) => {
    const system = systemIn(galaxy, 's'), body = bodyIn(system, 'b');
    const p = at(body, [6400.123456, -77.7, 1234.5]);
    // Up and back costs the resolution of the frame passed through at that place, no more.
    const limits: [Frame, number][] = [[system, 4e-16 * PC_PER_AU], [galaxy, 4e-12], [universe, 4e-10]];
    for (const [through, pc] of limits) expect(gap(p, convert(convert(p, through), body)), through.id).toBeLessThan(pc);
    // Down and back loses nothing the upper frame can hold.
    const g = at(galaxy, [8000 / galaxy.unitPc * .6 + 1e-7, 8000 / galaxy.unitPc * .8, 20 / galaxy.unitPc]);
    expect(gap(g, convert(convert(g, body), galaxy))).toBeLessThan(4e-12);
  });

  test('vectors turn and scale with the frames, and keep their length', () => {
    const body = bodyIn(systemIn(mpc, 's'), 'b');
    const v: Vec3 = [3, -4, 12];
    const up = convertVector(v, body, universe);
    expect(norm(up) / PC_PER_KM).toBeCloseTo(13, 10);
    convertVector(up, universe, body).forEach((x, i) => expect(x).toBeCloseTo(v[i]!, 10));
  });

  test('frames without a common root are refused, clones are the same frame', () => {
    expect(() => commonFrame(near, universeFrame('other'))).toThrow(RangeError);
    const p = at(near, [1, 2, 3]);
    expect(separationPc(p, structuredClone(p))).toEqual([0, 0, 0]);
  });
});

describe('flying between frames', () => {
  const system = systemIn(near, 's'), body = bodyIn(system, 'b');
  const known = [near, mpc, gpc, system, body];

  test('enters and leaves without moving, and does not flip on the edge', () => {
    let p: FramePosition = settle(at(near, [30, 0, 0]), known);
    const seen: string[] = [];
    for (const target of [at(body, [7000, 0, 0]), at(near, [30, 0, 0]), at(universe, [5e5, 0, 0])]) {
      const goal = convert(target, target.frame);
      for (let i = 0; i < 60; i++) {
        const before = p, step = separationPc(p, goal).map(x => x * .5) as Vec3;
        const c = commonFrame(p.frame, goal.frame);
        const d = convertVector(step.map(x => x / c.unitPc) as Vec3, c, p.frame);
        const moved = move(p, d);
        p = settle(moved, known);
        expect(gap(moved, p)).toBeLessThan(4e-10);
        if (p.frame.id !== before.frame.id) seen.push(p.frame.id);
      }
      expect(gap(p, goal)).toBeLessThan(1e-9);
    }
    // The way out starts with one long step, straight past the system.
    expect(seen).toEqual(['s', 'b', 'near', 'universe']);
    const edge = at(near, [near.radius * (1 + LEAVE) / 2, 0, 0]);
    expect(settle(edge, known).frame.id).toBe('near');
    expect(settle(convert(edge, universe), known).frame.id).toBe('universe');
  });

  test('the fly camera keeps steps its scene coordinate cannot hold', () => {
    const frames = { scene: near, known };
    const cam: CameraState = { ...defaultCamera(), mode: 'fly', flyPos: [...convert(at(body, [7000, 0, 0]), near).offset] };
    const start = cameraPlace(cam, frames);
    expect(start.frame.id).toBe('b');
    const metre = convertVector([1e-3, 0, 0], body, near);
    for (let i = 0; i < 100; i++) flyBy(cam, metre, frames);
    const went = separationPc(start, cam.place!.at).map(x => x / PC_PER_KM);
    expect(went[0]).toBeCloseTo(.1, 9);
    // Something else placed the camera: its scene position wins over the old place.
    cam.flyPos = [1, 2, .3];
    expect(cameraPlace(cam, frames)).toEqual(at(near, [1, 2, .3]));
  });

  test('flight in the live scene is unchanged inside it and continuous out of it', () => {
    const fly = (from: number[], frames?: ReturnType<typeof flightFrames>) => {
      const cam: CameraState = { ...defaultCamera(), mode: 'fly', flyPos: [...from] as Vec3 };
      const path: Vec3[] = [];
      for (let i = 0; i < 80; i++) {
        stepFlyCamera(cam, { forward: 1, right: .2, up: 0, roll: 0, yawDeltaRad: 0, pitchDeltaRad: 0 }, 1 / 20, undefined, frames);
        path.push([...cam.flyPos!]);
      }
      return { cam, path };
    };
    const frames = flightFrames(3.6);
    expect(fly([2.2, .1, .01], frames).path).toEqual(fly([2.2, .1, .01]).path);
    const out = fly([0, 0, -45], frames), plain = fly([0, 0, -45]);
    expect(out.cam.place!.at.frame.id).toBe('universe');
    out.path.forEach((p, i) => p.forEach((x, k) => expect(Math.abs(x - plain.path[i]![k]!)).toBeLessThan(1e-11)));
    expect(sceneFrame(3.6).unitPc).toBe(3600);
  });
});
