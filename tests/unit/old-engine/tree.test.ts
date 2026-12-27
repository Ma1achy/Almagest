import { expect, it } from 'vitest';
import { STANDS, crown, formOf, leaves, timber } from '../../../src/kinds/tree/form';
import { handOverM, tree } from '../../../src/kinds/tree/index';
import { inPixels, wanted } from '../../../src/engine/choose';
import { MOST_CORNERS } from '../../../src/engine/surface/draws';

const keys = STANDS.map((_, stand) => ({ species: 'oak', stand, g: 10 }) as const);

it('a closed wood is drawn whole: no tree need be left out', () => {
  // Corners of a picture 60 degrees wide with a tree on every 13 m of a level plain, by the kind's own levels; leaves of near trees by bunches.
  const focal = 1700, tallM = 20, key = keys[1]!, f = formOf(key), made = [0, 1, 2, 3, 4, 5, 6, 7].map(l => ({ wood: l ? timber(key, l).index.length : 24, leaf: l === 0 ? 240 : l < 4 ? crown(key, l).index.length : leaves(key, l).index.length })); let sum = 0, trees = 0; const by = new Array(8).fill(0);
  for (let x = -455; x <= 455; x += 13) for (let y = 6; y <= 455; y += 13) { if (Math.hypot(x, y) > 450 || Math.abs(x) > y * .577 + 8) continue; trees++;
    // Farther off it is far wood, with some 200 blades.
    if (Math.hypot(x, y) > handOverM(tallM)) { sum += 1212; by[0] += 1212; continue; }
    const whole = wanted(tree.levels, { tallM }, inPixels(Math.max(.02, Math.hypot(x, y) - f.reachM), focal, 1)); if (whole < 4) { const n = made[whole]!.wood + made[whole]!.leaf; sum += n; by[whole] += n; continue; } sum += made[Math.min(whole, 6)]!.wood; for (const b of f.bunches) { const l = Math.max(4, wanted(tree.levels, { tallM }, inPixels(Math.max(.02, Math.hypot(x + b.at[0], y + b.at[1], b.at[2] - 1.7) - b.reachM), focal, 1))); sum += made[l]!.leaf; by[l] += made[l]!.leaf; } }
  console.log(`${trees} trees in the picture, ${(sum / 1e6).toFixed(1)} million corners; by level, far to near, in millions: ${by.map(x => (x / 1e6).toFixed(2)).join(' ')}`); expect(sum).toBeLessThan(.7 * MOST_CORNERS);
}, 60000);
