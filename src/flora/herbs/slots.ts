/** What each small plant is made of and how large it is, read off its own mesh. tools/flora/paints.ts writes the outcome down; tests/unit/kinds/herb.test.ts holds the two together. */
import { Mesh, Rand } from '../kit';
import { Palette, type Look, type Paint } from './palette';
import { PLANTS, mats } from './plants';
import './herbs';
import './litter';
import './hang';
import './hill';
import './tropics';

export const FORMS = 3, FAR = [8, 4, 2, 1] as const;
/** A mesh of a plant: `far` 1 whole, 2 half as many parts twice as wide, and so on. */
export function made(name: string, form: number, far: number, look: Look = {}): { mesh: Mesh; paints: Palette } {
  const mesh = new Mesh(), paints = new Palette();
  PLANTS[name]!(mesh, new Rand(form * 101 + name.length), mats(paints, look), far);
  return { mesh, paints };
}
/** One material: its paint, and the tint that is farthest from grey where the maker tints it, as at the foot of a petal or a dry tip. */
export interface Slot { name: string; paint: Paint; tint: readonly [number, number, number] | null; area: number; high: number }
export const evenly = (c: readonly number[]) => { const y = (c[0]! + c[1]! + c[2]!) / 3 || 1; return c.map(x => x / y) as [number, number, number]; };
const plain = (s: string) => s.replace(/\[.*|undefined/, '');
export function slotsOf(name: string): Slot[] {
  const by = new Map<string, Slot & { off: number }>();
  for (let form = 0; form < FORMS; form++) {
    const { mesh: M, paints } = made(name, form, 1);
    for (let i = 0; i < M.nt; i++) {
      const id = plain(paints.names[M.m[i]!]!), s = by.get(id) ?? { name: id, paint: paints.paints[M.m[i]!]!, tint: null, area: 0, high: 0, off: 0.2 }, [a, b, c] = [0, 1, 2].map(k => M.at(M.f.a[3 * i + k]!)) as unknown as [number[], number[], number[]];
      const u = b.map((x, k) => x - a[k]!), v = c.map((x, k) => x - a[k]!), A = Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
      s.high = (s.high * s.area + A * a[2]!) / (s.area + A || 1); s.area += A;
      for (let k = 0; k < 3; k++) { const o = 3 * M.f.a[3 * i + k]!, t = evenly([M.c.a[o]!, M.c.a[o + 1]!, M.c.a[o + 2]!]), off = Math.max(...t.map(x => Math.abs(x - 1))); if (off > s.off) { s.off = off; s.tint = t; } }
      by.set(id, s);
    }
  }
  return [...by.values()].sort((a, b) => b.area - a.area);
}
/** How far a corner's tint has gone from grey to the slot's own tint, 0 to 1. */
export function gone(c: readonly number[], tint: Slot['tint']): number { if (!tint) return 0; const t = evenly(c), d = tint.map(x => x - 1), l = d.reduce((a, x) => a + x * x, 0); return Math.min(1, Math.max(0, t.reduce((a, x, i) => a + (x - 1) * d[i]!, 0) / l)); }
export { plain };
