// Counts what a program is once every call is laid out, as the compilers of a chip do: node tools/checks/wgsl/laid-out.mjs
// A program may be as large as laid-out.json says and no larger, and a new one as large as the largest of its kind; --write takes the new numbers where they are smaller, gives a new program the limit of its kind, and lists the first of a kind by its own. --numbers=FILE keeps what was counted. Needs the `naga` program (cargo); says so when it is missing.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { COUNTED, judged, laidOut, mostLaid } from './laid-out-count.mjs';

const naga = [process.env.NAGA, join(homedir(), '.cargo/bin/naga')].find(p => p && existsSync(p));
if (!naga) { console.error('No naga program found (set NAGA to its path).'); process.exit(2); }
const root = resolve(import.meta.dirname, '../../..'), dir = mkdtempSync(join(tmpdir(), 'laid-out-')), list = join(import.meta.dirname, 'laid-out.json'), writes = process.argv.includes('--write'), numbers = process.argv.find(word => word.startsWith('--numbers='))?.slice(10);
const server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', cacheDir: join(dir, 'vite'), server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
const now = {}, most = {};
let unread = 0;
try {
  const { shaders } = await server.ssrLoadModule('/tests/unit/engine/render/shaders.ts'), things = await server.ssrLoadModule('/tests/unit/engine/render/things/codes.ts');
  const { pipelineTexts } = await server.ssrLoadModule('/tests/unit/engine/render/pipelines.ts');
  for (const [name, code] of Object.entries(pipelineTexts({ ...shaders(), ...await things.shaders() }))) {
    const text = join(dir, 'one.wgsl'), binary = join(dir, 'one.spv');
    writeFileSync(text, code.replace(/^override (\w+)(?: *: *(\w+))?(?: *= *([^;]+))?;/gm, (_, name, type, given) => `const ${name} = ${given ?? { u32: '1u', i32: '1i', bool: 'true' }[type] ?? '1.0'};`));
    try { execFileSync(naga, ['-g', text, binary], { stdio: ['ignore', 'ignore', 'pipe'] }); }
    catch (cause) { unread++; console.log(`FAIL ${name}\n${String(cause.stderr).slice(0, 1000)}`); continue; }
    for (const program of laidOut(readFileSync(binary))) {
      const key = `${name} ${program.entry}`;
      now[key] = Object.fromEntries(COUNTED.map(what => [what, program[what]]));
      most[key] = mostLaid(program);
    }
  }
} finally { await server.close(); rmSync(dir, { recursive: true, force: true }); }
if (numbers) writeFileSync(numbers, JSON.stringify(now));
const known = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : {}, { larger, above, alone, within, smaller, next, most: limit } = judged(known, now), told = one => COUNTED.map(what => `${one[what]} ${what}`).join(', ');
for (const key of larger) console.log(`FAIL ${key}: ${told(now[key])}, and the list has ${told(known[key])}. Most is laid out by ${most[key]}`);
for (const key of above) console.log(`FAIL ${key}: ${told(now[key])}, new, and the largest of its kind has ${told(limit(key))}. Most is laid out by ${most[key]}`);
for (const key of within) console.log(`${writes ? 'new ' : 'FAIL'} ${key}: ${told(now[key])}, within its kind${writes ? '' : ': run with --write, so that it has a limit'}`);
for (const key of alone) console.log(`${writes ? 'new ' : 'FAIL'} ${key}: ${told(now[key])}, the first of its kind: say in the commit why it is as large as this${writes ? '' : ', and run with --write'}`);
if (smaller.length && !writes) console.log(`${smaller.length} programs are smaller than the list says: run with --write, so that they stay so.`);
if (writes) writeFileSync(list, `{\n${Object.keys(next).sort().map(key => `  ${JSON.stringify(key)}: ${JSON.stringify(next[key])}`).join(',\n')}\n}\n`);
console.log(`The largest:\n${Object.keys(now).sort((a, b) => now[b].instructions - now[a].instructions).slice(0, 10).map(key => `  ${now[key].instructions} ${key}, most by ${most[key]}`).join('\n')}`);
process.exit(unread || larger.length || above.length || (within.length || alone.length) && !writes ? 1 : 0);
