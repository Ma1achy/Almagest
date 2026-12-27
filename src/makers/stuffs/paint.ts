export const PAINT_UM = [0.61, 0.55, 0.465] as const;
export function paintIn(um: number): [number, number, number] {
  const [r, g, b] = PAINT_UM, t = um >= g ? Math.min((um - g) / (r - g), 1) : Math.min((g - um) / (g - b), 1);
  return um >= g ? [t, 1 - t, 0] : [0, 1 - t, t];
}
