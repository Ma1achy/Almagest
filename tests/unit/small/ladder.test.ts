import { describe, expect, it } from 'vitest';
import { LADDERS, aimAt, fieldOf, keyPage, restPage, stepOf, weights } from '../../../src/kinds/small/ladder';
import { MOLECULE, PLASTID } from '../../../src/kinds/small/leaf';
import { windowOf } from '../../../src/kinds/small/pages';
import { poseAt, wayIn, wayOff } from '../../../src/kinds/small/way';
import { sheetView } from '../../../src/engine/body/small';
import { u01 } from '../../../src/kinds/small/noise';
import { KILN_AT, ROD, SODIUM, WATER, type ThingId } from '../../../src/kinds/small/ladder';
import { pores, stand } from '../../../src/kinds/small/hide';
import { leafTurn, oil, sliceAt } from '../../../src/kinds/small/kiln';
import { cut } from '../../../src/kinds/small/brine';
import { DIATOM, LODGER, VALVE } from '../../../src/kinds/small/sea';

const half = Math.tan(27.5 * Math.PI / 180), view = (id: ThingId, field: number, off: readonly [number, number] = [0, 0], tall = 0.75) => { const l = LADDERS[id], p = poseAt(l, field, half, off); return sheetView(p.at, p.rows, half, half * tall, l)!; };
/** The old ladder's widths, m, and the maker's own window there: its width, its middle at 0. */
const OLD = [['against', 0.115, 115000], ['against', 0.0115, 11500], ['dic', 900e-6, 900], ['dic', 150e-6, 150], ['glow', 34e-6, 34], ['plastid', 6.4e-6, 6.4], ['plastid', 1e-6, 1], ['frozen', 150e-9, 150], ['membrane', 85e-9, 85], ['metal', 6.6e-10, 6.6], ['metal', 17e-15, 17e-5]] as const;
describe('the way inward', () => {
  it('has the makers\' own addresses in it', () => {
    const l = LADDERS.leaf, s = l.stages.find(s => s.id === 'plastid')!, m = MOLECULE(), aim = aimAt(l, m.field * 1e-10);
    expect(Math.abs(s.turn - PLASTID.turn)).toBeLessThan(1e-12);
    const w = windowOf({ thing: 'leaf', stage: 'metal', x: aim.x, y: aim.y, turn: s.turn, field: m.field * 1e-10, w: 4, h: 3 });
    expect(Math.abs(w.cx - m.x) + Math.abs(w.cy - m.y)).toBeLessThan(1e-6);
    // The chloroplast lies in the guard cell's picture where that maker puts it.
    const q = windowOf({ thing: 'leaf', stage: 'glow', x: aimAt(l, 6.4e-6).x, y: aimAt(l, 6.4e-6).y, turn: 0, field: 1e-5, w: 4, h: 3 });
    expect(Math.hypot(q.cx - PLASTID.x, q.cy - PLASTID.y)).toBeLessThan(1e-6);
    const at = [(u01(7, ROD.i, 1) - 0.5) * 1500, (u01(7, ROD.i, 2) - 0.5) * 1000]; expect(Math.hypot(at[0]! - ROD.x, at[1]! - ROD.y)).toBeLessThan(1e-9);
    expect(Math.sin(6.28 * u01(7, ROD.i, 3) - ROD.turn)).toBeCloseTo(0, 9);
  });
  it('asks at rest for the old picture itself, at each of its widths', () => {
    for (const [id, field, own] of OLD) {
      const v = view('leaf', field), l = LADDERS.leaf, i = l.stages.findIndex(s => s.id === id), w = windowOf(restPage(l, l.stages[i]!, v.look, 640, 3e6));
      expect(weights(l, field)[i], id).toBeGreaterThan(0.999); expect([w.w, w.h], id).toEqual([640, 480]);
      expect(Math.abs(w.field / own - 1), id).toBeLessThan(1e-6); expect(Math.hypot(w.cx, w.cy) / own, id).toBeLessThan(1e-4);
    }
    const p = view('pond', 1.5e-3, [0, 0], 2 / 3), w = windowOf(restPage(LADDERS.pond, LADDERS.pond.stages[0]!, p.look, 1200, 3e6)); expect([w.w, w.h]).toEqual([1200, 800]); expect(Math.abs(w.field - 1500)).toBeLessThan(1e-3); expect(Math.hypot(w.cx, w.cy)).toBeLessThan(0.1);
  });
  it('never jumps: shares, middles and pages change by little from view to view', () => {
    for (const id of ['leaf', 'pond', 'sand', 'sea', 'kiln', 'smoke'] as const) {
      const l = LADDERS[id]; let last = weights(l, 0.2), a = aimAt(l, 0.2);
      for (let f = 0.2; f > l.least; f /= 1.02) {
        const w = weights(l, f), b = aimAt(l, f), v = view(id, f); expect(w.reduce((p, q) => p + q, 0)).toBeCloseTo(1, 12);
        w.forEach((x, i) => expect(Math.abs(x - last[i]!)).toBeLessThan(0.08)); expect(Math.hypot(b.x - a.x, b.y - a.y) / f).toBeLessThan(0.08); expect(Math.abs(b.turn - a.turn)).toBeLessThan(0.05);
        l.stages.forEach((s, i) => { if (s.live || w[i]! < 0.004) return; const { k, on } = stepOf(l, s, v.look); if (k) { const P = keyPage(l, s, k, v.look); expect(P.field).toBeGreaterThanOrEqual(f * 0.999); expect(P.field / f, `${s.id} ${f}`).toBeLessThan(3); } expect(on).toBeGreaterThanOrEqual(0); });
        last = w; a = b;
      }
    }
  });
  it('holds a pixel in its place at every width, also for an eye that stands aslant', () => {
    for (const field of [1e-2, 1e-6, 1e-10, 1e-14]) {
      const p = poseAt(LADDERS.leaf, field, half), t = 0.4, tip = (v: readonly number[]) => [v[0]! * Math.cos(t) + v[2]! * Math.sin(t), v[1]!, v[2]! * Math.cos(t) - v[0]! * Math.sin(t)] as [number, number, number], a = aimAt(LADDERS.leaf, field), rel = tip([p.at[0] - a.x, p.at[1] - a.y, p.at[2]]);
      const v = sheetView([rel[0] + a.x, rel[1] + a.y, rel[2]], [tip(p.rows[0]), tip(p.rows[1]), tip(p.rows[2])], half, half * 0.75, LADDERS.leaf)!, f = Math.fround;
      for (const [x, y] of [[0.3, 0.2], [-0.5, 0.37], [0.51, -0.38]]) {
        // In single precision, as the shader has it, against the plain way in double.
        const z = f(f(v.plane[0]) + f(f(v.plane[1]) * f(x!)) + f(f(v.plane[2]) * f(y!))), u = f(f(f(v.move[0]) * f(x!) + f(v.move[2]) * f(y!)) / z);
        const D = [0, 1, 2].map(i => tip(p.rows[0])[i]! * x! + tip(p.rows[1])[i]! * y! - tip(p.rows[2])[i]!), k = -rel[2] / D[2]!, true_ = (rel[0] + k * D[0]!) / v.look.field;
        expect(Math.abs(u - true_) * 3024).toBeLessThan(0.01);
      }
    }
  });
  it('flies from outside a galaxy to a nucleus, always nearer, with the middle in the middle', () => {
    const from = { at: [3e20, -5e20, 4e20] as [number, number, number], rows: [[1, 0, 0], [0, -1, 0], [0, 0, 1]] as [[number, number, number], [number, number, number], [number, number, number]] }, w = wayIn(from, 'leaf', 1.7e-14, half); let last = Infinity;
    for (let u = 0; u <= 1; u += 0.002) { const p = w.at(u), d = p.at[2]; if (u > 0.6) expect(d).toBeGreaterThan(0); expect(p.rows[0][0] * (p.rows[1][1] * p.rows[2][2] - p.rows[1][2] * p.rows[2][1]) - p.rows[0][1] * (p.rows[1][0] * p.rows[2][2] - p.rows[1][2] * p.rows[2][0]) + p.rows[0][2] * (p.rows[1][0] * p.rows[2][1] - p.rows[1][1] * p.rows[2][0])).toBeCloseTo(-1, 9); const far = Math.hypot(...p.at); expect(far).toBeLessThan(last * 1.0001); last = far; for (const r of p.rows) expect(Math.hypot(...r)).toBeCloseTo(1, 9); }
    expect(w.at(1).at[2] / wayOff(1.7e-14, half)).toBeCloseTo(1, 9); expect(w.seconds).toBeGreaterThan(30); expect(fieldOf(LADDERS.leaf, 2)).toBeCloseTo(0.115, 12);
  });
});
it('lays the ten pictures of the sea over one another by what they share', () => {
  const l = LADDERS.sea, on = (id: string, x: number, y: number) => { const s = l.stages.find(s => s.id === id)!, c = Math.cos(s.turn), n = Math.sin(s.turn), p = (x - s.at[0]) * s.unit, q = (y - s.at[1]) * s.unit; return [p * c - q * n, p * n + q * c] as const; }, same = (a: readonly number[], b: readonly number[], within: number) => expect(Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!)).toBeLessThan(within);
  // Copepod, diatom, bacterium and virus.
  same(on('sunlit', 0, 0), on('grazer', 60, -30), 1e-9); same(on('grazer', ...DIATOM), on('box', 0, 0), 1e-9); same(on('box', 0, 0), on('glass', ...VALVE), 1e-9); same(on('glass', LODGER[0], LODGER[1]), on('ice', -40 + 20 * Math.sin(0.5), -30 - 20 * Math.cos(0.5)), 1e-12); same(on('ice', 395, 60), on('stain', 8 * Math.sin(0.25), 8 * Math.cos(0.25)), 1e-13);
  const old: [string, number, number][] = [['sunlit', 0.11, 110000], ['grazer', 3.1e-3, 3100], ['pasture', 640e-6, 640], ['box', 150e-6, 150], ['glass', 26e-6, 26], ['glass', 3.6e-6, 3.6], ['ice', 1.25e-6, 1250], ['stain', 150e-9, 150]];
  for (const [id, field, own] of old) { const v = view('sea', field), i = l.stages.findIndex(s => s.id === id), w = windowOf(restPage(l, l.stages[i]!, v.look, 640, 3e6)); expect(weights(l, field)[i], id).toBeGreaterThan(0.99); expect(Math.abs(w.field / own - 1), id).toBeLessThan(1e-4); expect(Math.hypot(w.cx, w.cy) / own, id).toBeLessThan(1e-4); }
});
it('ends where the water puts its hydrogen', () => { const c = cut(); [0, 1].forEach(i => { expect(c.salt[i]).toBeCloseTo(SODIUM[i]!, 4); expect(c.mid[i]).toBeCloseTo(WATER[i]!, 4); }); const l = LADDERS.sea; for (const [f, m] of [[1.4e-9, SODIUM], [4.2e-10, WATER]] as const) { const a = aimAt(l, f), w = windowOf({ thing: 'sea', stage: 'water', ...a, field: f, w: 4, h: 3 }); expect(w.cx).toBeCloseTo(m[0], 4); expect(w.cy).toBeCloseTo(m[1], 4); } }, 120000);
it('stands before the Kiln where the old eye stood, and goes on where the makers have it', () => {
  const s = stand(), near = (a: number, b: number) => expect(a).toBeCloseTo(b, 6); near(KILN_AT.near, s.near.field); near(KILN_AT.far.field, s.far.field); near(KILN_AT.far.y, s.far.y); near(KILN_AT.far.lean, s.far.lean); expect(s.far.x).toBeCloseTo(0, 5); near(KILN_AT.leaves, leafTurn()); [0, 1].forEach(i => { near(KILN_AT.slice[i]!, sliceAt()[i]!); near(KILN_AT.oil[i]!, oil().mid[i]!); });
  // The eye of the widest picture, on the hide's own axes: 286 mm off the place 5 mm up the middle pore, tilted 57 degrees.
  const p = poseAt(LADDERS.kiln, KILN_AT.far.field * 1e-3, 1 / 5.2), at = p.at.map(x => x * 1e3), eye = [0, 1, 2].map(i => s.at[i]! + s.right[i]! * at[0]! + s.up[i]! * at[1]! + s.back[i]! * at[2]!), t = 57 * Math.PI / 180, back = [0.22 * Math.sin(t), -Math.sin(t), Math.cos(t)], l = Math.hypot(...back), foot = pores().find(q => q.middle)!.p;
  eye.forEach((x, i) => expect(x).toBeCloseTo(foot[i]! + (i === 2 ? 5 : 0) + back[i]! / l * 286, 3));
  const old: [string, number, number, number, number][] = [['smoke', 230e-6, 230, -14, 8], ['slice', 85e-6, 85, 0, 0], ['section', 13e-6, 13, 0, 0], ['section', 1.6e-6, 1.6, 0, 0], ['leaves', 60e-9, 60, 0, 0]], L = LADDERS.kiln;
  for (const [id, field, own, x, y] of old) { const v = view('kiln', field), i = L.stages.findIndex(q => q.id === id), w = windowOf(restPage(L, L.stages[i]!, v.look, 640, 3e6)); expect(weights(L, field)[i], id).toBeGreaterThan(0.9); expect(Math.abs(w.field / own - 1), id).toBeLessThan(1e-4); expect(Math.hypot(w.cx - x, w.cy - y) / own, id).toBeLessThan(1e-4); }
});
