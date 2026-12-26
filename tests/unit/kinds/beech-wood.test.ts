import { expect, it } from 'vitest';
import { baseAt, aboutPlace, groundAt, woodMesh } from '../../../src/makers/ground/core';
import { WHAT, beechWood, item, lots } from '../../../src/kinds/beech-wood/index';
import { inPixels, wanted } from '../../../src/engine/choose';
import { MOST_CORNERS, PART_CORNERS } from '../../../src/engine/surface/draws';
import { posed } from '../engine/pose';

type V3 = [number, number, number];
/** As the shader's `unfolded(unpack2x16snorm(w))`. */
const unfold = (w: number): V3 => { const s = (v: number) => Math.max(-1, (v << 16 >> 16) / 32767), x = s(w & 0xffff), y = s(w >>> 16), z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0), v: V3 = [x + (x >= 0 ? -t : t), y + (y >= 0 ? -t : t), z], l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const all = lots(), of = (w: string) => all.filter(l => l.what === w), place = (l: (typeof all)[number]) => ({ frame: 'g', offset: [...l.foot] as [number, number, number], turn: [0, 0, Math.sin(l.turn / 2), Math.cos(l.turn / 2)] as const });
/** Copies in the words of a mesh that are there at all, and their places on the wood's axes. */
function copies(w: string, n: number, level: number): { at: number[]; size: number; shape: number }[] {
  const { words } = woodMesh(WHAT.indexOf(w as never), n, level), f = new Float32Array(words.buffer, words.byteOffset), foot = all.find(l => l.what === w && l.mesh === n)!.foot, out = [];
  for (let i = 0; i < words[0]!; i++) { const o = words[2]! + 8 * i; if (f[o + 5]! > 0) out.push({ at: [f[o]! + foot[0], f[o + 1]! + foot[1], f[o + 2]! + foot[2]], size: f[o + 5]!, shape: words[o + 7]! }); }
  return out;
}
it('is the old wood: as many of everything as its maker counted at the old camera', () => {
  // Counted by cloud/photo-real itself: 455 trees, 434 saplings, 297,797 sprays, 13,502 tufts of moss, 485,870 leaves, 3,143 fronds; the eye at 1.675 m.
  expect(of('stem').length + of('shared stem').length).toBe(455); expect(of('young stem')).toHaveLength(434); expect(aboutPlace('beech wood').eye[2]).toBeCloseTo(1.675, 5);
  const sum = (w: string) => of(w).reduce((n, l) => n + copies(w, l.mesh, 2).length, 0);
  expect(sum('sprays') + sum('young sprays')).toBe(297797); expect(sum('moss')).toBe(13502); expect(sum('fern')).toBe(3143); expect(sum('litter') + sum('broad litter')).toBe(485870);
}, 200000);
function leaf(w: string, n: number, level: number): number {
  const { index, words } = woodMesh(WHAT.indexOf(w as never), n, level), f = new Float32Array(words.buffer, words.byteOffset), [all, most, at, corners, every] = words as unknown as number[], area = new Map<number, number>();
  const of = (k: number, from: number, to: number) => { let a = area.get(k); if (a === undefined) { a = 0; for (let i = from; i < to; i += 3) { const [p, q, r] = [0, 1, 2].map(c => { const o = corners! + (k * most! + index[i + c]! % most!) * 5; return [f[o]!, f[o + 1]!]; }) as [number[], number[], number[]]; a += Math.abs((q[0]! - p[0]!) * (r[1]! - p[1]!) - (q[1]! - p[1]!) * (r[0]! - p[0]!)) / 2; } area.set(k, a); } return a; };
  // Triangles of one copy lie together in the index.
  const each = new Map<number, [number, number]>(); for (let i = 0; i < index.length; i += 3) { const c = Math.floor(index[i]! / most!), e = each.get(c); if (e) e[1] = i + 3; else each.set(c, [i, i + 3]); }
  let sum = 0; for (let i = 0; i < all!; i += every!) { const o = at! + 8 * i, size = f[o + 5]!, e = each.get(i / every! % each.size)!; if (size) sum += size * size * of(words[o + 7]!, ...e); }
  return sum;
}
it('stands and lies on its ground', () => {
  for (const l of [...of('stem'), ...of('shared stem').slice(0, 50), ...of('fern').slice(0, 50)]) expect(Math.abs(baseAt('beech wood', [l.foot[0], l.foot[1]])[0]! - l.foot[2])).toBeLessThan(0.12);
  const leaves = copies('litter', of('litter')[60]!.mesh, 2); for (const q of leaves.slice(0, 200)) { const z = groundAt('beech wood', [q.at[0]!, q.at[1]!], 0.004)[0]!; expect(q.at[2]! - z).toBeGreaterThan(-0.05); expect(q.at[2]! - z).toBeLessThan(0.7); }
});
it('draws at each level what stays inside its bounds, and as much leaf from afar as near by', () => {
  for (const w of WHAT) {
    const l = of(w)[Math.min(3, of(w).length - 1)]!, t = item(0, l, place(l)), reach = beechWood.reachM(t as never);
    for (const level of [0, 1, 2, 3]) {
      const eye: [number, number, number] = [0, -l.reachM * 3, 1];
      posed(beechWood, { ...t, groups: undefined } as never, level, 1, 1e9, 0, 0n, eye).forEach(c => { for (const q of c) expect(Math.hypot(...q.p), `${w}, level ${level}`).toBeLessThan(reach * 1.05 + 0.1); });
    }
    // All leaf of the thing, by its words: every copy as large as its shape is seen from above.
    if (w === 'sprays' || w === 'young sprays' || w === 'litter' || w === 'broad litter') { const full = leaf(w, l.mesh, 3); for (const level of [1, 2]) { expect(leaf(w, l.mesh, level) / full, `${w}, level ${level}`).toBeGreaterThan(0.75); expect(leaf(w, l.mesh, level) / full, `${w}, level ${level}`).toBeLessThan(1.3); } }
  }
}, 400000);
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
it('fits into one picture at the old camera', () => {
  const focal = 1600 * 35 / 36, sums = new Map<string, number>(), wide = 0.5 * 36 / 35, up = Math.tan((-7 + 17.8) * Math.PI / 180), eye = aboutPlace('beech wood').eye; let things = 0;
  const index = new Map<string, number>(), corners = (w: string, n: number, l: number) => { const k = `${w},${n},${l}`; let v = index.get(k); if (v === undefined) index.set(k, v = woodMesh(WHAT.indexOf(w as never), n, l).index.length); return v; };
  for (const l of all) {
    const [x, y, z] = [l.foot[0], l.foot[1], l.foot[2] - eye[2]!], r = l.reachM; if (y + r < 0 || Math.abs(x) > wide * (y + r) + r || z + l.middleM - r > up * (y + r)) continue; things++;
    const t = item(0, l, place(l)), parts = t.groups ?? [{ at: [0, 0, l.middleM] as const, reachM: r, count: 1 }];
    for (const g of parts) { const at = [x + g.at[0], y + g.at[1], z + g.at[2]]; if (at[1]! + g.reachM < 0 || Math.abs(at[0]!) > wide * (at[1]! + g.reachM) + g.reachM || at[2]! - g.reachM > up * (at[1]! + g.reachM)) continue; const level = wanted(beechWood.levels as never, l, inPixels(Math.max(0.3, Math.hypot(...at) - g.reachM), focal, 1)), n = level ? corners(l.what, l.mesh, level) : 24; expect(n, `${l.what} at level ${level}`).toBeLessThan(PART_CORNERS); sums.set(l.what, (sums.get(l.what) ?? 0) + n); }
  }
  const sum = [...sums.values()].reduce((a, b) => a + b, 0); console.log(`${things} things, ${(sum / 1e6).toFixed(1)} M corners: ${[...sums].map(([k, v]) => `${k} ${(v / 1e6).toFixed(2)}`).join(', ')}`);
  expect(things).toBeLessThan(4096); expect(sum).toBeLessThan(1.5 * MOST_CORNERS);
}, 200000);
