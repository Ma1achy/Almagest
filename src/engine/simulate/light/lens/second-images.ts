import type { RayTable } from './mass/table';

export const LEAST = 0.004;
export const COPIES = 4096;
type V3 = readonly number[];
const dot = (a: V3, b: V3) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

export function behind(star: V3, hole: V3): { round: number; near: number } | null {
  const h = Math.hypot(...hole), to = hole.map(x => x / h), past = star.map((x, i) => x - hole[i]!), along = dot(past, to);
  if (along <= 0) return null;
  return { round: Math.PI - Math.atan2(Math.sqrt(Math.max(dot(past, past) - along * along, 0)), along), near: h / Math.hypot(...past) };
}
export function withSecond(count: number, at: (i: number) => V3, hole: V3, rays: RayTable): number[] {
  const found: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const b = behind(at(i), hole);
    if (!b) continue;
    const gain = rays.images(b.round, b.near)[1].gain;
    if (gain > LEAST) found.push([i, gain]);
  }
  return found.sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, COPIES).map(f => f[0]);
}
