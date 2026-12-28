import { expect, it } from 'vitest';
import { baseAt, aboutPlace, groundAt, woodMesh } from '../../../../../src/makers/land/local-ground/core';
import { WHAT, item, lots } from '../../../../../src/kinds/life/beech-wood/world';

type V3 = [number, number, number];
const unfold = (w: number): V3 => { const s = (v: number) => Math.max(-1, (v << 16 >> 16) / 32767), x = s(w & 0xffff), y = s(w >>> 16), z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0), v: V3 = [x + (x >= 0 ? -t : t), y + (y >= 0 ? -t : t), z], l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const all = lots(), of = (w: string) => all.filter(l => l.what === w), place = (l: (typeof all)[number]) => ({ frame: 'g', offset: [...l.foot] as [number, number, number], turn: [0, 0, Math.sin(l.turn / 2), Math.cos(l.turn / 2)] as const });
function copies(w: string, n: number, level: number): { at: number[]; size: number; shape: number }[] {
  const { words } = woodMesh(WHAT.indexOf(w as never), n, level), f = new Float32Array(words.buffer, words.byteOffset), foot = all.find(l => l.what === w && l.mesh === n)!.foot, out = [];
  for (let i = 0; i < words[0]!; i++) { const o = words[2]! + 8 * i; if (f[o + 5]! > 0) out.push({ at: [f[o]! + foot[0], f[o + 1]! + foot[1], f[o + 2]! + foot[2]], size: f[o + 5]!, shape: words[o + 7]! }); }
  return out;
}
it('is the old wood: as many of everything as its maker counted at the old camera', () => {
  // source: cloud/photo-real: 455 trees, 434 saplings, 297,797 sprays, 13,502 tufts of moss, 485,870 leaves, 3,143 fronds; eye at 1.675 m.
  expect(of('stem').length + of('shared stem').length).toBe(455); expect(of('young stem')).toHaveLength(434); expect(aboutPlace('beech wood').eye[2]).toBeCloseTo(1.675, 5);
  const sum = (w: string) => of(w).reduce((n, l) => n + copies(w, l.mesh, 2).length, 0);
  expect(sum('sprays') + sum('young sprays')).toBe(297797); expect(sum('moss')).toBe(13502); expect(sum('fern')).toBe(3143); expect(sum('litter') + sum('broad litter')).toBe(485870);
}, 200000);
function leaf(w: string, n: number, level: number): number {
  const { index, words } = woodMesh(WHAT.indexOf(w as never), n, level), f = new Float32Array(words.buffer, words.byteOffset), [all, most, at, corners, every] = words as unknown as number[], area = new Map<number, number>();
  const of = (k: number, from: number, to: number) => { let a = area.get(k); if (a === undefined) { a = 0; for (let i = from; i < to; i += 3) { const [p, q, r] = [0, 1, 2].map(c => { const o = corners! + (k * most! + index[i + c]! % most!) * 5; return [f[o]!, f[o + 1]!]; }) as [number[], number[], number[]]; a += Math.abs((q[0]! - p[0]!) * (r[1]! - p[1]!) - (q[1]! - p[1]!) * (r[0]! - p[0]!)) / 2; } area.set(k, a); } return a; };
  const each = new Map<number, [number, number]>(); for (let i = 0; i < index.length; i += 3) { const c = Math.floor(index[i]! / most!), e = each.get(c); if (e) e[1] = i + 3; else each.set(c, [i, i + 3]); }
  let sum = 0; for (let i = 0; i < all!; i += every!) { const o = at! + 8 * i, size = f[o + 5]!, e = each.get(i / every! % each.size)!; if (size) sum += size * size * of(words[o + 7]!, ...e); }
  return sum;
}
it('stands and lies on its ground', () => {
  for (const l of [...of('stem'), ...of('shared stem').slice(0, 50), ...of('fern').slice(0, 50)]) expect(Math.abs(baseAt('beech wood', [l.foot[0], l.foot[1]])[0]! - l.foot[2])).toBeLessThan(0.12);
  const leaves = copies('litter', of('litter')[60]!.mesh, 2); for (const q of leaves.slice(0, 200)) { const z = groundAt('beech wood', [q.at[0]!, q.at[1]!], 0.004)[0]!; expect(q.at[2]! - z).toBeGreaterThan(-0.05); expect(q.at[2]! - z).toBeLessThan(0.7); }
});
it('has as much leaf from afar as near by', () => {
  for (const w of ['sprays', 'young sprays', 'litter', 'broad litter'] as const) {
    const l = of(w)[Math.min(3, of(w).length - 1)]!, full = leaf(w, l.mesh, 3);
    for (const level of [1, 2]) { expect(leaf(w, l.mesh, level) / full, `${w}, level ${level}`).toBeGreaterThan(0.75); expect(leaf(w, l.mesh, level) / full, `${w}, level ${level}`).toBeLessThan(1.3); }
  }
}, 200000);
it('holds every spray of every bunch in the bound of its group, at every level', () => {
  for (const w of ['sprays', 'young sprays'] as const) for (const l of [0, 0.5, 0.99].map(t => of(w)[Math.floor(t * of(w).length)]!)) {
    const groups = item(0, l, place(l)).groups!;
    for (const level of [1, 2, 3, 4, 5]) {
      const { words } = woodMesh(WHAT.indexOf(w), l.mesh, level), f = new Float32Array(words.buffer), [copies, most, first, corners, every] = words as unknown as number[], away = (n: V3): number => Math.hypot(...n); let over = -Infinity;
      for (let i = 0; i < copies!; i += every!) {
        const o = first! + 8 * i, size = f[o + 5]!; if (!size) continue; const g = groups[Math.floor(i / 24)]!, base = [0, 1, 2].map(c => f[o + c]! - g.at[c]!), x = unfold(words[o + 3]!), z = unfold(words[o + 4]!), y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
        for (let k = 0; k < most!; k++) { const q = corners! + (words[o + 7]! * most! + k) * 5; over = Math.max(over, away([0, 1, 2].map(c => base[c]! + size * (f[q]! * x[c]! + f[q + 1]! * y[c]! + f[q + 2]! * z[c]!)) as unknown as V3) - g.reachM); }
      }
      expect(over, `${w} ${l.n}, level ${level}`).toBeLessThan(0.002);
    }
  }
}, 400000);
