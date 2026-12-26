// Builds src/kinds/early/core into src/kinds/early/early.wasm and writes its version into src/kinds/early/core.ts.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
const at = f => new URL(`../../src/kinds/early/${f}`, import.meta.url).pathname;
execFileSync('cargo', ['build', '--release', '--lib', '--target', 'wasm32-unknown-unknown'], { cwd: at('core'), stdio: 'inherit',
  env: { ...process.env, RUSTFLAGS: `--remap-path-prefix ${homedir()}=/build --remap-path-prefix ${at('core')}=/core -C target-feature=+simd128` } });
copyFileSync(at('core/target/wasm32-unknown-unknown/release/early.wasm'), at('early.wasm'));
const version = createHash('sha256').update(readFileSync(at('early.wasm'))).digest('hex').slice(0, 12);
if (existsSync(at('core.ts'))) writeFileSync(at('core.ts'), readFileSync(at('core.ts'), 'utf8').replace(/(new URL\('\.\/early\.wasm', import\.meta\.url\), ')[0-9a-f]{12}'/, `$1${version}'`));
console.log(version);
