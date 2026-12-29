// What stands across the mountain lake (src/kinds/shore-wood): the old maker's own trees in their places, inside their bounds at each level, and few enough for one picture at the old camera.
import { expect, it } from 'vitest';
import { aboutPlace, baseAt, groundAt, wallsOf } from '../../../src/ground/core';
import { BOUGHS, LEADER, lot, shoreWood, stands, type Stand } from '../../../src/kinds/shore-wood/index';
import { inPixels, wanted } from '../../../src/engine/choose';
import { MOST_CORNERS, PART_CORNERS } from '../../../src/engine/surface/draws';
import { posed } from '../engine/pose';

const all = [...stands().values()].flat(), of = (what: number) => all.filter(s => s.what === what);
it('is the old shore: as many of everything as its loops put down, on its ground, across its water', () => {
  expect([0, 1, 2, 3].map(w => of(w).length)).toEqual([85993, 28662, 2352, 170]); const a = aboutPlace('mountain lake'); expect(a.water).toBe(0); expect(a.eye[2]).toBeCloseTo(2.7453, 3); expect(wallsOf('mountain lake')).toHaveLength(3);
  for (const s of of(0).filter((_, i) => i % 900 === 0)) { expect(baseAt('mountain lake', s.at.slice(0, 2))[0]! - s.at[2]).toBeGreaterThan(-60); expect(s.at[1]).toBeGreaterThan(600); }
  expect(baseAt('mountain lake', [0, 100])[0]).toBeLessThan(-20); expect(groundAt('mountain lake', [0, 0], .05)[0]).toBeGreaterThan(.8);
});
const near = (s: Stand, r = 40): Stand[] => all.filter(q => Math.min(q.what, 2) === Math.min(s.what, 2) && Math.hypot(q.at[0] - s.at[0], q.at[1] - s.at[1]) < r).slice(0, 6).map(q => ({ ...q, at: [q.at[0] - s.at[0], q.at[1] - s.at[1], q.at[2] - s.at[2]] as Stand['at'] })), place = { frame: 'g', offset: [0, 0, 0] as [number, number, number], turn: [0, 0, 0, 1] as const };
it('draws at each level what stays inside its bounds, and trees as tall as they are', () => {
  for (const s of [of(0)[500]!, of(1)[90]!, of(2)[7]!, of(3)[3]!]) { const t = { ...lot(0, place as never, near(s)), groups: undefined }; for (const level of [0, 1, 2, 3]) {
    const seen = posed(shoreWood, t as never, level, 1, 4e4, 0, 0n, [0, -700, 1.6]); let high = -1e9, low = 1e9, foot = 0; for (const c of seen) for (const q of c) { expect(Math.hypot(...q.p)).toBeLessThan(t.data.reachM + .1); if (q.p[2]! > high) high = q.p[2]!; low = Math.min(low, q.p[2]!); foot++; }
    expect(foot).toBeGreaterThan(20); if (s.what < 2) { const top = Math.max(...t.pieces!.map(q => (q as Stand).at[2] + (q as Stand).tall)); expect(Math.abs(high - top)).toBeLessThan(.12 * t.data.tallM); }
  } }
}, 200000);
it('fits into one picture at the old camera', () => {
  // On flat ground: the hills hide none.
  const focal = 1600 * 35 / 36, cells = new Map<string, Stand[]>(); for (const s of all) { const k = `${Math.floor(s.at[0] / 240)},${Math.floor(s.at[1] / 240)},${Math.min(s.what, 2)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(s); }
  let things = 0, sum = 0; const at = [0, 0, 0, 0];
  for (const list of cells.values()) { const mid = [0, 1].map(c => list.reduce((a, s) => a + s.at[c]!, 0) / list.length), r = Math.max(...list.map(s => Math.hypot(s.at[0] - mid[0]!, s.at[1] - mid[1]!))) + 15; if (Math.abs(mid[0]!) > .515 * (mid[1]! + r) + r) continue;
    const t = lot(0, place as never, list.map(s => ({ ...s, at: [s.at[0] - mid[0]!, s.at[1] - mid[1]!, 0] as Stand['at'] }))), parts = t.groups!; things++; expect(parts.reduce((a, g) => a + g.count, 0)).toBe(list.length);
    for (const g of parts) { const level = wanted(shoreWood.levels as never, t.data, inPixels(Math.max(1, Math.hypot(mid[0]! + g.at[0], mid[1]! + g.at[1]) - g.reachM), focal, 1)), n = g.count * (level ? LEADER + 6 * BOUGHS[level]! : 24); expect(n).toBeLessThan(PART_CORNERS); at[level]! += g.count; sum += n; } }
  console.log(things, 'lots,', at.join(' '), 'things at levels 0 to 3,', (sum / 1e6).toFixed(1), 'M corners'); expect(things).toBeLessThan(2000); expect(sum).toBeLessThan(MOST_CORNERS);
});
