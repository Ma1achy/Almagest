import { expect, it } from 'vitest';
import { cross, len, unit } from '../../../../src/core/math/vec';
import type { Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { CELLS, STORE, faceOf, onFace, texelM } from '../../../../src/core/math/geometry/cube';
import { RowRoom } from '../../../../src/engine/render/debug-picture/rows/places';
import { EYES } from '../../../../src/engine/render/camera/flight/over-ground';
import { ARRIVES_S } from '../../../../src/engine/run/level/passing';
import { BOUNDS_WORDS, pageRelief } from '../../../../src/engine/render/ground/relief';
import type { GroundView } from '../../../../src/kinds/land/planet/land/ground/ask';
import { SIDE } from '../../../../src/kinds/land/planet/land/ground/under';
import type { PageJob } from '../../../../src/kinds/land/planet/land/page/work';
import { FlatGround } from '../../../../src/session/things/ground';

// source: the chalk coast of 1 January 2027, ground at 58 m whose wide pages stood at 116 m, and an eye 11 m over it
const R = 6.371e6, TRUE_M = 58, WIDE_M = 116, EYE_M = 69, FINE = 13, FPS = 60;
const nodes = (SIDE + 1) ** 2;
const page = ({ level, relief }: PageJob, wideM = WIDE_M) => {
  const heightM = new Float64Array(nodes).fill(level < FINE ? wideM : TRUE_M);
  return { heightM, lowM: heightM[0]!, highM: heightM[0]!, names: ['dust'], shares: new Float32Array(nodes).fill(1), waters: new Float32Array(nodes), ...relief && { relief: pageRelief({ height: new Float32Array(2 * STORE * STORE) }, SIDE, texelM(R, level)) } };
};
const at = (way: Vec3): GroundView => {
  const up = unit(way), right = unit(cross([0, 1, 0], up)), north = cross(up, right), back = unit(north.map((x, k) => .05 * up[k]! - x) as Vec3);
  return { eye: up.map(x => x * (R + EYE_M) / 1000) as Vec3, axes: [right, cross(back, right).map(x => -x) as Vec3, back], focalPx: 200, widthPx: 320, heightPx: 200 };
};
function drawnM(ground: FlatGround, patches: ReturnType<FlatGround['select']>, way: Vec3) {
  const { face, u, v } = faceOf(unit(way));
  for (const { slot, name, edges } of [...patches].sort((a, b) => b.name.level - a.name.level)) {
    const wide = 2 ** name.level, s = (u + 1) / 2 * wide - name.i, t = (v + 1) / 2 * wide - name.j;
    if (slot < 0 || name.face !== face || s < 0 || s > 1 || t < 0 || t > 1) continue;
    const { relief, pointsM } = ground.page({ slot, name, edges } as never)!, heights = relief!.subarray(BOUNDS_WORDS), o = (Math.round(t * CELLS) + 1) * STORE + Math.round(s * CELLS) + 1;
    return { level: name.level, m: len(pointsM[0]!) - R - heights[STORE + 1]! + heights[o]! };
  }
  return undefined;
}

// source: over-ground.ts, a raised eye stands a person's height over what is drawn, and what it has too much leaves it over the time of one passing
const LEAST_OVER_M = EYES - .01, MOST_FALL = 1 - Math.exp(-3 / FPS / ARRIVES_S) + .001;
const eyeM = (ground: FlatGround) => ground.raised?.altitudeM ?? EYE_M;

it.each([['after a jump', 0], ['though the wide ground was on the screen a while', 3]])('stands the eye over wide ground that lies above it, and lets it down with the fine ground that comes, %s', (_, waitsS) => {
  const waiting: { job: PageJob; done: () => void }[] = [];
  const ground = new FlatGround({ seed: 1, gravity: 9, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (job, done) => { waiting.push({ job, done: () => { done(page(job) as never, 0); } }); } });
  let nowS = 0, most = 0, last = 0;
  const first = at([.3, .2, 1]), then = at([-.7, .4, .2]), up = unit(then.eye);
  const frame = (view: GroundView, upTo: number) => {
    const ready = waiting.filter(({ job }) => job.level < upTo);
    for (const one of ready) { waiting.splice(waiting.indexOf(one), 1); one.done(); }
    ground.askRoots(1);
    const patches = ground.select(view, false, nowS += 1 / FPS, new RowRoom(24 * 62_656));
    ground.end();
    return patches;
  };
  for (let n = 0; n < 2 * FPS; n++) frame(first, Infinity);
  for (let n = 0; n < (waitsS + 4) * FPS; n++) {
    const patches = frame(then, n < waitsS * FPS ? FINE : Infinity), here = drawnM(ground, patches, up), nowM = eyeM(ground);
    if (!here) continue;
    expect(nowM - here.m, `picture ${n}, over level ${here.level}`).toBeGreaterThan(LEAST_OVER_M);
    if (last) expect(last - nowM, `picture ${n}, down at once`).toBeLessThan(MOST_FALL * (last - EYE_M) + .01);
    most = Math.max(most, nowM);
    last = nowM;
  }
  if (waitsS) expect(most).toBeGreaterThan(WIDE_M);
  expect(last).toBe(EYE_M);
  expect(drawnM(ground, frame(then, Infinity), up)!.m).toBeCloseTo(TRUE_M, 1);
  ground.close();
});

it('lifts an eye that goes from fine ground into wide ground as the ground rises, and lets it down once fine ground has come there too', () => {
  const waiting: { job: PageJob; done: () => void }[] = [], { face, u, v } = faceOf(unit([-.7, .4, .2])), wide = 2 ** FINE, from = Math.floor((u + 1) / 2 * wide);
  const ground = new FlatGround({ seed: 1, gravity: 9, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (job, done) => { waiting.push({ job, done: () => { done(page(job) as never, 0); } }); } });
  const known = ({ face: f, level, i }: PageJob) => level < FINE || f === face && i >> level - FINE <= from;
  let nowS = 0, last = EYE_M, most = 0, groundM = 0;
  const frame = (pages: number, all: boolean) => {
    for (const one of waiting.filter(({ job }) => all || known(job))) { waiting.splice(waiting.indexOf(one), 1); one.done(); }
    ground.askRoots(1);
    const way = unit(onFace(face, 2 * (from + .5 + pages) / wide - 1, v)), patches = ground.select(at(way), false, nowS += 1 / FPS);
    ground.end();
    const here = drawnM(ground, patches, way), nowM = eyeM(ground);
    if (!here) return;
    if (!groundM) { groundM = here.m; last = nowM; }
    expect(nowM - here.m, `${pages} pages on, over level ${here.level}`).toBeGreaterThan(LEAST_OVER_M);
    expect(nowM - last, `${pages} pages on, up faster than the ground`).toBeLessThan(Math.max(0, here.m - groundM) + .01);
    expect(last - nowM, `${pages} pages on, down at once`).toBeLessThan(MOST_FALL * (last - EYE_M) + .01);
    most = Math.max(most, nowM);
    last = nowM;
    groundM = here.m;
  };
  for (let n = 0; n < 3 * FPS; n++) frame(0, false);
  expect(eyeM(ground)).toBe(EYE_M);
  for (let n = 1; n <= 120; n++) frame(n / 120, false);
  expect(most).toBeGreaterThan(WIDE_M);
  for (let n = 0; n < 4 * FPS; n++) frame(1, true);
  expect(last).toBe(EYE_M);
  ground.close();
});

it('passes finer ground in softly where the wide one has been on the screen, though no picture was drawn for ten seconds', () => {
  const waiting: { job: PageJob; done: () => void }[] = [], wideM = TRUE_M - 2;
  const ground = new FlatGround({ seed: 1, gravity: 9, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (job, done) => { waiting.push({ job, done: () => { done(page(job, wideM) as never, 0); } }); } });
  // 60 m before the eye, where the ground is in the picture
  const view = at([-.7, .4, .2]), ahead = unit(unit(view.eye).map((c, k) => c - 60 * view.axes[2][k]! / R) as Vec3);
  let nowS = 0;
  const frame = (most: number) => {
    for (const one of waiting.filter(({ job }) => job.level < most)) { waiting.splice(waiting.indexOf(one), 1); one.done(); }
    ground.askRoots(1);
    const patches = ground.select(view, false, nowS += 1 / FPS);
    ground.end();
    return drawnM(ground, patches, ahead)?.m ?? NaN;
  };
  for (let n = 0; n < 3 * FPS; n++) frame(FINE);
  expect(frame(FINE)).toBeCloseTo(wideM, 1);
  nowS += 10;
  const heights = Array.from({ length: FPS }, () => frame(Infinity));
  expect(heights[0]).toBeLessThan(TRUE_M - 1);
  expect(new Set(heights.map(m => m.toFixed(2))).size, 'steps on the way').toBeGreaterThan(3);
  expect(heights.at(-1)).toBeCloseTo(TRUE_M, 1);
  ground.close();
});
