// How far haloes stray outside the boxes the tile above foretold: sets STRAY in src/universe/catalogue/hosts.ts.
// Bundle with esbuild and run as: node stray.mjs PART
import { SUBS, STRAY } from '../../../src/universe/catalogue/hosts';
import { openCatalogue } from '../../../src/universe/catalogue';
import type { Vec3 } from '../../../src/universe/interface';
const part = Number(process.argv[2]), s = openCatalogue({ hostRoom: 300e6 }), worst: Record<number, number[]> = {}, tiles: Record<number, number> = {};
let n = 0;
const go = (level: number, c: Vec3, deepest: number) => {
  const t = s.hosts(level, c);
  if (level === deepest) return;
  for (let o = 0; o < 8; o++) {
    const kid: Vec3 = [2 * c[0] + (o >> 2 & 1), 2 * c[1] + (o >> 1 & 1), 2 * c[2] + (o & 1)], k = s.hosts(level + 1, kid), over = worst[level + 1] ??= [], stray = level + 1 <= 9 ? STRAY.peaks : STRAY.law;
    tiles[level + 1] = (tiles[level + 1] ?? 0) + 1;
    for (let i = 0; i < k.count; i++, n++) {
      let best = Infinity;
      for (let q = 0; q < SUBS; q++) { let d = 0; for (let a = 0; a < 3; a++) { const x = k.corner[a]! + k.at[3 * i + a]!, b = 6 * (o * SUBS + q) + a; d = Math.max(d, t.below![b]! + stray - x, x - (t.below![b + 3]! - stray)); } best = Math.min(best, d); }
      over.push(best);
    }
    go(level + 1, kid, deepest);
  }
};
const at = ([[0, 0, 0], [3, -5, 2], [-6, 1, 7], [9, 4, -8]] as Vec3[])[part]!;
go(7, at, 9);
go(9, at.map(v => v * 4 + 1) as Vec3, 12);
for (const [l, v] of Object.entries(worst)) { v.sort((a, b) => b - a); console.log(part, 'level', l, 'tiles', tiles[+l], 'haloes', v.length, 'furthest', v.slice(0, 3).map(x => x.toFixed(2)).join(' '), '1 in 1000', v[Math.floor(v.length / 1000)]!.toFixed(2)); }
