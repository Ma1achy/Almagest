import { expect, it } from 'vitest';
import { HOLM, body, isles, thickest } from '../../../src/ground/isles/isles';
import { boxesOf, colourAt, floatingIsle, mesh } from '../../../src/kinds/floating-isle/index';
import { scenes } from '../../../src/kinds/floating-isle/scenes';

const all = isles(HOLM, -6000, -6000, 6000, 6000, 8), large = all[0]!, small = all.find(i => i.R < 30)!;
it('hangs the old maker\'s pieces, and none where a world does not ask for them or has no field', () => {
  expect(all.length).toBe(114); expect([large.R, large.T, large.c[2]].map(Math.round)).toEqual([629, 686, 763]); expect(large.T).toBeLessThanOrEqual(thickest(HOLM));
  expect(isles({ ...HOLM, imaginedLand: false }, -6000, -6000, 6000, 6000)).toEqual([]); expect(isles({ ...HOLM, field: 0 }, -6000, -6000, 6000, 6000)).toEqual([]);
  expect(floatingIsle.place).toBeUndefined();
});
it('its boxes hold the whole skin, meet with no gap, and lie within their reach', () => {
  for (const i of [large, small]) {
    const boxes = boxesOf(i), made = boxes.map(b => mesh(b, 8)); expect(boxes.length).toBeGreaterThan(i === large ? 10 : 0);
    // Every edge between two triangles is shared once the boxes are laid together; points by their place on the ground's axes.
    const edges = new Map<string, number>(), seen = new Set<string>(); let worst = 0;
    made.forEach((m, k) => {
      const f = new Float32Array(m.words.buffer), at = (v: number) => [0, 1, 2].map(c => f[5 * v + c]!), b = boxes[k]!, name = (v: number) => at(v).map((x, c) => Math.round((x + b.mid[c]!) / (b.sideM * 2e-4))).join();
      for (let v = 0; v < m.words.length / 5; v++) worst = Math.max(worst, Math.hypot(...at(v)) / b.reachM);
      for (let t = 0; t < m.index!.length; t += 3) { const n = [0, 1, 2].map(c => name(m.index![t + c]!)), id = [...n].sort().join('|'); if (seen.has(id) || new Set(n).size < 3) continue; seen.add(id); for (const [p, q] of [[0, 1], [1, 2], [2, 0]] as const) { const e = [n[p]!, n[q]!].sort().join('|'); edges.set(e, (edges.get(e) ?? 0) + 1); } }
    });
    const open = [...edges.values()].filter(n => n < 2).length; console.log('R', Math.round(i.R), 'boxes', boxes.length, 'triangles', seen.size, 'open edges', open, 'of', edges.size, 'reach', worst.toFixed(2));
    expect(open / edges.size).toBeLessThan(0.01); expect(worst).toBeLessThanOrEqual(1);
  }
}, 60000);
it('is turf where its upper side is level, and rock below', () => {
  for (const i of [large, small]) {
    const B = body(i), mean = (pick: (x: number, y: number) => [number, number]) => { let n = 0; const sum = [0, 0, 0]; for (let k = 0; k < 900; k++) { const x = ((k * 0.618) % 1 - 0.5) * 1.4 * i.R, y = ((k * 0.7549) % 1 - 0.5) * 1.4 * i.R; if (Math.hypot(x, y) > 0.75 * B.rim(Math.atan2(y, x))) continue; const [z, up] = pick(x, y); colourAt(i, B, [x, y, z], up, 1).forEach((c, q) => { sum[q]! += c; }); n++; } return sum.map(x => x / n); };
    const above = mean((x, y) => [B.top(x, y), 0.95]), below = mean(() => [-0.5 * i.T, -0.3]); console.log('above', above.map(x => x.toFixed(3)).join(), 'below', below.map(x => x.toFixed(3)).join());
    expect(above[1]! / above[2]!).toBeGreaterThan(2); expect(below[0]!).toBeGreaterThan(below[2]!); expect(Math.max(...below)).toBeLessThan(0.25);
  }
});
it('the scene holds the large torn piece of the old picture and what floats round it', () => { const t = performance.now(), items = scenes[0]!.items; console.log(items.length, 'boxes in', Math.round(performance.now() - t), 'ms'); expect(items.length).toBeGreaterThan(40); });
