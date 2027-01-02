import type { Screen } from './reference';

export const screens: readonly Screen[] = [
  { depthM: 0.8, light: (x, y) => ((x - 35) / 18) ** 2 + ((y + 4) / 7) ** 2 < 1 ? 0.12 : undefined },
  { depthM: 1.2, light: (x, y) => x < 0 && Math.abs(x % 40) < 6 && Math.abs(y) < 90 ? 0.02 : undefined },
  { depthM: 1.5, light: (x, y) => Math.abs(x + 140) < 75 && Math.abs(y) < 100 ? 0.6 : undefined },
  ...[2, 4, 8, 32].map((depthM, i) => ({
    depthM,
    light: (x: number, y: number) => Math.hypot(x / depthM - (i - 1) * 40, y / depthM + 5) < 5 ? 100 : undefined,
  })),
  { depthM: 50, light: (x, y) => y > 800 ? 0.04 + Math.max(0, Math.cos(x / 500 + Math.sin(y / 70))) ** 120 : 0.01 },
];
