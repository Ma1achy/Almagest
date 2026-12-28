import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { metresOf, moveEnd, shareOf } from '../../../../src/app/views/handles.dev';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { PC_PER_KM } from '../../../../src/core/physics/frames/coordinates';
import { stream } from '../../../../src/core/stream/index';
import { NEAR_M } from '../../../../src/engine/render/debug-picture/view';
import { BINS, ENDLESS_M, limitsNow, readCensus, slabNormal, spanOf, type LimitsNow } from '../../../../src/engine/render/views/limits.dev';
import flat from '../../../../src/engine/render/debug-picture/pass.wgsl?raw';
import censusCode from '../../../../src/engine/render/views/census.wgsl?raw';
import rows from '../../../../src/engine/render/views/rows.wgsl?raw';
import { freshViewing } from '../../../../src/session/views/words';
import { lengthM, viewWords } from '../../../../src/session/views/view-words.dev';
import { flightFrames } from '../../../../src/universe/time/scene-frames';

const MPC = 1e9 / PC_PER_KM, W = 1280, H = 720, FOCAL = 700;
const parsed = new WgslParser().parse((flat + rows + censusCode).replace('override nearM: f32;', `const nearM = ${NEAR_M};`).replace('@workgroup_size(64)', '@workgroup_size(1)').replace('override kind: u32 = 0u;', 'const kind = 0u;').replace('override pixelsWide: f32 = 1.0;', 'const pixelsWide = 1.0;'));

function census(placesMpc: readonly (readonly [number, number, number])[], limits: Partial<LimitsNow> = {}) {
  const view = new Float32Array(24), marks = new Float32Array(12 * placesMpc.length), words = new Uint32Array(marks.buffer), out = new Uint32Array(2 + BINS);
  view[3] = 2 / W; view[7] = -2 / H; view[11] = FOCAL; view[8] = view[13] = view[18] = 1; view[15] = MPC;
  placesMpc.forEach(([x, y, z], i) => { marks.set([x, y, -z], 12 * i); marks[12 * i + 8] = 2; words[12 * i + 10] = 0; });
  const { fromM = 0, toM = ENDLESS_M, halfM = -1, offsetM = 0, normal = [0, 0, 1] } = limits;
  new WgslExec(parsed).dispatchWorkgroups('countMarks', [placesMpc.length, 1, 1], { 0: { 0: view, 2: marks, 4: { uniform: new Float32Array([W, H, FOCAL, 0, fromM, toM, halfM, offsetM, ...normal, 0]) }, 5: out },
    1: { 0: { uniform: new Uint32Array([0, placesMpc.length, 0, 0]) } } });
  return readCensus(out);
}

it('shows a planted wall in its slice, which the whole hides', () => {
  let drawn = 0;
  const next = () => stream(7, 'planted.wall', drawn++) / 2 ** 32, at = (nearMpc: number, farMpc: number, left: boolean): [number, number, number] => {
    const x = next() * .8 * (W / 2) / FOCAL, y = (next() - .5) * .8 * H / FOCAL, z = (nearMpc + (farMpc - nearMpc) * next()) / Math.hypot(x, y, 1);
    return [(left ? -x : x) * z, y * z, z];
  };
  const haze = (left: boolean) => Array.from({ length: 1200 }, () => at(10, 200, left)), wall = Array.from({ length: 60 }, () => at(89, 91, true));
  const left = [...haze(true), ...wall], right = haze(false), slice = { fromM: 88 * MPC, toM: 92 * MPC };
  const whole = [census(left).shown, census(right).shown], cut = [census(left, slice).shown, census(right, slice).shown];
  const contrast = ([a, b]: number[]) => (a! - b!) / Math.sqrt(a! + b!);
  expect(whole).toEqual([1260, 1200]);
  expect(contrast(whole)).toBeLessThan(2);
  expect(contrast(cut)).toBeGreaterThan(4.5);
  expect(census(left, slice).inside).toBe(1260);
}, 60000);

it('holds from a metre to 12 Gpc, and leaves what is behind the eye uncounted', () => {
  const places = [1 / MPC, 1e6 / MPC, 1, 12000].map(z => [0, 0, z] as const), all = census([...places, [0, 0, -5]]);
  expect([all.inside, all.shown]).toEqual([4, 4]);
  expect(spanOf(all)![1]).toBeGreaterThan(12000 * MPC);
  expect(census(places, { fromM: 11000 * MPC }).shown).toBe(1);
  expect(census(places, { toM: 2 }).shown).toBe(1);
});

it('cuts a slab at any tilt', () => {
  const places = [[0, 0, 10], [0, 3, 10], [3, 0, 10], [0, 0, 20]] as const, n = Math.SQRT1_2;
  expect(census(places, { halfM: MPC, normal: [0, 1, 0] }).shown).toBe(3);
  expect(census(places, { halfM: MPC, normal: [0, 0, 1], offsetM: 20 * MPC }).shown).toBe(1);
  expect(census(places, { halfM: MPC, normal: [n, 0, n], offsetM: 13 * n * MPC }).shown).toBe(1);
});

it('keeps a slab where it was set in the world while the eye turns and moves', () => {
  const camera = { ...defaultCamera(), width: W, height: H }, frames = flightFrames(1), slab = { thickM: MPC, aheadM: 0, tiltDeg: 90, turnDeg: 0 };
  const first = limitsNow({ slab }, camera, frames);
  expect(first).toMatchObject({ halfM: MPC / 2, offsetM: 0 });
  const turned = limitsNow({ slab }, { ...camera, azDeg: camera.azDeg + 90 }, frames);
  expect(Math.hypot(...turned.normal)).toBeCloseTo(1, 9);
  expect(turned.normal.map((x, i) => Math.abs(x - first.normal[i]!)).reduce((a, b) => a + b)).toBeGreaterThan(.1);
  expect(slabNormal({ tiltDeg: 0, turnDeg: 30 })).toEqual([0, 0, 1]);
});

it('reads distances, slabs and fades in words, and refuses what it does not know', () => {
  const read = (text: string) => { const told = viewWords(text); return told.ok ? told.value : told.error.say; };
  expect(lengthM('80Mpc')! / MPC).toBeCloseTo(80, 9);
  expect([lengthM('3AU'), lengthM('20m'), lengthM('Mpc'), lengthM('8')]).toEqual([3 * 149597870700, 20, undefined, undefined]);
  expect(read('distance 80Mpc 100Mpc')).toMatchObject({ view: 'distance', said: true, limits: { fromM: expect.closeTo(80 * MPC, -18), toM: expect.closeTo(100 * MPC, -18) } });
  expect(read('triangle-tiles slab 20Mpc at 90Mpc tilt 30 turn 45 fade log')).toMatchObject({ view: 'triangle-tiles', limits: { fade: true, ends: 'log', slab: { tiltDeg: 30, turnDeg: 45 } } });
  expect(read('level of the world')).toEqual({ view: 'level of the world', limits: {}, said: false });
  expect(read('distance all')).toEqual({ view: 'distance', limits: {}, said: true });
  expect(read('distance 100Mpc 80Mpc')).toMatch(/nearer first/);
  expect(read('distance 1m 2m blah')).toMatch(/Not known: blah/);
});

it('moves the two ends of the key, never past each other', () => {
  const viewing = freshViewing(), span = [1, 1e4] as const;
  moveEnd(viewing, 'fromM', .5, span);
  expect([viewing.fromM, viewing.toM].map(Math.round as (x?: number) => number)).toEqual([100, 10000]);
  moveEnd(viewing, 'toM', .1, span);
  expect(shareOf(viewing.toM!, span)).toBeCloseTo(.52, 9);
  moveEnd(viewing, 'toM', 1, span);
  moveEnd(viewing, 'fromM', 0, span);
  expect(viewing.fromM).toBeUndefined();
  expect(metresOf(.25, span)).toBeCloseTo(10, 9);
});
