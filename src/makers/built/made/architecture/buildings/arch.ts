type PointM = readonly [number, number];

// source: cloud/buildings 18d744f11 buildings/solid.ts, half joint between arch stones
const HALF_JOINT_M = 0.004;

export function archJoint(a: PointM, b: PointM, crown: boolean, crownStone: boolean): PointM | undefined {
  if (crown) return crownStone ? [-HALF_JOINT_M, 0] : undefined;
  const dx = b[0] - a[0], dy = b[1] - a[1], lengthM = Math.hypot(dx, dy);
  if (lengthM < 1e-6) return undefined;
  return [dx / lengthM * HALF_JOINT_M, dy / lengthM * HALF_JOINT_M];
}
