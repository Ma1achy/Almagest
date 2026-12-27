import { expect, it } from 'vitest';
import { aboutPlace, woodMesh } from '../../../src/makers/ground/core';
import { WHAT, beechWood, item, lots } from '../../../src/kinds/beech-wood/index';
import { inPixels, wanted } from '../../../src/engine/choose';
import { MOST_CORNERS, PART_CORNERS } from '../../../src/engine/surface/draws';
import { posed } from './pose';

const all = lots(), of = (w: string) => all.filter(l => l.what === w), place = (l: (typeof all)[number]) => ({ frame: 'g', offset: [...l.foot] as [number, number, number], turn: [0, 0, Math.sin(l.turn / 2), Math.cos(l.turn / 2)] as const });
it('draws at each level what stays inside its bounds', () => {
  for (const w of WHAT) {
    const l = of(w)[Math.min(3, of(w).length - 1)]!, t = item(0, l, place(l)), reach = beechWood.reachM(t as never);
    for (const level of [0, 1, 2, 3]) {
      const eye: [number, number, number] = [0, -l.reachM * 3, 1];
      posed(beechWood, { ...t, groups: undefined } as never, level, 1, 1e9, 0, 0n, eye).forEach(c => { for (const q of c) expect(Math.hypot(...q.p), `${w}, level ${level}`).toBeLessThan(reach * 1.05 + 0.1); });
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
