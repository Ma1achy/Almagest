import { describe, expect, it } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { BAND_HZ } from '../../../../../src/makers/shared/sound/wave/bands';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { traceBouncePaths } from '../../../../../src/engine/sound/room/paths/bounces';
import { TailCells } from '../../../../../src/engine/sound/room/cells';
import { fresnelCS, pastEdge } from '../../../../../src/engine/sound/room/diffraction';
import { drawWays, wayColour } from '../../../../../src/engine/render/sound/draw-ways';
import { hearRoom } from '../../../../../src/engine/sound/room/index';
import { solveSound } from '../../../../../src/engine/sound/room/solve';
import { metresIn, traceStraightPaths } from '../../../../../src/engine/sound/room/paths/straight';
import { ringsFor, traceTail } from '../../../../../src/engine/sound/mix/tail';
import { Space, type Cave } from '../../../../../src/engine/simulate/solid/space';
import type { Vector3 } from '../../../../../src/engine/simulate/solid/geometry/vec';
import { sure } from '../../sound/ask';
import { AIR, R, box, boxes, closed, ears, frame, plain, source, swallowing, worldOf } from '../../sound/mix/ways-kit';

const total = (t: { energy: readonly (readonly number[])[] }, b: number) => t.energy.reduce((sum, step) => sum + step[b]!, 0);

describe('known answers', () => {
  it('box room: all 25 image sources of two bounces (Allen and Berkley 1979)', () => {
    const L: Vector3 = [10, 8, 6], s: Vector3 = [-1.7, 1.1, -0.8], e: Vector3 = [2.1, -1.4, 0.9], world = closed(L, swallowing(0.2)), c = world.medium([0, 0, R + 200])!.soundMps;
    const from = source(s[0], s[1], 200 + s[2]), to = ears(e[0], e[1], 200 + e[2]), { direct, bounced } = traceBouncePaths(world, from, to, traceStraightPaths(world, from, to), { maxOrder: 2, probeRays: 96, includeRoughScatter: false, groundEffect: false });
    const want: { order: number; far: number; d: Vector3 }[] = [];
    for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) {
      const n = [x, y, z], order = Math.abs(x) + Math.abs(y) + Math.abs(z); if (order > 2) continue;
      const d = n.map((k, i) => k * L[i]! + (k % 2 ? -1 : 1) * s[i]! - e[i]!) as Vector3; want.push({ order, far: Math.hypot(...d), d });
    }
    const by = (a: { order: number; far: number }, b: { order: number; far: number }) => a.order - b.order || a.far - b.far, got = [...direct, ...bounced].map(p => ({ ...p, far: p.delay * c })).sort(by); want.sort(by);
    expect(got.length).toBe(25);
    want.forEach((w, i) => { const g = got[i]!; expect(g.order).toBe(w.order); expect(g.far).toBeCloseTo(w.far, 1); expect(g.direction.reduce((sum, x, k) => sum + x * w.d[k]! / w.far, 0)).toBeGreaterThan(0.999); for (const gain of g.gain) expect(gain * 4 * Math.PI * w.far ** 2 / 0.8 ** w.order).toBeCloseTo(1, 1); });
  });
  it.each([[0.12, 0.12, 2.6], [0.45, 0.45, 1.4]])('ringing by Eyring 1930, and nearer to him than to Sabine: %f swallowed', (share, _same, horizonS) => {
    const L: Vector3 = [12, 9, 7], V = 12 * 9 * 7, S = 2 * (12 * 9 + 9 * 7 + 7 * 12), world = closed(L, swallowing(share, 0.12)), c = world.medium([0, 0, R + 200])!.soundMps;
    const { tail } = traceTail(world, [0.7, -0.5, R + 200.3], 4242, { rays: 512, maxBounces: 120, horizonS, stepS: 0.01 }), k = 24 * Math.LN10 / c * V / S, eyring = k / -Math.log(1 - share), sabine = k / share, rings = ringsFor(tail)[4];
    expect(Math.abs(rings / eyring - 1)).toBeLessThan(0.12); expect(Math.abs(rings - eyring)).toBeLessThan(Math.abs(rings - sabine)); expect(tail.size / (4 * V / S)).toBeCloseTo(1, 0);
// source: Kuttruff, Room Acoustics 5.1, bounce by bounce: after n of them (1 - a)^n of a joule is spread over four times the walls' share, so from the second on 4 (1 - a)^2 / (S a).
    expect(Math.abs(10 * Math.log10(total(tail, 4) / (4 * (1 - share) ** 2 / (S * share))))).toBeLessThan(0.7);
  });
  it('edge: Fresnel integrals, a quarter at the border, Keller deep in the shade, and the same round a real wall', () => {
    // source: Abramowitz and Stegun 1964, table 7.7.
    const [c, s] = fresnelCS(1); expect(c).toBeCloseTo(0.7798934, 6); expect(s).toBeCloseTo(0.4382591, 6); expect(fresnelCS(3)[0]).toBeCloseTo(0.6057208, 2);
    expect(pastEdge(0)).toBeCloseTo(0.25, 12); expect(pastEdge(-1e-9)).toBeCloseTo(0.25, 6); for (const nu of [3, 6]) expect(pastEdge(nu) * 2 * Math.PI ** 2 * nu ** 2).toBeCloseTo(1, 1);
    const world = worldOf({ groups: boxes(box('iron', [0, 0, 60], [0.05, 200, 40])) }), to = ears(10, 0, 100), speed = world.medium(metresIn(world, to.place))!.soundMps;
    for (const down of [1, 3, 6]) {
      const edge = traceStraightPaths(world, source(-10, 0, 100 - down), to).find(p => p.way === 'edge')!, way = Math.hypot(10, down) + 10, more = way - Math.hypot(20, down);
      BAND_HZ.forEach((f, b) => {
        const v = Math.sqrt(4 * more * f / speed), [C, S] = fresnelCS(v), sommerfeld = ((0.5 - C) ** 2 + (0.5 - S) ** 2) / 2 / (4 * Math.PI * way ** 2) * Math.exp(-2 * world.medium([0, 0, R + 120])!.lossPerM[b]! * way);
        expect(Math.abs(10 * Math.log10(edge.gain[b]! / sommerfeld)), `${down} m ${f} Hz`).toBeLessThan(1);
      });
    }
  });
  it('light to shade over the edge without a step', () => {
    const world = worldOf({ groups: boxes(box('iron', [0, 0, 60], [0.05, 200, 40])) }), at500 = [3, 1, 0.3, 0.1, -0.1, -0.3, -1, -3].map(z => traceStraightPaths(world, source(-10, 0, 100 + z), ears(10, 0, 100)).filter(p => p.way !== 'through').reduce((sum, p) => sum + p.gain[3]!, 0));
    at500.slice(1).forEach((g, i) => { expect(g).toBeLessThanOrEqual(at500[i]! * 1.001); expect(g / at500[i]!).toBeGreaterThan(0.25); });
    // source: Sommerfeld by hand, 0.5 m clear halfway along 20 m at 500 Hz: v = 0.38.
    expect(at500[1]! * 4 * Math.PI * 401).toBeCloseTo(1 - 0.75 * Math.exp(-2 / 3 * 0.38), 1);
  });
});

describe('the world bends, stops and carries', () => {
  it('wind with, warmth over cold ground, and against', () => {
    const over = (air: object) => { const world = worldOf({ relief: plain('soil') }, { air: { ...AIR, ...air } }); return traceStraightPaths(world, source(-150, 0, 1.5), ears(150, 0, 1.5))[0]!; };
    const wind = over({ windMps: [6, 0, 0], shearPerS: [0.18, 0, 0] }), against = over({ windMps: [-6, 0, 0], shearPerS: [-0.18, 0, 0] }), cold = over({ warmerPerM: 0.15 }), hot = over({ warmerPerM: -0.15 });
    expect(wind.delay).toBeLessThan(against.delay); expect(wind.gain[4]).toBeGreaterThan(3 * against.gain[4]!); expect(cold.gain[4]).toBeGreaterThan(3 * hot.gain[4]!);
  });
  it('soft ground takes from a low way what hard ground leaves', () => {
    const at500 = (what: string) => { const world = worldOf({ relief: plain(what) }), from = source(-40, 0, 1.2), to = ears(40, 0, 1.2), t = traceBouncePaths(world, from, to, traceStraightPaths(world, from, to)); return [...t.direct, ...t.bounced].reduce((sum, p) => sum + p.gain[3]!, 0); };
    expect(at500('snow')).toBeLessThan(0.6 * at500('basalt'));
  });
  it('through a hull only what touches it, and nothing through emptiness', () => {
    const cabin = worldOf({}).medium([0, 0, R + 5])!, world = worldOf({ groups: boxes(box('aluminium', [-2, 0, 500], [0.02, 2, 2]), box('aluminium', [2, 0, 500], [0.02, 2, 2])) }, { air: null, cabinMedium: p => Math.abs(p[0]) < 1.95 ? cabin : null });
    expect(traceStraightPaths(world, source(-10, 0, 500), ears(0, 0, 500))).toEqual([]); expect(traceStraightPaths(world, source(-2.2, 0, 500), ears(0, 0, 500)).map(p => p.way)).toEqual(['through']);
  });
  it('under water by its face above and its floor below', () => {
    const world = worldOf({ relief: plain('dune sand', () => 0, { water: () => 20 }) }), from = source(-25, 0, 12), to = ears(25, 0, 12), t = traceBouncePaths(world, from, to, traceStraightPaths(world, from, to), { maxOrder: 1, includeRoughScatter: false });
    expect(t.direct[0]!.delay).toBeCloseTo(50 / 1507, 3); expect(new Set(t.bounced.flatMap(p => p.stuffs))).toEqual(new Set(['air', 'dune sand']));
  });
  it('says what it cannot know the stuff of, and hears nothing off it', () => { const world = worldOf({ relief: plain('hedge') }), solved = solveSound(world, [source(3, 0, 2)], ears(-3, 0, 2), { cells: new TailCells(1), tail: { rays: 16 } }); expect(solved.untold).toEqual(['hedge']); expect(solved.paths.every(p => p.order === 0)).toBe(true); });
});

describe('the late part from shape and stuff alone', () => {
  const late = (world: ReturnType<typeof worldOf>, x: number, z: number) => traceTail(world, [x, 0, R + z], 77, { rays: 256 }).tail;
  it('plain, canyon and cave differ', () => {
    const canyon = worldOf({ groups: boxes(box('basalt', [-25, 0, 30], [5, 200, 40]), box('basalt', [25, 0, 30], [5, 200, 40])) }), hollow: Cave = { c: [0, 0, R - 12], r: 30, what: 'basalt', hollows: [{ form: 'cone', what: 'basalt', a: [-10, 0, R - 12], b: [10, 0, R - 12], ra: 6, rb: 5 }] };
    const open = late(worldOf({}), 0, 2), between = late(canyon, 0, 2), inside = late(worldOf({ caves: [hollow] }), 0, -12);
    expect(total(open, 3)).toBe(0); expect(total(between, 3)).toBeGreaterThan(1e-5); expect(total(inside, 3)).toBeGreaterThan(20 * total(between, 3)); expect(between.size).toBeGreaterThan(1.5 * inside.size);
  });
  it('a ray of no width meets the walls of a cave', () => {
    const cave: Cave = { c: [0, 0, R - 12], r: 30, hollows: [{ form: 'cone', what: 'basalt', a: [-10, 0, R - 12], b: [10, 0, R - 12], ra: 6, rb: 6 }] }, space = new Space({ relief: plain('basalt', () => 0, { top: () => 0 }), caves: [cave] });
    const thin = space.sweep([0, 0, R - 12], [0, 30, 0], { r: 0, tall: 0, up: [0, 0, 1] })!, body = space.sweep([0, 0, R - 12], [0, 30, 0], { r: 0.5, tall: 1, up: [0, 0, 1] })!;
    expect(30 * thin.t).toBeCloseTo(6, 1); expect(30 * body.t).toBeLessThan(5.6); expect(30 * body.t).toBeGreaterThan(5);
  });
  it('one room in five stuffs rings in their order', () => {
    const rings = (walls: string, wet = 0) => { const { solved } = sure(hearRoom({ longM: 10, wideM: 7, highM: 4, walls, floor: walls, ceiling: walls }, AIR, 3, { loadPa: 3e4, wet, frozen: false })); return ringsFor(solved.tail)[3]; }, [steel, brick, bark, soil, snow] = ['iron', 'brick', 'oak bark', 'soil', 'snow'].map(w => rings(w));
    expect(steel).toBeGreaterThan(brick!); expect(brick).toBeGreaterThan(bark!); expect(bark).toBeGreaterThan(soil!); expect(soil).toBeGreaterThan(snow!); expect(rings('soil', 0.9)).toBeGreaterThan(soil!);
  });
});

describe('the same for all', () => {
  const alley = worldOf({ groups: boxes(box('brick', [-10, 0, 8], [0.4, 12, 8]), box('brick', [10, 0, 8], [0.4, 12, 8])) }), from = [source(-4, 2, 2, 'a'), source(5, -3, 3, 'b'), source(-2, -6, 1.5, 'c')], here = ears(1.3, -0.7, 2), options = () => ({ cells: new TailCells(19), tail: { rays: 64 } });
  it('in any order of asking and whatever was asked before', () => {
    const first = solveSound(alley, from, here, options()), used = options();
    for (const x of [-6, 7, 0]) solveSound(alley, from, ears(x, 3, 2), used);
    expect(solveSound(alley, [...from].reverse(), here, used)).toEqual(first);
  });
  it('step by step without a jump, and made anew where something changed', () => {
    const cells = new TailCells(19), sum = (x: number) => total(cells.at(alley, [x, 0, R + 2], { rays: 64 }).tail, 3), at2 = sum(1.999), next = sum(2.001);
    expect(Math.abs(next / at2 - 1)).toBeLessThan(0.02); const many = cells.size; cells.changed([0, 0, R], 1, 100); expect(many).toBeGreaterThan(1); expect(cells.size).toBe(0);
  });
  it('no way holds more than was sent', () => { for (const p of solveSound(closed([10, 8, 6], swallowing(0)), [source(-2, 1, 199.5)], ears(2, -1, 200.5), options()).paths) if (!p.why.startsWith('rough')) expect(Math.max(...p.gain) * 4 * Math.PI * (p.delay * 343.2) ** 2).toBeLessThan(1.01); });
  it('drawn with a line for each stretch and the graph of the late part', () => {
    const solved = solveSound(alley, from, here, options()), out = new FlatScene(); drawWays(out, { ...alley, frame: universeFrame() }, { ...solved, heard: [] }, { ...here, place: { ...here.place, frame: universeFrame() } });
    const stretches = solved.paths.reduce((sum, p) => sum + p.points.length - 1, 0); expect(out.lines.count).toBeGreaterThanOrEqual(stretches + 4); expect(new Set(solved.paths.map(wayColour)).size).toBeGreaterThan(1); expect(frame.id).toBe('test');
  });
});
