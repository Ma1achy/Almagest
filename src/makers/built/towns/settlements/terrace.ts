import { smooth } from './land/index';

// source: cloud/settlements d2f53bc62, stage terrace profile and 0.22 m retaining lip.
export function terraceHeightM(heightM: number, riseM: number): number {
  const level = heightM / riseM, index = Math.floor(level), share = level - index;
  const step = smooth(0.80, 0.97, share);
  const lipM = 0.22 * smooth(0.62, 0.72, share) * (1 - step);
  return (index + 0.5 + step) * riseM + 0.20 * smooth(0.07, 0.02, share) + lipM;
}
