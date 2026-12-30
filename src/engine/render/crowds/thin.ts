// source: thin.wgsl
export function thinned(diameterPx: number, leastPx: number, lot: number): number {
  const share = (diameterPx / leastPx) ** 2;
  if (share >= 1) return 1;
  return Math.sqrt(Math.min(1, Math.max(0, (share - lot) / (0.5 * share))) / (0.75 * share));
}
