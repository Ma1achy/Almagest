const DUST = [15.8, 1.3];
export interface Disc { rotation: readonly number[]; scale: number; centre: readonly number[] }
export function chord(o: readonly number[], d: readonly number[], disc: Disc): number {
  const at = (v: readonly number[], c?: readonly number[]) => [0, 1, 2].map(i => [0, 1, 2].reduce((a, j) => a + disc.rotation[3 * i + j]! * (v[j]! - (c?.[j] ?? 0)), 0) / disc.scale / DUST[+(i === 2)]!);
  const p = at(o, disc.centre), q = at(d), dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const a = dot(q, q), b = dot(p, q), h = b * b - a * (dot(p, p) - 1);
  return h > 0 ? 2 * Math.sqrt(h) / a * Math.hypot(...d) / disc.scale : 0;
}
