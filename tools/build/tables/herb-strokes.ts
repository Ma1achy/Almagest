// npx vite-node tools/build/tables/herb-strokes.ts [--strokes: leave the table of steps as it is, where only colour and light of strokes changed]: lays the strokes of every known small plant into the files that the page fetches, and tells how far each step and each simpler mesh is from the full plant
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import '../../../src/makers/life/flora/trees/all';
import { compareShoots } from '../../../src/engine/simulate/surface/bunches';
import { measuredM } from '../../../src/engine/simulate/surface/measure';
import { library } from '../../../src/kinds/life/herb/library';
import { FORMS } from '../../../src/makers/life/flora/herbs/slots';
import { PACKS } from '../../../src/kinds/life/herb/pack';
import { STALK_M } from '../../../src/kinds/life/herb/steps';
import { ALL_WORDS, strokes } from '../../../src/kinds/life/herb/strokes';

const DIR = 'src/kinds/life/herb/strokes', rows: Record<string, { strokes: number[]; meshes: number[][] }> = {}, mm = (m: number) => Number((1e3 * m).toPrecision(3)), OFF_MM = [10, 5, 2, 1, 0], started = performance.now();
const ONLY_STROKES = process.argv.includes('--strokes');
let plants = 0, bytes = 0, longest = 0;
mkdirSync(DIR, { recursive: true });
for (const name of readdirSync(DIR)) rmSync(`${DIR}/${name}`);
for (const [pack, ids] of PACKS) {
  const all = new Uint32Array(ALL_WORDS * ids.length);
  ids.forEach((id, i) => {
    const from = performance.now(), { words, errorsM } = strokes(id, ONLY_STROKES ? 0 : STALK_M);
    longest = Math.max(longest, performance.now() - from);
    all.set(words, i * ALL_WORDS);
    if (ONLY_STROKES) return;
    const full = library(id, 0);
    rows[id] = { strokes: errorsM.map(mm), meshes: OFF_MM.map(off => { const mesh = off ? library(id, off / 1e3) : full; return [off, Math.round(mesh.index.length / 3 / FORMS), off ? mm(measuredM(compareShoots(full, mesh, true, STALK_M), true)) : 0]; }) };
  });
  writeFileSync(`${DIR}/${pack}.bin`, all);
  plants += ids.length; bytes += all.byteLength;
  console.log(pack, ids.length, all.byteLength);
}
if (!ONLY_STROKES) writeFileSync('src/kinds/life/herb/steps.json', '{\n' + Object.entries(rows).sort(([a], [b]) => a < b ? -1 : 1).map(([id, row]) => `  ${JSON.stringify(id)}: ${JSON.stringify(row)}`).join(',\n') + '\n}\n');
console.log(`${plants} plants, ${bytes} bytes, ${Math.round((performance.now() - started) / plants)} ms a plant, at most ${Math.round(longest)}`);
