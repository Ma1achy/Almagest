/** Measures of made craft, for their tests. */
import { expect } from 'vitest';
import type { AnyKind, Item, Made } from '../../../../src/engine/kind';
import type { Piece } from '../../../../src/makers/craft/pieces';

/** Area of one stuff in a mesh, m2. */
export function area(made: Made, k: number): number {
  const f = new Float32Array(made.words.buffer); let a = 0;
  for (let i = 0; i < made.index.length; i += 3) {
    const [p, q, r] = [0, 1, 2].map(j => 6 * made.index[i + j]!) as [number, number, number]; if ((made.words[p + 4]! & 255) !== k) continue;
    const u = [0, 1, 2].map(j => f[q + j]! - f[p + j]!), v = [0, 1, 2].map(j => f[r + j]! - f[p + j]!); a += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
  }
  return a;
}
/** Every corner of every made mesh lies in the ball of its group, and no ball is far too large. */
export function held(kind: AnyKind, item: Item<any, Piece>, names: readonly string[], loose = 0.7): void {
  const meshes = new Map<string, Float32Array>();
  let first = 0;
  for (const g of item.groups!) {
    const one = item.pieces![first]!, [x, y, z, w] = one.turn; first += g.count; if (!g.mesh) continue;
    for (let l = 1; l < kind.levels.length; l++) {
      const name = `${names[g.mesh - 1]}${l}`;
      let f = meshes.get(name);
      if (!f) {
        f = new Float32Array(kind.jobs![name]!.run(item.data).words.buffer);
        meshes.set(name, f);
      }
      let far = 0;
      for (let i = 0; i < f.length; i += 6) {
        const v = [f[i]!, f[i + 1]!, f[i + 2]!], c = [2 * (y * v[2]! - z * v[1]!), 2 * (z * v[0]! - x * v[2]!), 2 * (x * v[1]! - y * v[0]!)];
        const q = [v[0]! + w * c[0]! + y * c[2]! - z * c[1]!, v[1]! + w * c[1]! + z * c[0]! - x * c[2]!, v[2]! + w * c[2]! + x * c[1]! - y * c[0]!]; far = Math.max(far, Math.hypot(...q.map((t, k) => t + one.at[k]! - g.at[k]!)));
      }
      expect(far, `${names[g.mesh - 1]} ${l}`).toBeLessThan(g.reachM); if (l > 1) expect(far, `${names[g.mesh - 1]} ${l} loose`).toBeGreaterThan(loose * g.reachM);
    }
  }
}
/** Memory of each level with a job, bytes; it grows, and stays under what the kind says. */
export function sizes(kind: AnyKind, data: object, names: readonly string[]): number[] {
  const all = kind.levels.slice(1).map((_, i) => names.reduce((a, n) => { const m = kind.jobs![`${n}${i + 1}`]!.run(data); return a + m.index.byteLength + m.words.byteLength; }, 0));
  all.forEach((b, i) => { expect(b).toBeLessThan(kind.levels[i + 1]!.bytes(data)); if (i) expect(b).toBeGreaterThan(all[i - 1]!); });
  return all;
}
