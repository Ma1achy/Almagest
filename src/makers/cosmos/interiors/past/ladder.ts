import * as det from '../../../../core/math/det';

const EARLY_NODES = 8, FIRST_GYR = 0.01, EARLY_END_GYR = 0.1, MIDDLE_GYR = 0.25, LATE_FROM_GYR = 14, LATE_GYR = 1;
const MIDDLE_NODES = Math.ceil((LATE_FROM_GYR - EARLY_END_GYR) / MIDDLE_GYR);

export function ladderGyr(node: number): number {
  if (node <= EARLY_NODES) return FIRST_GYR * det.pow(EARLY_END_GYR / FIRST_GYR, node / EARLY_NODES);
  const middle = node - EARLY_NODES;
  if (middle <= MIDDLE_NODES) return EARLY_END_GYR + middle * MIDDLE_GYR;
  return EARLY_END_GYR + MIDDLE_NODES * MIDDLE_GYR + (middle - MIDDLE_NODES) * LATE_GYR;
}

export function nodeAtOrBelow(ageGyr: number): number {
  let low = 0, high = 1;
  while (ladderGyr(high) <= ageGyr) high *= 2;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (ladderGyr(mid) <= ageGyr) low = mid;
    else high = mid;
  }
  return low;
}

// source: the faces read a star from its catalogue anew for each date, so the field and the wind are asked at few ages, a factor of four apart while young and 2 Gyr apart later.
const SPACE_EARLY_GYR = [0.01, 0.04, 0.16, 0.64] as const, SPACE_STEP_GYR = 2;

export function spaceGyr(node: number): number {
  return node < SPACE_EARLY_GYR.length ? SPACE_EARLY_GYR[node]! : SPACE_STEP_GYR * (node - SPACE_EARLY_GYR.length + 1);
}

export function spaceNodeAtOrBelow(ageGyr: number): number {
  let node = 0;
  while (spaceGyr(node + 1) <= ageGyr) node++;
  return node;
}
