/**
 * Reads off the old makers what they sowed in their lands, and writes it as plans for src/makers/life/alien/vegetation (lands.json): each place is made by its own maker (src/makers/life/alien/site-catalogue/index.ts), which is stopped where it would set
 * its plants out. Nothing of the old text is changed for it. `node tools/build/alien/lands.mjs [land]...`: without names all; with some, only those are read anew. A few minutes for all.
 */
import { build } from 'esbuild';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..'), out = join(root, 'src/makers/life/alien/vegetation/lands.json');
/** Which place of the old makers shows a land, and by which view. */
const PLACES = { limn: ['limn', 'eye'], vesper: ['vesper'], pane: ['pane'], dyad: ['dyad', 'eye'], lyre: ['lyre'], fungus: ['fungus', 'fungus'], floor: ['floor', 'floor-day'], tethra: ['tethra', 'eye'], umbra: ['umbra'], ebb: ['ebb', 'eye'], salina: ['salina', 'eye'], keel: ['keel'], halyard: ['halyard', 'eye'], mere: ['mere', 'eye'], nox: ['nox', 'eye'] };
const hook = (path, t) => {
  const cut = (from, how) => { if (!t.includes(from)) throw new Error(`Nothing to stop at in ${path}`); t = t.replace(from, from + how); };
  if (path.endsWith('alien-lands/sow.ts')) { cut('list: Sown[], b: Bed): number {', ' if (globalThis.__sown) return globalThis.__sown(list, b.star, b.glow, S);'); cut('level: number, star: number, glow: Glow | null, v = 0): { obj: number; g: Grown } {', ' globalThis.__one?.(g, star);'); }
  if (path.endsWith('wild-worlds/grow.ts')) cut('list: Bunch[], o: Out): number {', ' if (globalThis.__sown) return globalThis.__sown(list, o.star, null, S);');
  return t;
};
const dir = mkdtempSync(join(tmpdir(), 'alien-lands-')), file = join(dir, 'places.mjs');
await build({
  stdin: { contents: "export { alienScene, alienSoon } from './src/makers/life/alien/site-catalogue/index'; export { homeOf } from './src/makers/life/alien/island-ecology/sow.ts'; export { WORLDS } from './src/makers/life/alien/island-ecology/world.ts'; export { WILD } from './src/makers/life/alien/planetary-habitats/record.ts';", resolveDir: root, loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', outfile: file, logLevel: 'error', plugins: [{ name: 'engine', setup(b) {
    b.onResolve({ filter: /\?raw$/ }, a => ({ path: resolve(dirname(a.importer), a.path.replace('?raw', '')), namespace: 'raw' }));
    b.onLoad({ filter: /.*/, namespace: 'raw' }, a => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' }));
    b.onLoad({ filter: /src\/.*\.ts$/ }, a => ({ contents: hook(a.path, readFileSync(a.path, 'utf8')).replaceAll('import.meta.url', JSON.stringify(pathToFileURL(a.path).href)), loader: 'ts' }));
  } }],
});
const { alienScene, alienSoon, homeOf, WORLDS, WILD } = await import(pathToFileURL(file).href);
/** Those that stood one by one and not sown: how thick and how large, by the text of WORLDVIEWS.pane. */
const ROOFS = { 'pane-10': [0.0045, 60, 0.45, 1.25], 'pane-11': [0.0045, 60, 0.45, 1.25], 'pane-12': [0.0045, 60, 0.45, 1.25], 'pane-20': [0.5, 6, 0.5, 1.3], 'pane-21': [0.9, 5, 0.5, 1.3], 'pane-22': [0.25, 7, 0.5, 1.3] };
const round = (_, v) => typeof v === 'number' ? Number(v.toPrecision(5)) : v, read = () => { try { return JSON.parse(readFileSync(out, 'utf8')); } catch { return {}; } }, ask = process.argv.slice(2);
for (const [land, [id, cam]] of Object.entries(PLACES)) {
  if (ask.length && !ask.includes(land)) continue;
  const all = [], ones = new Map(); let star = 0;
  globalThis.__sown = (list, warmth, glow) => { star = warmth; all.push(...list.map(({ g, n, patch, gather, size, glow: own }) => ({ g, n, patch: patch ?? 12 * g.size, ...gather !== undefined && { gather }, ...size && { size }, ...(own ?? glow) && g.plant.lamp && { glow: own ?? glow } }))); return 0; };
  globalThis.__one = (g, warmth) => { star = warmth; ones.set(g.id.split('|')[0], g); };
  await alienSoon(id);
  // A picture that stands before one of its plants finds none: by then all were told.
  try { alienScene({ id, ...cam && { cam } }); } catch (e) { if (!all.length) throw e; }
  if (land === 'pane') for (const [k, [n, patch, a, b]] of Object.entries(ROOFS)) { const g = ones.get(k); if (!g) throw new Error(`No ${k} stood in pane`); all.push({ g, n, patch, size: [a, b] }); }
  if (!all.length) throw new Error(`Nothing was sown in ${land}`);
  const w = WILD[id] ?? WORLDS[id] ?? { ...WORLDS.holm, seed: { fungus: 410, floor: 404, umbra: 311 }[id] ?? 404 };
  const had = read(); had[land] = { home: { ...homeOf(w), star }, plans: all }; console.log(land, star, 'K', all.map(p => `${p.g.id} ${p.g.size.toFixed(2)} m`).join(', '));
  writeFileSync(out, JSON.stringify(had, round) + '\n');
}
rmSync(dir, { recursive: true });
