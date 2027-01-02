import type { BeingSnapshot } from '../../../../makers/life/minds';
import { floorDiv } from '../../../../makers/life/minds/day/grid';
import type { TrackWay } from '../../../../makers/shared/motion/track';
import { SECOND, type Moment } from '../../../../universe/time/clock';

export const BLOCK_S = 32;
const STEP_S = 0.5, BLOCK_STEPS = BLOCK_S / STEP_S, BLOCKS = 3, BLOCK = BigInt(BLOCK_S) * SECOND;
// source: ESTIMATE, a walking animal turns by no more than a right angle a second
const MOST_TURN_RAD = Math.PI / 2 * STEP_S;

function turnedSlowly(yaws: readonly number[]): number[] {
  const out = [yaws[0]!];
  for (const yaw of yaws.slice(1)) {
    const before = out.at(-1)!, by = Math.atan2(Math.sin(yaw - before), Math.cos(yaw - before));
    out.push(before + Math.min(MOST_TURN_RAD, Math.max(-MOST_TURN_RAD, by)));
  }
  return out;
}

const smoothed = (list: readonly number[]) => list.map((_, i) =>
  [-2, -1, 0, 1, 2].reduce((sum, by) => sum + list[Math.min(list.length - 1, Math.max(0, i + by))]!, 0) / 5);

export function trackOf(being: BeingSnapshot, moment: Moment, number: number, at: (moment: Moment) => BeingSnapshot | null): TrackWay {
  const block = floorDiv(moment, BLOCK), originMoment = (block - 1n) * BLOCK;
  const { needs: { diet }, body: { cruiseSpeedMps } } = being.record, states: BeingSnapshot[] = [];
  for (let i = 0; i <= BLOCKS * BLOCK_STEPS; i++) states.push(at(originMoment + BigInt(i) * SECOND / 2n) ?? states.at(-1) ?? being);
  const grazes = states.map(({ activity, velocityMps: [x, y] }) =>
    activity === 'feed' && diet !== 'hunt' ? Math.max(0, 1 - Math.hypot(x, y) / (0.4 * cruiseSpeedMps)) : 0);
  return {
    kind: 'track', originMoment, stepS: STEP_S, blockSteps: BLOCK_STEPS, firstBlock: Number(BigInt.asUintN(32, block - 1n)), phase0: number / 2 ** 32,
    xM: states.map(s => s.positionM[0]), yM: states.map(s => s.positionM[1]),
    yawRad: turnedSlowly(states.map(s => s.headingRad)), grazeShare: smoothed(grazes),
  };
}
