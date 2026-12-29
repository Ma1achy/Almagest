import { expect, it } from 'vitest';
import { ROOMS, face, room } from '../../src/star-life/cell/rooms';
import { broken, dividing, flake, record, relative, turnOf, whole, type Mesh, type V3 } from '../../src/star-life/cell/shell';
import { lay, type Laid } from '../../src/star-life/cell/tree';
import old from './cells-old.json';

// cells-old.json: the first pass's own program (cloud/research-base, star-life/shell.py and scenes_cell.py) run on 25 December 2026. Balls of 5,120 triangles, a corner in some hundred.
const off = (m: Mesh, was: number[][]) => Math.max(...was.flatMap(([i, x, y, z, ...w]) => [...[x!, y!, z!].map((v, k) => Math.abs(m.p[3 * i! + k]! - v)), ...w.map((v, k) => Math.abs(m.w[4 * i! + k]! - v))]));
it('grows the first pass\'s shells: whole, dividing, burst, torn off', () => {
  const r = record('astrophage'); turnOf(41).flat().forEach((x, i) => expect(x).toBeCloseTo(old.rot.flat()[i]!, 7));
  expect(off(whole(r, 4), old.whole)).toBeLessThan(2e-5); expect(off(whole(record('old'), 4), old.old)).toBeLessThan(2e-5); expect(off(whole(record('lantern'), 4), old.lantern)).toBeLessThan(2e-5); expect(off(whole(relative(r, 102), 4), old.relative)).toBeLessThan(2e-5);
  expect(off(dividing(record('young'), 4), old.dividing)).toBeLessThan(2e-5);
  const b = broken(r, 4, 5, 1.15, [.42, -1, .62]), f = flake(3, 5); expect([b.t.length / 3, f.t.length / 3]).toEqual([old.brokenTris, old.flakeTris]);
  const there = new Set(b.t); expect(off(b, old.broken.filter(([i]) => there.has(i!)))).toBeLessThan(5e-5); expect(off(f, old.flake)).toBeLessThan(5e-5);
});
it('seats the same cells in the same rooms', () => {
  for (const id of ['portrait', 'two', 'burst', 'thousands'] as const) {
    const R = room(id, 3, 3), o = old.rooms[id]; expect([R.copies.length, R.glows.length, R.kinds.length], id).toEqual([o.n, o.nglow, o.kinds]);
    for (const [i, ...row] of o.rows) { const c = R.copies[i!]!; [...c.at, c.r, ...c.turn.flat(), c.kind, c.stuff].forEach((x, k) => expect(Math.abs(x - row[k]!), `${id} ${i} ${k}`).toBeLessThan(1e-5)); }
    for (const [i, ...row] of o.glows) { const g = R.glows[i!]!; [...g.at, g.r, ...g.rgb].forEach((x, k) => expect(Math.abs(x - row[k]!)).toBeLessThan(1e-4 * (1 + Math.abs(row[k]!)))); }
  }
}, 60000);

/** Twin of `meet` in cells.wgsl: the nearest triangle on a ray, or -1. */
function meet(L: Laid, o: V3, d: V3): { t: number; copy: number; tri: number; looked: number; deep: number } {
  const n = L.nodes, whole = new Uint32Array(n.buffer), c = L.corners, best = { t: 1e9, copy: -1, tri: -1, looked: 0, deep: 0 };
  const box = (q: number, O: number[], D: number[], far: number) => { let a = 0, b = Infinity; for (let k = 0; k < 3; k++) { const x = (n[8 * q + k]! - O[k]!) / D[k]!, y = (n[8 * q + 4 + k]! - O[k]!) / D[k]!; a = Math.max(a, Math.min(x, y)); b = Math.min(b, Math.max(x, y)); } return b >= a && a < far; };
  const walk = (root: number, O: number[], D: number[], far: () => number, leaf: (i: number) => void) => { const s = [root]; while (s.length) { best.deep = Math.max(best.deep, s.length); const q = s.pop()!; if (!box(q, O, D, far())) continue; best.looked++; const f = whole[8 * q + 3]!, m = whole[8 * q + 7]!; if (m) for (let i = f; i < f + m; i++) leaf(i); else s.push(f, f + 1); } };
  walk(0, o, d, () => best.t, i => {
    const r = L.rows.subarray(16 * i, 16 * i + 16), on = (v: readonly number[]) => [0, 1, 2].map(k => r[4 + 4 * k]! * v[0]! + r[5 + 4 * k]! * v[1]! + r[6 + 4 * k]! * v[2]!), O = on(o.map((x, k) => (x - r[k]!) / r[3]!)), D = on(d);
    walk(r[7]!, O, D, () => best.t / r[3]!, t => {
      const [a, b, e] = [0, 1, 2].map(k => { const v = 8 * L.tris[3 * t + k]!; return [c[v]!, c[v + 1]!, c[v + 2]!, c[v + 3]!]; }) as [number[], number[], number[]], sub = (p: number[], q: number[]) => [p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!], x3 = (p: number[], q: number[]) => [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!], dt = (p: number[], q: number[]) => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!;
      const E = sub(b, a), F = sub(e, a), h = x3(D, F), det = dt(E, h), z = sub(O, a), u = dt(z, h) / det, w = x3(z, E), v = dt(D, w) / det, l = dt(F, w) / det * r[3]!; if (u >= 0 && v >= 0 && u + v <= 1 && l > 2e-5 && l < best.t && (1 - u - v) * a[3]! + u * b[3]! + v * e[3]! > 0) Object.assign(best, { t: l, copy: i, tri: t });
    });
  });
  return best;
}
it('finds by its trees what a look at every triangle finds, within the shader\'s stacks', () => {
  for (const id of ['portrait', 'burst'] as const) {
    const L = lay(room(id, 4, 3)), { eye, at } = ROOMS[id], look = face(at.map((x, k) => x - eye[k]!) as V3); let met = 0;
    // The same room with every box as large as all: nothing can be missed.
    const all: Laid = { ...L, nodes: L.nodes.slice() }; for (let q = 0; q < all.nodes.length; q += 8) { all.nodes.fill(-1e3, q, q + 3); all.nodes.fill(1e3, q + 4, q + 7); }
    for (let i = 0; i < 60; i++) { const a = (i % 10 - 4.5) * .07, b = (Math.floor(i / 10) - 2.5) * .07, d = look[0].map((x, k) => x + a * look[1][k]! + b * look[2][k]!) as V3, p = meet(L, eye, d), q = meet(all, eye, d); expect([p.t, p.copy, p.tri]).toEqual([q.t, q.copy, q.tri]); met += Number(p.copy >= 0); expect(p.deep).toBeLessThan(40); }
    expect(met).toBeGreaterThan(15);
  }
}, 60000);
