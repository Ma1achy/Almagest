/** Meshes of growing things as words for flora.wgsl. */
import { packNormal } from '../../engine/surface/ball';
import type { Made } from '../../engine/kind';
import type { Mesh, V3 } from './kit';

/** Words a corner: place, normal, four numbers of 8 bits. */
export const CORNER = 5, HEAD_WORDS = 8;
const bytes = (a: number, b: number, c: number, d: number) => [a, b, c, d].reduce((w, x, i) => w | Math.round(Math.min(Math.max(x, 0), 1) * 255) << 8 * i, 0) >>> 0;
/** The corners of a mesh. `four`: four numbers from 0 to 1 that the kind wants back for corner i. */
export function corners(m: Mesh, four: (i: number) => readonly [number, number, number, number]): Uint32Array<ArrayBuffer> {
  const w = new Uint32Array(m.nv * CORNER), f = new Float32Array(w.buffer);
  for (let i = 0; i < m.nv; i++) {
    const o = i * CORNER, n = [m.q.a[3 * i]!, m.q.a[3 * i + 1]!, m.q.a[3 * i + 2]!] as V3, l = Math.hypot(...n);
    f.set(m.p.a.subarray(3 * i, 3 * i + 3), o); w[o + 3] = packNormal(l > 1e-9 ? n : [0, 0, 1]); w[o + 4] = bytes(...four(i));
  }
  return w;
}
/** Triangles without an area draw nothing and are left out. */
export function triangles(m: Mesh): Uint32Array<ArrayBuffer> {
  const out: number[] = [];
  for (let i = 0; i < m.nt; i++) { const [a, b, c] = [m.f.a[3 * i]!, m.f.a[3 * i + 1]!, m.f.a[3 * i + 2]!], p = m.at(a), q = m.at(b), r = m.at(c), u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]]; if (Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) > 1e-12) out.push(a, b, c); }
  return Uint32Array.from(out);
}

/** A small mesh put many times: place, way it grows, its upper side, size, tone and light from 0 to 1. */
export interface Put { at: V3; along: V3; up: V3; size: number; tone: number; lit: number; variant: number }
const PUT = 6;
/**
 * Several forms of one small mesh, and the places of all that a thing bears. A piece draws `each` places in a row, so its corners are 0 to each x corners - 1: the
 * lists of corners lie in the words, since the forms do not have the same triangles. Shorter forms end in triangles without an area.
 */
export function bunches(forms: readonly { mesh: Mesh; four: (i: number) => readonly [number, number, number, number] }[], puts: readonly (Put | null)[], each: number): Made {
  const lists = forms.map(f => triangles(f.mesh)), most = Math.max(...lists.map(l => l.length)), made = forms.map(f => corners(f.mesh, f.four)), sum = made.reduce((a, m) => a + m.length, 0);
  const listAt = HEAD_WORDS, cornerAt = listAt + most * forms.length, putAt = cornerAt + sum, words = new Uint32Array(putAt + puts.length * PUT);
  words.set([most, each, listAt, cornerAt, putAt, puts.length], 0);
  let first = 0;
  lists.forEach((l, k) => { for (let i = 0; i < most; i++) words[listAt + k * most + i] = first + (l[i] ?? l[0]!); words.set(made[k]!, cornerAt + first * CORNER); first += made[k]!.length / CORNER; });
  return placeBunches(words, puts, forms.length);
}

export function repeatBunches(forms: Made, puts: readonly (Put | null)[], variants: number): Made {
  const putAt = forms.words[4]!, words = new Uint32Array(putAt + puts.length * PUT);
  words.set(forms.words.subarray(0, putAt));
  words[5] = puts.length;
  return placeBunches(words, puts, variants, forms.index.slice());
}

function placeBunches(words: Uint32Array<ArrayBuffer>, puts: readonly (Put | null)[], variants: number, index?: Made['index']): Made {
  const f = new Float32Array(words.buffer), most = words[0]!, each = words[1]!, putAt = words[4]!;
  // An empty place lies where the one before it does, so that a bunch stays inside its own bounds.
  puts.forEach((p, i) => { const o = putAt + i * PUT; if (!p) { if (i) f.copyWithin(o, o - PUT, o - PUT + 3); return; } f.set(p.at, o); words[o + 3] = packNormal(p.along); words[o + 4] = packNormal(p.up); words[o + 5] = (Math.round(Math.min(p.size / 4, 1) * 65535) | p.variant % variants << 16 | Math.round(p.tone * 15) << 24 | Math.round(p.lit * 15) << 28) >>> 0; });
  return { index: index ?? Uint32Array.from({ length: each * most }, (_, i) => i), words };
}
