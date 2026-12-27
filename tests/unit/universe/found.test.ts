// The store of far galaxies (universe/catalogue/found.ts): by place, not by view.
import { expect, it } from 'vitest';
import { NOW, openCatalogue } from '../../../src/universe/catalogue/index';
import { atLimit, FADE_IN_MS, Found, goalDepth, LEAST_DEPTH, MOST_DEPTH } from '../../../src/universe/catalogue/found';
import { ENTRY_BYTES, type FarEntries, type Place, type Vec3 } from '../../../src/universe/interface';

const FROM: Place = { cell: [0, 0, 0], offset: [0, 0, 0] };
/** Entries at these places (Mpc), each with its magnitude. */
function entries(rows: { at: Vec3; m: number; id: number }[]): FarEntries {
  const n = rows.length, e: FarEntries = { count: n, missing: 0, gpu: new ArrayBuffer(n * ENTRY_BYTES), name: new Uint32Array(2 * n), light: new Float32Array(8 * n).fill(1e9), rank: Float32Array.from(rows, r => r.m), eta: new Float64Array(n),
    address: new Int32Array(rows.flatMap(r => [9, r.id, 0, 0, 0, -1, -1])), offset: new Float64Array(3 * n), velocity: new Float32Array(3 * n) };
  const v = new DataView(e.gpu);
  rows.forEach((r, i) => r.at.forEach((x, a) => { const w = Math.round(x); v.setInt32(ENTRY_BYTES * i + 4 * a, w, true); e.offset[3 * i + a] = x - w; }));
  return e;
}
const O: Vec3 = [0, 0, 0], X: Vec3 = [1, 0, 0];
/** Those that are drawn, with their weights. */
function shown(f: Found, eye: Vec3, limit: number) {
  const { fade, coming } = f.weights(eye, limit), on = f.list.map((s, i) => ({ key: s.key, w: fade[i]! })).filter(q => q.w > 0);
  return { list: on.map(q => q.key), fade: on.map(q => q.w), coming };
}

it('lets a galaxy in once, softly, and keeps it when it is found again', () => {
  let t = 0; const f = new Found(FROM, () => t), one = entries([{ at: [100, 0, 0], m: 15, id: 1 }]);
  expect(f.add(one, O)).toBe(1); expect(shown(f, O, 20)).toEqual({ list: [], fade: [], coming: true });
  const seen: number[] = []; for (; t < FADE_IN_MS; t += 50) { if (t === 300) expect(f.add(one, O)).toBe(0); seen.push(shown(f, O, 20).fade[0] ?? 0); }
  expect(seen).toEqual([...seen].sort((a, b) => a - b)); expect(seen.at(-1)).toBeGreaterThan(.95);
  const { list, fade, coming } = shown(f, O, 20); expect(coming).toBe(false); expect(list).toHaveLength(1); expect(fade).toEqual([1]); expect(f.size).toBe(1);
});
it('draws by what is seen from here: nearer is brighter, and the limit lets in and out evenly', () => {
  let t = 0; const f = new Found(FROM, () => t); f.add(entries([{ at: [100, 0, 0], m: 20.3, id: 1 }, { at: [50, 0, 0], m: 15, id: 2 }]), O); t = 1e4;
  expect(shown(f, O, 20).list).toEqual(['9/2/0/0/0']);
  expect(shown(f, [50.001, 0, 0], 20).list).toEqual(['9/1/0/0/0', '9/2/0/0/0']);
  let before = 0; for (let m = 20; m < 21.5; m += .02) { const now = shown(f, O, m), w = now.fade[now.list.findIndex(k => k.startsWith('9/1'))] ?? 0; expect(w).toBeGreaterThanOrEqual(before); expect(w - before).toBeLessThan(.06); before = w; }
  expect(before).toBe(1); expect(atLimit(20, 20)).toBe(0);
});
it('knows how deep a view is, whoever asked: a turn within it, a narrower lens, a small step', () => {
  const f = new Found(FROM, () => 0); f.add(entries([{ at: [10, 0, 0], m: 15, id: 1 }]), O);
  const turned = (a: number): Vec3 => [Math.cos(a), Math.sin(a), 0];
  f.answered({ eye: O, axis: X, half: .3, magnitude: 16 }); f.answered({ eye: O, axis: X, half: .1, magnitude: 19 });
  expect(f.depth(O, X, .05)).toBe(19); expect(f.depth(O, turned(.04), .05)).toBe(19); expect(f.depth(O, turned(.1), .05)).toBe(16); expect(f.depth(O, turned(.4), .05)).toBe(-Infinity);
  // An eye that has gone some way knows a little less, evenly, and nothing at last; a galaxy beside it changes nothing.
  let before = 19; for (let x = .05; x < 15; x += .05) { const d = f.depth([x, 0, 0], X, .05); expect(d).toBeLessThan(before); expect(before - d).toBeLessThan(.4); before = d; }
  expect(f.depth([.1, 0, 0], X, .05)).toBeGreaterThan(18.9); expect(f.depth([30, 0, 0], X, .05)).toBe(-Infinity);
});
it('takes an answer for the whole sky as one for every view, however wide and wherever it looks', () => {
  const f = new Found(FROM, () => 0); f.answered({ eye: O, axis: [0, 0, 1], half: Math.PI, magnitude: 14 });
  for (const axis of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [0, -1, 0]] as Vec3[]) for (const halfAngleRad of [1e-3, .4, 1.5, Math.PI]) expect(f.depth(O, axis, halfAngleRad)).toBe(14);
});
it('sums the light of the faint ones in a look, once they are up', () => {
  let t = 0; const f = new Found(FROM, () => t), l = { eye: O, axis: X, half: .1, magnitude: 20 }; f.add(entries([{ at: [100, 0, 0], m: 17.5, id: 1 }, { at: [100, 1, 0], m: 12, id: 2 }, { at: [0, 100, 0], m: 16, id: 3 }]), O);
  expect(f.lightNmgy(l, 14)).toBe(0); t = 1e4; expect(f.lightNmgy(l, 14)).toBeCloseTo(100, 6); expect(f.lightNmgy(l, 11)).toBeCloseTo(100 + 10 ** 4.2, 2);
});
it('makes room among those no view has, and forgets the answers that had them', () => {
  const f = new Found(FROM, () => 0, 100), many = (from: number, axis: 1 | -1) => entries(Array.from({ length: 80 }, (_, i) => ({ at: [axis * (50 + i), 0, 0] as Vec3, m: 15 + i / 80, id: from + i })));
  f.add(many(0, 1), O); f.answered({ eye: O, axis: X, half: .1, magnitude: 16 }); f.add(many(100, -1), O); f.answered({ eye: O, axis: [-1, 0, 0], half: .1, magnitude: 16 });
  f.trim([{ eye: O, axis: X, half: .2 }]);
  expect(f.size).toBe(80); expect([...f.values()].every(s => s.at[0] > 0)).toBe(true); expect(f.depth(O, X, .05)).toBe(16); expect(f.depth(O, [-1, 0, 0], .05)).toBe(-Infinity);
});
it('goes as deep as a pixel can show, evenly with the lens, and no deeper than the light allows', () => {
  let before = Infinity; for (let w = 1e-7; w < 2e-3; w *= 1.05) { const m = goalDepth(w, 1512 * 945, 40, 65536); expect(m).toBeLessThanOrEqual(before + 1e-9); if (before < Infinity) expect(before - m).toBeLessThan(.4); before = m; }
  expect(goalDepth(1e-8, 1e6, 40, 65536)).toBe(MOST_DEPTH); expect(goalDepth(2e-3, 1e6, 40, 65536)).toBeGreaterThanOrEqual(LEAST_DEPTH); expect(goalDepth(1e-8, 1e6, 22, 65536)).toBe(22);
});
it('holds the same galaxies, bit for bit, from two views of the catalogue that overlap', () => {
  const sky = openCatalogue(), at: Place = { cell: [96, 224, 96], offset: [0, 0, 0] }, ask = (axis: Vec3) => [...sky.stream({ ...NOW, s: 1, origin: at, apex: at, axis, cosHalf: Math.cos(.12), chi: [0, 60], cut: { magnitude: 14.5 } })];
  const a = new Found(at, () => 0), b = new Found(at, () => 0); ask([1, .2, .1]).forEach(e => a.add(e, O)); ask([1, .26, .1]).forEach(e => b.add(e, O));
  const both = [...a.values()].filter(s => b.get(s.key)); expect(both.length).toBeGreaterThan(0); for (const s of both) expect(b.get(s.key)).toEqual({ ...s, row: b.get(s.key)!.row });
}, 120000);
