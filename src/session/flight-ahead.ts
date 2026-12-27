import type { EyeThen } from '../engine/bare-choice';

// source: tools/perf/filling.test.ts, where the ground and the things of a landing are made before the eye is there
const AHEAD_S = [2, 4, 10, 20], AGAIN_S = 1;

/** The eyes that a flight comes to soon. The same list for a second, so that what is made for them is asked for once. */
export function eyesAhead(eye: (index: number) => Omit<EyeThen, 'inS'>, fps: number) {
  let turn = -1, eyes: EyeThen[] = [];
  return (index: number) => {
    const next = Math.floor(index / (fps * AGAIN_S));
    if (next !== turn) { turn = next; eyes = AHEAD_S.map(inS => ({ ...eye(index + Math.round(inS * fps)), inS })); }
    return eyes;
  };
}
