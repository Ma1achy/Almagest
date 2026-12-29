/** Grows the generator's sheets coarsely and writes src/fauna/cast/bred.ts: node tools/fauna/run.mjs tools/fauna/bred.ts [world ...]. What is known is kept; it stops by itself after eight minutes. */
import { writeFileSync } from 'node:fs';
import { type Bred, bred, bredKey } from '../../src/fauna/cast/cast';
import { BRED, BRED_VIEWS } from '../../src/fauna/cast/bred';
import { SPOTS } from '../../src/fauna/cast/spots';
import type { Size } from '../../src/fauna/cast/sizes';

const all: Record<string, Size> = { ...BRED }, views: Record<string, unknown> = { ...BRED_VIEWS }, t0 = Date.now(), words = process.argv.slice(2), r = (v: number) => Math.round(v * 1e4) / 1e4;
const plants: Bred[] = ['lyre', 'sel', 'vesper'].flatMap(world => Array.from({ length: 64 }, (_, i) => ({ world, seed: i + 1, plant: true as const })));
const sheets: Bred[] = ['lyre', 'sel', 'vesper'].flatMap(world => Array.from({ length: 64 }, (_, i) => ({ world, seed: i + 1 }))), spots: Bred[] = Object.values(SPOTS).flatMap(a => ['0', '1', '2', 'soil', 'leaves'].map(part => { const { film, ...b } = a; return { ...b, part, ...film && part < 'a' && { film } }; }));
for (const a of words[0] === 'spots' ? spots : words[0] === 'plants' ? plants : words.length ? sheets.filter(a => words.includes(a.world)) : [...spots, ...plants, ...sheets]) {
  const key = bredKey(a); if (all[key] || Date.now() - t0 > 480e3) continue;
  try {
    const { scene, mass, seen, film } = bred(a, { fine: a.plant ? 1 : a.scene ? 2 : 3 }), lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; let n = 0, nt = 0; const sum = [0, 0, 0];
    scene.mesh.forEach((m, q) => { nt += m.nt; for (let i = 0; i < m.nv; i++) for (let k = 0; k < 3; k++) { const v = m.p.a[3 * i + k]!; lo[k] = Math.min(lo[k]!, v); hi[k] = Math.max(hi[k]!, v); if (!q) { sum[k]! += m.c.a[3 * i + k]! * scene.mat[q]!.refl[k]!; n++; } } });
    // On film its room is that of all its way, by its first bone, and of what its legs reach beside it.
    if (film) { const long = Math.max(...hi.map((v, k) => v - lo[k]!)), end = 12 * film.bones * (film.frames - 1); for (let k = 0; k < 3; k++) { const d = film.at[end + k]! - film.at[k]!; lo[k]! += Math.min(0, d) - 0.1 * long; hi[k]! += Math.max(0, d) + 0.1 * long; } }
    const pad = 0.03 * Math.max(...hi.map((v, k) => v - lo[k]!)), still = a.plant || a.part === 'soil' || a.part === 'leaves';
    all[key] = { lo: lo.map(v => r(v - pad)) as never, hi: hi.map(v => r(v + pad)) as never, px: 1, triangles: still ? nt : (a.scene ? 4 : 9) * nt, mean: sum.map(v => r(3 * v / n)) as never, kg: Math.round(mass * 1e4) / 1e4 };
    if (seen && a.part === '0') views[key] = seen.map(v => v.map(r));
  } catch (e) { console.log(key, String(e).slice(0, 200)); }
  writeFileSync('src/fauna/cast/bred.ts', `import type { Size } from './sizes';\n/** The animals of the creature generator's sheets, seeds 1 to 64 of three worlds, and the parts of its places (spots.ts): as sizes.ts. Made by tools/fauna/bred.ts. */\nexport const BRED: Readonly<Record<string, Size>> = ${JSON.stringify(all).replaceAll('},', '},\n  ')};\n/** Cameras of the places: from and to. */\nexport const BRED_VIEWS: Readonly<Record<string, readonly [readonly number[], readonly number[]]>> = ${JSON.stringify(views)};\n`);
}
console.log(Object.keys(all).length);
