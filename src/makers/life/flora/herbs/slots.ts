import * as det from '../../../../core/math/det';
import { Mesh, Rand } from '../kit';
import { BoundedMap } from '../../../../core/memory/cache';
import { holdingCover } from '../growth/cover';
import { simpler } from '../growth/simpler';
import { Palette, type Look, type Paint } from './palette';
import { PLANTS, mats } from './plants';
import './index';
import './litter';
import './hang';
import './hill';
import './tropics';

// source: OURS, how far the outline of a leaf may be off at each level, each some two fifths of the one before
export const FORMS = 3, THIN = 8, OFF_M = [0.005, 0.002, 0] as const;
interface Grown { readonly mesh: Mesh; readonly paints: Palette }
const PLAIN: Look = {};
// source: OURS, the forms of one plant after another, each held against its full growth
const whole = new BoundedMap<string, Grown>(2 * FORMS);
function grow(name: string, form: number, thin: number, look: Look, paints = new Palette()): Grown {
  const mesh = new Mesh();
  PLANTS[name]!(mesh, new Rand(form * 101 + name.length), mats(paints, look), thin);
  return { mesh, paints };
}
function full(name: string, form: number, look: Look): Grown {
  if (look !== PLAIN) return grow(name, form, 1, look);
  const key = name + '/' + form;
  let grown = whole.get(key);
  if (!grown) whole.set(key, grown = grow(name, form, 1, look));
  return grown;
}
export function made(name: string, form: number, far: number, look: Look = PLAIN): Grown {
  if (far <= 1) return full(name, form, look);
  const near = full(name, form, look), { mesh, paints } = grow(name, form, far, look, near.paints.copy());
  return { mesh: holdingCover(mesh, near.mesh), paints };
}
export function simplified(name: string, form: number, offM: number): Grown {
  const { mesh, paints } = full(name, form, PLAIN);
  return { mesh: simpler(mesh, offM), paints };
}
export interface Slot { name: string; paint: Paint; tint: readonly [number, number, number] | null; area: number; high: number }
export const evenly = (c: readonly number[]) => { const y = (c[0]! + c[1]! + c[2]!) / 3 || 1; return c.map(x => x / y) as [number, number, number]; };
const plain = (s: string) => s.replace(/\[.*|undefined/, '');
export function slotsOf(name: string): Slot[] {
  const by = new Map<string, Slot & { off: number }>();
  for (let form = 0; form < FORMS; form++) {
    const { mesh: M, paints } = made(name, form, 1);
    for (let i = 0; i < M.nt; i++) {
      const id = plain(paints.names[M.m[i]!]!);
      const s = by.get(id) ?? { name: id, paint: paints.paints[M.m[i]!]!, tint: null, area: 0, high: 0, off: 0.2 };
      const a = M.at(M.f.a[3 * i]!);
      const b = M.at(M.f.a[3 * i + 1]!);
      const c = M.at(M.f.a[3 * i + 2]!);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const A = det.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
      s.high = (s.high * s.area + A * a[2]) / (s.area + A || 1);
      s.area += A;
      for (let k = 0; k < 3; k++) {
        const o = 3 * M.f.a[3 * i + k]!;
        const t = evenly([M.c.a[o]!, M.c.a[o + 1]!, M.c.a[o + 2]!]);
        const off = Math.max(...t.map(x => Math.abs(x - 1)));
        if (off > s.off) { s.off = off; s.tint = t; }
      }
      by.set(id, s);
    }
  }
  return [...by.values()].sort((a, b) => b.area - a.area);
}
export function gone(c: readonly number[], tint: Slot['tint']): number {
  if (!tint) return 0;
  const t = evenly(c), d = tint.map(x => x - 1), l = d.reduce((a, x) => a + x * x, 0);
  return Math.min(1, Math.max(0, t.reduce((a, x, i) => a + (x - 1) * d[i]!, 0) / l));
}
export { plain };
