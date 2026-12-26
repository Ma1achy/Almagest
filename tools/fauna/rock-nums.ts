// Numbers for the makers of the rock world (src/makers/alien/old/rock-world/core): the air at each depth, and plans of blocks. node tools/fauna/run.mjs tools/fauna/rock-nums.ts
import { mkdirSync, writeFileSync } from 'node:fs'; import { dirname } from 'node:path';
import { loss } from '../../src/makers/alien/old/rock-world/air.ts'; import { HOME, airAt, pull } from '../../src/makers/alien/old/rock-world/world.ts'; import { lith, dead, line, type Lith } from '../../src/makers/alien/old/life-core/lith.ts';
/** Three pitches of the sound view, Hz. */
export const PITCH = [400, 3000, 20000] as const;
const home = { seed: HOME.seed, g: pull(HOME) / 9.81, air: 100, T: HOME.T - 273, wet: 0, wind: 0.2, star: HOME.teff, light: 0 }, out: string[] = [];
for (const [n, d] of [['plain', 0], ['slope', 2500], ['basin', 4500], ['deep', 9000]] as const) { const q = airAt(HOME, d); out.push([`air.${n}`, q.rho, q.sound, q.bend, q.swell, ...q.scatter, ...PITCH.map(f => 2 * loss(q, f)), ...PITCH, q.cp, q.p].join(' ')); }
// plans 0..15 blocks for the ground: some never lived, some did, some do. 16.. people of four lines, by age.
const all: Lith[] = []; for (let i = 0; i < 16; i++) { const b = lith(home, i % 4, i, 90 + 60 * i); all.push(i % 3 === 0 ? { ...b, plan: { ...b.plan, limbs: [], open: 0 } } : i % 3 === 1 ? dead(b, 900) : b); }
for (let i = 0; i < 16; i++) all.push(lith(home, i % 4, 100 + i, [620, 260, 980, 420, 150, 1400, 330, 760][i % 8]));
// 32.. pebble grazers: the same plan kept small, a line that stops growing at a hand's width
for (let i = 0; i < 6; i++) all.push(lith(home, 4 + i % 2, 200 + i, 9 + 5 * i));
for (const b of all) out.push('plan ' + line(b)); const to = process.argv[2] ?? 'src/makers/alien/old/rock-world/core/nums.txt'; mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, out.join('\n') + '\n');
