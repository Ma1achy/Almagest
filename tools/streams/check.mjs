// The three texts of the stream helper give the same bits: src/core/stream/index.ts, src/core/stream/seed.wgsl, src/core/stream/seed.rs. Rust is built twice, for this machine and as WASM; the shader's text is
// read by naga (as it stands) and run as C++. Needs rustc with wasm32-unknown-unknown, clang++, and naga in ~/.cargo/bin. Without them the unit test still
// holds all three to the same table of answers.   node tools/streams/check.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url))), work = mkdtempSync(join(tmpdir(), 'streams-')), core = f => join(root, 'src/core', f);
const run = (cmd, args, env = {}) => execFileSync(cmd, args, { cwd: work, maxBuffer: 1 << 28, encoding: 'utf8', env: { ...process.env, ...env } }), rustc = process.env.RUSTC ?? run('rustup', ['which', 'rustc']).trim();
// Some toolchains for the Mac ship a WASM linker that does not find the library beside it.
const linker = { DYLD_FALLBACK_LIBRARY_PATH: resolve(rustc, '../../lib') };
try {
  run(join(root, 'node_modules/.bin/esbuild'), [core('stream/index.ts'), '--format=esm', `--outfile=${work}/stream.mjs`, '--log-level=error']);
  const { stream, streamId, streamOf } = await import(pathToFileURL(join(work, 'stream.mjs')).href);
  const N = 200000, seeds = [0, 1, 2, 1001, 65536, 2 ** 31 - 1, 2 ** 32 - 1], ids = ['land.basins', 'star.lanes', 'galaxy.discs'].map(streamId), at = i => [i < N / 2 ? seeds[i % 7] : Math.imul(i, 0x9e3779b1) >>> 0, ids[i % 3], i % 5 ? i : -i];
  const own = Uint32Array.from({ length: N }, (_, i) => streamOf(...at(i))), same = (name, got) => { const bad = own.findIndex((v, i) => v !== got[i]); if (got.length !== N || bad >= 0) throw Error(`${name}: ${got.length} answers, the first that differs is ${bad}`); console.log(`${name}: ${N} answers, all the same`); };
  writeFileSync(join(work, 'in.txt'), Array.from({ length: N }, (_, i) => at(i).join(' ')).join('\n'));
  writeFileSync(join(work, 'main.rs'), `#[path = ${JSON.stringify(core('stream/seed.rs'))}] mod stream;\nfn main() { for l in std::fs::read_to_string("in.txt").unwrap().lines() { let v: Vec<i64> = l.split(' ').map(|x| x.parse().unwrap()).collect(); println!("{}", stream::stream_of(v[0] as u64, v[1] as u32, v[2] as i32)); } }`);
  run(rustc, ['-O', '--edition=2021', '-A', 'warnings', 'main.rs', '-o', 'main']);
  same('Rust', Uint32Array.from(run(join(work, 'main'), []).trim().split('\n').map(Number)));
  writeFileSync(join(work, 'wasm.rs'), `#![no_std]\n#[path = ${JSON.stringify(core('stream/seed.rs'))}] mod stream;\n#[panic_handler] fn p(_: &core::panic::PanicInfo) -> ! { loop {} }\n#[no_mangle] pub extern "C" fn of(s: f64, id: u32, i: i32) -> u32 { stream::stream_of(s as u64, id, i) }`);
  run(rustc, ['-O', '--edition=2021', '-A', 'warnings', '--crate-type=cdylib', '--target=wasm32-unknown-unknown', '-C', 'panic=abort', 'wasm.rs', '-o', 'stream.wasm'], linker);
  const { of } = (await WebAssembly.instantiate(readFileSync(join(work, 'stream.wasm')))).instance.exports;
  same('Rust as WASM', Uint32Array.from({ length: N }, (_, i) => of(...at(i))));
  for (const [s, n, i] of [[Number.MAX_SAFE_INTEGER, 'land.basins', -7], [2 ** 32, 'star.lanes', 0], [2 ** 40 + 5, 'galaxy.discs', 3]]) if (stream(s, n, i) !== of(s, streamId(n), i) >>> 0) throw Error(`Seed ${s} differs`);
  console.log('seeds up to 2^53: the same');
  const wgsl = readFileSync(core('stream/seed.wgsl'), 'utf8'), naga = process.env.NAGA ?? join(homedir(), '.cargo/bin/naga');
  writeFileSync(join(work, 'stream.wgsl'), wgsl);
  if (existsSync(naga)) { run(naga, ['stream.wgsl']); console.log('WGSL: read by naga'); } else console.log('WGSL: no naga here, not read');
  // The text itself as C++: functions, variables and numbers are written alike, and u32 wraps in both.
  const cpp = wgsl.replace(/\/\/.*$/gm, '').replace(/fn (\w+)\(([^)]*)\) -> u32/g, (_, n, a) => `static u32 ${n}(${a.replace(/(\w+): u32/g, 'u32 $1')})`).replace(/\bvar (\w+) =/g, 'u32 $1 =');
  writeFileSync(join(work, 'main.cpp'), `#include <cstdint>\n#include <cstdio>\ntypedef uint32_t u32;\n${cpp}\nint main(){FILE*f=fopen("in.txt","r");unsigned long long s,d;long long i;while(fscanf(f,"%llu %llu %lld",&s,&d,&i)==3)printf("%u\\n",stream((u32)s,(u32)d,(u32)i));}`);
  run('clang++', ['-O2', 'main.cpp', '-o', 'shader']);
  same('WGSL', Uint32Array.from(run(join(work, 'shader'), []).trim().split('\n').map(Number)));
} finally { rmSync(work, { recursive: true, force: true }); }
