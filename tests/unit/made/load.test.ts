/** What a scene asks of the pool and of the picture at 1890 pixels of height, by the engine's own choice of levels: MADE_LOAD='coast|city' npx vitest run tests/unit/made/load.test.ts */
import { it } from 'vitest';
import { madeThing } from '../../../src/kinds/made-thing/index';
import { madeScene } from '../../../src/makers/made/scenes';
import { HEAD } from '../../../src/engine/surface/head';
import { layoutsOf } from '../../../src/engine/compose';

it.runIf(process.env.MADE_LOAD)('says', () => { for (const name of process.env.MADE_LOAD!.split('|')) {
  const s = madeScene(name), items = s.items, eye = s.eye, d = s.to.map((x, i) => x - eye[i]!), l = Math.hypot(...d), focal = 945 / Math.tan(s.fovDeg * Math.PI / 360), had = new Map<string, number>(), cos = Math.cos(1.2 * s.fovDeg * 16 / 9 / 2 * Math.PI / 180);
  let corners = 0, words = 0, groups = 0, pieces = 0; const by = new Map<number, number>(), { row, piece } = layoutsOf(madeThing);
  for (const it of items) { let seen = false; for (const g of it.groups!) {
    const v = g.at.map((x, i) => x - eye[i]!), r = Math.hypot(...v), far = Math.max(r - g.reachM, 0.02); groups++;
    if (r > g.reachM && Math.acos(Math.min(1, v.reduce((a, x, i) => a + x * d[i]!, 0) / l / r)) > Math.acos(cos) + Math.asin(Math.min(1, g.reachM / r)) || g.reachM / far * focal < 0.4) continue;
    seen = true; const off = far / focal; let k = madeThing.levels.findIndex(x => x.error(it.data).lengthM <= off); if (k < 0) k = madeThing.levels.length - 1;
    const key = `${it.data.run.shape}|${it.data.run.from}|${k}`; let n = had.get(key); if (n === undefined) { n = k ? madeThing.jobs![`cut${k}`]!.run(madeThing.jobs![`cut${k}`]!.of!(it.data)).index.length : 36; had.set(key, n); if (k) words += n / 3 * 22; }
    corners += n * g.count; by.set(k, (by.get(k) ?? 0) + n * g.count);
  } if (seen) { words += HEAD.words + row.words + it.pieces!.length * piece.words; pieces += it.pieces!.length; } }
  console.log('LOG', name, `${items.length} items, ${groups} groups, ${pieces} pieces; ${(corners / 1e6).toFixed(1)} million corners, ${(words * 4 / 2 ** 20).toFixed(0)} MB;`, [...by].sort((a, b) => a[0] - b[0]).map(([k, n]) => `level ${k}: ${(n / 1e6).toFixed(1)}`).join(', '));
} }, 3_000_000);
