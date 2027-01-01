import { expect, it } from 'vitest';
import { cross, len, unit } from '../../../../src/core/math/vec';
import type { Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { CELLS, STORE, faceOf, texelM } from '../../../../src/core/math/geometry/cube';
import { RowRoom } from '../../../../src/engine/render/debug-picture/rows/places';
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

it.each([['after a jump', 0], ['though the wide ground was on the screen a while', 3]])('lets no wide ground stand over the eye once the fine ground under it has come, %s', (_, waitsS) => {
  const waiting: { job: PageJob; done: () => void }[] = [];
  const ground = new FlatGround({ seed: 1, gravity: 9, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (job, done) => { waiting.push({ job, done: () => { done(page(job) as never, 0); } }); } });
  let nowS = 0, came = -1, soft = 0;
  const frame = (view: GroundView, most: number) => {
    const ready = waiting.filter(({ job }) => job.level < most);
    for (const one of ready) { waiting.splice(waiting.indexOf(one), 1); one.done(); }
    ground.askRoots(1);
    const patches = ground.select(view, false, nowS += 1 / FPS, new RowRoom(24 * 62_656));
    ground.end();
    return patches;
  };
  const first = at([.3, .2, 1]), then = at([-.7, .4, .2]), up = unit(then.eye);
  for (let n = 0; n < 2 * FPS; n++) frame(first, Infinity);
  for (let n = 0; n < waitsS * FPS; n++) frame(then, FINE);
  for (let n = 0; n < 4 * FPS && came < 60; n++) {
    const patches = frame(then, Infinity), here = drawnM(ground, patches, up);
    soft += Number(ground.passing);
    if (!here || here.level < FINE) continue;
    came++;
    for (const [x, y] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
      const near = drawnM(ground, patches, up.map((c, k) => c + (x * then.axes[0][k]! - y * then.axes[2][k]!) / R) as Vec3)!;
      expect(near.m, `picture ${came}, ${x} m and ${y} m beside the eye, level ${near.level}`).toBeLessThan(EYE_M);
    }
    expect(here.m, `picture ${came}, under the eye`).toBeCloseTo(TRUE_M, 1);
  }
  expect(came).toBeGreaterThan(10);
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
