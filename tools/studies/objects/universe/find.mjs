// Finds all named scenes again after a change of the universe, writes src/universe/scenes.json and says which moved. Some four minutes, one scene after another.
//   node tools/studies/objects/universe/find.mjs            then set HOME in src/session/universe.ts to the galaxy it names, and raise WORLD in src/names/place/index.ts
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)), root = resolve(here, '../../../..'), file = join(root, 'src/universe/scenes.json'), work = mkdtempSync(join(tmpdir(), 'scenes-'));
const NAMES = 'group field cluster compact-group merger wall void z2 z8 dark-ages first-light'.split(' '), run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
const at = s => s.at ? `${s.at.level}:${s.at.cell.join()}/${s.at.path.join('.')}` : 'no galaxy', read = () => new Map(JSON.parse(readFileSync(file, 'utf8')).map(s => [s.name, s]));
try {
  const before = read();
  run(join(root, 'node_modules/.bin/esbuild'), [join(here, 'scenes.ts'), '--bundle', '--platform=node', '--format=esm', '--loader:.wasm=binary', '--log-level=error', `--outfile=${work}/scenes.mjs`]);
  for (const n of NAMES) run(process.execPath, ['--max-old-space-size=4000', join(work, 'scenes.mjs'), n, join(work, `${n}.json`)]);
  run('python3', [join(here, 'join.py'), file, ...NAMES.map(n => join(work, `${n}.json`))]);
  for (const [name, s] of read()) { const was = before.get(name), old = was ? at(was) : 'new'; console.log(name.padEnd(14), old === at(s) ? `${old}, as before` : `${old} -> ${at(s)}`); }
  console.log('HOME:', JSON.stringify(read().get('group').at));
} finally { rmSync(work, { recursive: true, force: true }); }
