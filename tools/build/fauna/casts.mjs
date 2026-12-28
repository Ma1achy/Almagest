/** Writes src/makers/life/fauna/cast/casts.ts from the casts beside the makers, so that the page knows who stands where without asking them: node tools/build/fauna/casts.mjs. */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const core = 'src/makers/life/fauna/cast/records/', FROM = ['dinosaurs/casts/', 'posed-animals/casts/'], pull = n => n.startsWith('w34') || n.startsWith('ossar') || n === 'scale-elsewhere' ? 5.6 : n.startsWith('w30') ? 7 : 9.81, out = {};
for (const d of FROM) for (const f of readdirSync(core + d, { recursive: true, withFileTypes: true })
  .filter(({ name }) => name.endsWith('.cast') && !/^(deer|hind|stag|pair)/.test(name))
  .sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
  const name = f.name.slice(0, -5), text = readFileSync(f.parentPath + '/' + f.name, 'utf8').replace(/\n{2,}/g, '\n'); if (text.includes('\nanimal')) out[name] = { pull: pull(name), ...pull(name) !== 9.81 && { imagined: true }, ...d.startsWith('posed-animals') && { pelts: true }, text }; }
// Portraits from 3 m (near.sh with near.txt): who, pull, the bone looked at and from which side, and what else the picture was asked with.
for (const l of readFileSync(core + 'dinosaurs/near.txt', 'utf8').trim().split('\n')) {
  const [n, g, aim, opt] = l.split('|'), [bone, side] = aim.split(' '), a = side * Math.PI / 180, o = Object.fromEntries((opt.match(/[A-Z]+=[^A-Z]*/g) ?? []).map(x => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1).trim()]; }));
  out[`near-${n}`] = { pull: +g, ...+g !== 9.81 && { imagined: true }, text: `camera aim=a,${bone} off=${(2.95 * Math.cos(a)).toFixed(3)},${(2.95 * Math.sin(a)).toFixed(3)},${o.UP ?? '.25'} shift=${o.SHIFT ?? '0,0,0'} fov=${o.FOV ?? 50} size=1600,1000\nview sun ${o.SUN ?? '300 24'}\nview spp 16\nview cloud .3\nview shaded 1\nanimal a kind=${n} seed=3 ${o.GO ?? 'rest=1'} fine=.7\n` };
}
writeFileSync('src/makers/life/fauna/cast/casts.ts', `// source: cloud/dinosaurs, cloud/animals-2 via tools/build/fauna/casts.mjs (pull m/s2)\nexport interface Cast { pull: number; imagined?: true; pelts?: true; text: string }\nexport const CASTS: Readonly<Record<string, Cast>> = ${JSON.stringify(out, null, 1)};\n`);
