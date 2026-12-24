/** A smooth step from 0 at e0 to 1 at e1. In a file that loads nothing, so that every law may take it. */
export function smoothstep01(e0: number, e1: number, x: number): number {
  const t = Math.min(Math.max((x - e0) / Math.max(e1 - e0, 1e-6), 0.0), 1.0);
  return t * t * (3.0 - 2.0 * t);
}
