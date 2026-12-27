export function faceAxes(face: number): number[] {
  const a = face >> 1, s = face & 1 ? -1 : 1, m = new Array<number>(9).fill(0);
  m[(a + 1) % 3] = 1; m[3 + (a + 2) % 3] = -s; m[6 + a] = -s;
  return m;
}
export function placeOf(d: readonly number[]): { face: number; u: number; v: number } {
  const m = d.map(Math.abs), a = m[1]! > m[0]! && m[1]! >= m[2]! ? 1 : m[2]! > m[0]! ? 2 : 0, s = d[a]! < 0 ? -1 : 1;
  const half = (x: number) => Math.min(1, Math.max(0, 0.5 * x / Math.max(m[a]!, 1e-300) + 0.5));
  return { face: 2 * a + (s < 0 ? 1 : 0), u: half(d[(a + 1) % 3]!), v: half(-s * d[(a + 2) % 3]!) };
}
