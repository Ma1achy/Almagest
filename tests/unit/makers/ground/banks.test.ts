import { expect, it } from 'vitest';
import { grownAt } from '../../../../src/makers/flora/sites/all';
import { hasBank } from '../../../../src/makers/flora/sites/bank';
import { MAKERS, aboutPlace, bankAt, isRiver } from '../../../../src/makers/ground/core';

/** The nearest place with turf well over the water, looked for ring by ring. */
function ashore(m: Parameters<typeof bankAt>[0], ex: number, ey: number): [number, number] {
  for (let r = 0; r < 200; r += 2) { const at = Array.from({ length: r ? 32 : 1 }, (_, i) => [ex + r * Math.cos(i * Math.PI / 16), ey + r * Math.sin(i * Math.PI / 16)] as [number, number]), b = bankAt(m, at.flat()), k = at.findIndex((_, i) => b[3 * i + 1]! > 0.6 && b[3 * i + 2]! > 0.4); if (k >= 0) return at[k]!; }
  throw Error(`${m} has no bank`);
}
/** The plants of the banks of cloud/rivers-lakes (src/makers/flora/sites/bank.ts). */
it('grows trees on turf and reeds in the shallows, and nothing under deep water', () => {
  for (const m of MAKERS.filter(m => isRiver(m) && hasBank(m))) {
    const p = grownAt(m)!, [ex, ey] = aboutPlace(m).eye, box = (r: number) => [x - r, y - r, x + r, y + r] as const, /* Three of the old cameras hang over the middle of the planet's river: the bank is asked where it is nearest. */ [x, y] = m.startsWith('river planet') ? ashore(m, ex, ey) : [ex, ey], over = (at: readonly { x: number; y: number }[]) => bankAt(m, at.flatMap(s => [s.x, s.y])), trees = [...p.trees(...box(60))], stand = over(trees), count: Record<string, number> = {};
    trees.forEach((t, i) => { expect(stand[3 * i + 2]!, `${m}: a tree in the water`).toBeGreaterThan(m === 'river flood' ? -2.2 : -0.3); expect(Math.hypot(t.x - ex, t.y - ey)).toBeGreaterThan(7); expect(Math.abs(t.z - stand[3 * i]!), m).toBeLessThan(0.3); });
    let wet = 0, all = 0; for (const [q, id] of p.herbs.entries()) { const s = [...p.plants(q, 0, ...box(8))], o = over(s); s.forEach((_, i) => { all++; if (o[3 * i + 2]! < -0.02) wet++; if (m !== 'river flood') expect(o[3 * i + 2]!, `${m}: ${id}`).toBeGreaterThan(-0.6); }); count[id] = (count[id] ?? 0) + s.length; }
    const logs = [...p.logs(...box(35))]; console.log(m, trees.length, 'trees,', all, 'small plants,', wet, 'of them in water;', logs.length, 'logs;', Object.entries(count).filter(x => x[1]).map(x => x.join(' ')).join(', '));
    expect(trees.length, m).toBeGreaterThan(5); if (m !== 'river flood') expect(all, m).toBeGreaterThan(20);
  }
}, 600000);
it('is the same bank whoever asks, box by box', () => {
  const p = grownAt('river gravel')!, [x, y] = aboutPlace('river gravel').eye, name = (s: { x: number; y: number }) => `${s.x.toFixed(4)},${s.y.toFixed(4)}`, whole = [...p.plants(0, 0, x - 6, y - 6, x + 6, y + 6)].map(name).sort(), halves = [...p.plants(0, 0, x - 6, y - 6, x, y + 6), ...p.plants(0, 0, x, y - 6, x + 6, y + 6)].map(name).sort();
  expect(whole.length).toBeGreaterThan(0); expect(halves).toEqual(whole); expect(grownAt('falls plunge')).toBeNull();
}, 120000);
