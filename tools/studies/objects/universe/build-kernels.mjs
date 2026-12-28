// Builds src/universe/kernels.wasm.gen.ts from kernels.as.ts. Needs AssemblyScript, which is not a
// dependency of the renderer:  npm i --no-save assemblyscript && node tools/studies/objects/universe/build-kernels.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)), out = join(mkdtempSync(join(tmpdir(), 'kernels-')), 'k.wasm');
const asc = process.env.ASC ?? join(here, '../../../../node_modules/.bin/asc');
execFileSync(asc, ['kernels.as.ts', '-O3', '--noAssert', '--runtime', 'stub', '--enable', 'simd', '--enable', 'bulk-memory', '--initialMemory', '2', '--use', 'abort=', '-o', out], { stdio: 'inherit', cwd: here });
const b = readFileSync(out);
writeFileSync(join(here, '../../../../src/universe/kernels.wasm.gen.ts'), `// Made by tools/studies/objects/universe/build-kernels.mjs from kernels.as.ts: ${b.length} bytes. Do not edit.\nexport default '${b.toString('base64')}';\n`);
console.log(b.length, 'bytes');
