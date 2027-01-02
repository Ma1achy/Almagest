import { expect, it } from 'vitest';
import { poseBodyAt } from '../../../../../src/engine/simulate/motion/pose';
import { bodyOf } from '../../../../../src/makers/life/creatures/face';
import { compileBody } from '../../../../../src/makers/shared/motion/record';
import type { TrackWay } from '../../../../../src/makers/shared/motion/track';
import { evaluateWayAt } from '../../../../../src/makers/shared/motion/way';
import { SECOND, steps } from '../../../../../src/universe/time/clock';

const BLOCK = 64, STEP_S = 0.5, G = 9.81;
const grown = bodyOf({ id: 'horse', seed: 2, baseId: 'horse', massKg: 460, heightM: 1.62 });
if (!grown.ok) throw Error(grown.error.kind);
const compiled = compileBody(grown.value);
if (!compiled.ok) throw Error(compiled.error.kind);
const body = compiled.value;

/** A bent walk of some 1.3 m/s that begins and ends slowly; `block` is the first of the three blocks told. */
function walk(block: number): TrackWay {
  const at = Array.from({ length: 3 * BLOCK + 1 }, (_, i) => (block * BLOCK + i) * STEP_S);
  const x = (s: number) => 1.1 * s + 6 * Math.sin(s / 9), y = (s: number) => 9 * Math.cos(s / 21);
  return { kind: 'track', originMoment: BigInt(block * BLOCK) * SECOND / 2n, stepS: STEP_S, blockSteps: BLOCK, firstBlock: block, phase0: 0.37,
    xM: at.map(x), yM: at.map(y), yawRad: at.map(s => Math.atan2(-9 / 21 * Math.sin(s / 21), 1.1 + 6 / 9 * Math.cos(s / 9))), grazeShare: at.map(() => 0) };
}

it('keeps a planted foot where it was set down while the body walks over it', () => {
  const way = walk(0), env = { gravityMps2: G, seed: 4 };
  let planted = 0, slip = 0, before = poseBodyAt(body, way, env, steps(32));
  for (let i = 1; i < 640; i++) {
    const now = poseBodyAt(body, way, env, steps(32 + i / 20));
    now.feet.forEach((foot, leg) => {
      const was = before.feet[leg]!;
      if (!foot.down || !was.down || foot.stepNumber !== was.stepNumber) return;
      planted++;
      slip = Math.max(slip, Math.hypot(...foot.worldPosM.map((v, k) => v - was.worldPosM[k]!)));
    });
    before = now;
  }
  expect(planted).toBeGreaterThan(500);
  expect(slip).toBeLessThan(1e-3);
});

it('goes on in the same stride where one told stretch of a walk hands over to the next', () => {
  const handover = steps(64), first = evaluateWayAt(walk(0), body, G, handover), next = evaluateWayAt(walk(1), body, G, handover);
  expect(next.posM[0]).toBeCloseTo(first.posM[0], 9);
  expect(next.posM[1]).toBeCloseTo(first.posM[1], 9);
  expect(next.stride.phase).toBeCloseTo(first.stride.phase, 6);
  expect(next.stride.stepBase).toBe(first.stride.stepBase);
  expect(next.speedMps).toBeCloseTo(first.speedMps, 9);
});
