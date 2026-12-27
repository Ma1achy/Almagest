export function smoothstep01(e0: number, e1: number, x: number): number {
  const t = Math.min(Math.max((x - e0) / Math.max(e1 - e0, 1e-6), 0.0), 1.0);
  return t * t * (3.0 - 2.0 * t);
}
