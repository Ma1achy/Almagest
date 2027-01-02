import { sin } from '../../../../core/math/det';
// source: cloud/settlements d2f53bc62 plan.ts block and mass.ts rnd, unit interval from lot seed and index.
export const lotRoll = (id: number, k: number): number => {
  const s = sin(id * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s);
};
