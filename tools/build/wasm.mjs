import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const names = new Map([
  ['alien-seas', 'core'], ['rock-place', 'core'], ['sky-isles', 'isles'],
  ['cast', 'core'], ['fauna', 'core'], ['flesh', 'core'], ['rosse-motion', 'core'],
  ['small-animals', 'small'], ['sea', 'core'],
]);
const after = new Map([['made', 'tools/build/first-forms.mjs']]);

export function destination(folder, name) {
  const wasm = resolve(folder, '..', (names.get(name) ?? name) + '.wasm');
  const directory = dirname(wasm);
  const urls = [];
  for (const file of readdirSync(directory).filter(f => f.endsWith('.ts'))) {
    const path = join(directory, file);
    const text = readFileSync(path, 'utf8');
    for (const match of text.matchAll(/new URL\('\.\/([\w-]+\.wasm)', import\.meta\.url\)(?:, '([0-9a-f]{12})')?/g)) {
      if (match[1] === basename(wasm)) urls.push({ path, text, match });
    }
  }
  if (urls.length !== 1 || (!urls[0].match[2] && name !== 'hole-disc')) {
    throw Error(`Declare ${wasm} once with wasmCore and its twelve hex digits before building`);
  }
  const { path, text, match } = urls[0];
  const targetRoot = process.env.CARGO_TARGET_DIR ? resolve(process.env.CARGO_TARGET_DIR) : join(root, 'target');
  return { wasm, path, directory: join(targetRoot, name), version: match[2], stamp(version) {
    if (match[2]) writeFileSync(path, text.replace(match[0], () => match[0].replace(match[2], version)));
  } };
}

export function targetFlags(name) {
  return ['early', 'cast', 'fauna', 'geology', 'hills'].includes(name) ? ['-Ctarget-feature=+simd128'] : [];
}

function build(folder) {
  const target = 'wasm32-unknown-unknown';
  const cargo = args => execFileSync('cargo', args, { cwd: folder, encoding: 'utf8' });
  const metadata = JSON.parse(cargo(['metadata', '--offline', '--locked', '--no-deps', '--format-version', '1']));
  const pkg = metadata.packages.find(p => p.manifest_path === join(folder, 'Cargo.toml'));
  const lib = pkg?.targets.find(t => t.crate_types.includes('cdylib'));
  if (!lib) throw Error('Give the folder of the cdylib that exports the maker to WebAssembly');
  const out = destination(folder, pkg.name);
  const flags = [`--remap-path-prefix=${homedir()}=/build`, `--remap-path-prefix=${resolve(root)}=/src`];
  flags.push(...targetFlags(pkg.name));
  const { directory } = out;
  execFileSync('cargo', ['build', '--offline', '--locked', '--release', '--lib', '--target', target, '--target-dir', directory], {
    cwd: folder, stdio: 'inherit', env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: flags.join('\x1f') },
  });
  const bytes = readFileSync(join(directory, target, 'release', lib.name + '.wasm'));
  const version = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  writeFileSync(out.wasm, bytes);
  out.stamp(version);
  console.log(basename(out.wasm), bytes.length, version);
  if (after.has(pkg.name)) execFileSync(process.execPath, [join(root, after.get(pkg.name))], { cwd: root, stdio: 'inherit' });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw Error('Run node tools/build/wasm.mjs <crate folder>');
  build(resolve(process.argv[2]));
}
