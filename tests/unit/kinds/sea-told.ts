import { expect } from 'vitest';
import type { SeaLife } from '../../../src/alien-seas/seas';

/** What the old programs said of all that lives in a view: shapes, triangles, copies, lamps, skins; sums of the places, sizes and corners. */
export type Told = readonly [shapes: number, triangles: number, copies: number, lamps: number, hides: number, places: readonly [number, number, number], sizes: number, corners: number];
/** `seats`: share of the bodies that may have found another seat; `waves`: how high a wave is that the old bodies ride, m: here the sea is the engine's, and what floats lies at its mean level; `faces`: share of the triangles that another processor may cut otherwise. */
export function sameLife(l: SeaLife, was: Told, { seats = 0, waves = 0, faces = 0 }: { seats?: number; waves?: number; faces?: number } = {}): void {
  const sum = (f: (c: SeaLife['copies'][number]) => number) => l.copies.reduce((a, c) => a + f(c), 0), near = (a: number, b: number, by: number, what: string) => expect(Math.abs(a - b), `${what}: ${a}, then ${b}`).toBeLessThan(by);
  const n = l.copies.length; expect(Math.abs(n - was[2])).toBeLessThanOrEqual(seats * n); expect(Math.abs(l.meshes.reduce((a, m) => a + m.nt, 0) - was[1])).toBeLessThanOrEqual(faces * was[1]); expect([l.meshes.length, l.embers.length, l.hides.length]).toEqual([was[0], was[3], was[4]]); if (!l.copies.length) return;
  [3, 7, 11].forEach((k, i) => near(sum(c => c.m[k]!), was[5][i]!, 1e-4 * (1 + l.copies.length) * (1 + Math.abs(l.eye[2]) / 100) + seats * n + (i === 2 ? waves * n : 0), `places ${i}`)); near(sum(c => Math.hypot(c.m[0]!, c.m[4]!, c.m[8]!)) / was[6], 1, 1e-4, 'sizes');
  let corners = 0; for (const m of l.meshes) for (let i = 0; i < 3 * m.nv; i++) corners += Math.abs(m.p[i]!); near(corners / was[7], 1, 1e-4, 'corners');
}
