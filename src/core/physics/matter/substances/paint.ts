import type { Bands } from '../../light/emission/bands';

export const PAINT_UM = [0.61, 0.55, 0.465] as const;
export const visibleBands: Bands = { channels: PAINT_UM.map(um => [[um, 1]]), z: 0 };
export function paintIn(um: number, at: readonly [number, number, number] = PAINT_UM): [number, number, number] {
  const [r, g, b] = at, t = um >= g ? Math.min((um - g) / (r - g), 1) : Math.min((g - um) / (g - b), 1);
  return um >= g ? [t, 1 - t, 0] : [0, 1 - t, t];
}
