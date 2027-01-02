/**
 * Runs a compute shader on the processor, whole and in the numbers a graphics chip has: naga turns it into Metal's C++, clang compiles that against a page of vector
 * functions (metal.h). For shaders that wgsl_reflect cannot follow (whole numbers in vectors, wrapping at 32 bits). Needs both programs: `able` says so.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { broken } from '../../../../src/core/result';

const naga = [process.env.NAGA, join(homedir(), '.cargo/bin/naga')].find(p => p && existsSync(p)), clang = ['/usr/bin/clang++', '/usr/local/bin/clang++'].find(existsSync), HEAD = join(import.meta.dirname, 'metal.h');
export const able = !!naga && !!clang;
export function runNative(code: string, buffers: readonly (Uint32Array | Float32Array)[], n: number): Float32Array {
  return new Float32Array(execute(code, buffers, [n, 1], 'float', 1));
}

/** Runs an entry for each pixel of a picture, in rows shared among threads. An entry may write its own cells alone. */
export function drawNative(code: string, buffers: readonly (Uint32Array | Float32Array)[], [widthPx, heightPx]: readonly [number, number], threads = 3, output = buffers.length - 1): Float32Array {
  return new Float32Array(execute(code, buffers, [widthPx, heightPx], 'float', threads, output));
}

export function runReference(code: string, buffers: readonly (Uint32Array | Float64Array)[], n: number): Float64Array {
  return new Float64Array(execute(code, buffers, [n, 1], 'double', 1));
}

const decimal = /(?<![\w.])(\d+\.\d*(?:e[-+]?\d+)?|\d+e[-+]?\d+)(?![\w.])/g;
function referenceLiterals(code: string) {
  const values = new Map<number, string | null>();
  for (const [text] of code.replace(/\/\/[^\n]*/g, '').matchAll(decimal)) {
    const key = Math.fround(Number(text)), prior = values.get(key);
    values.set(key, prior === undefined || prior === text ? text : null);
  }
  return (text: string) => values.get(Math.fround(Number(text))) ?? text;
}

function bindings(code: string, list: string): (number | undefined)[] {
  execFileSync(naga!, [code, list], { stdio: ['ignore', 'ignore', 'pipe'] });
  const all = /^ {4}global_variables: \{\n([\s\S]*?)^ {4}\},/m.exec(readFileSync(list, 'utf8'))![1]!;
  return all.split(/^ {8}\},/m).slice(0, -1).map(one => { const place = /^ {20}binding: (\d+)/m.exec(one)?.[1]; return place === undefined ? undefined : Number(place); });
}

/** Puts a file in its place only when it is whole and closed, so that a neighbour who finds it there can start it. */
export function madeOnce(place: string, own: string, make: (own: string) => void): void {
  if (existsSync(place)) return;
  make(own);
  renameSync(own, place);
}

function execute(code: string, buffers: readonly (Uint32Array | Float32Array | Float64Array)[], [across, down]: readonly [number, number], precision: 'float' | 'double', threads: number, output = buffers.length - 1): ArrayBuffer {
  const kept = join(tmpdir(), 'made-native'), key = createHash('sha256').update(code).update(precision).update(readFileSync(HEAD)).update(readFileSync(join(import.meta.dirname, 'packed.h'))).update(readFileSync(import.meta.filename)).digest('hex').slice(0, 16), program = join(kept, key), dir = mkdtempSync(join(tmpdir(), 'native-'));
  // source: Clang's vector extensions, the lanes of a true comparison are all ones, which a number reads as -1
  const truths = /vec[234][fiu]\([\w.]+ (?:[=!]=|[<>]=?) .*/.exec(code);
  if (truths) broken(`Choose between two rows with select, for this stand-in reads a true comparison as -1: ${truths[0]}`);
  try {
    mkdirSync(kept, { recursive: true });
    madeOnce(program, join(dir, 'program'), made => {
      writeFileSync(join(dir, 'a.wgsl'), code);
      execFileSync(naga!, ['--metal-version', '2.4', join(dir, 'a.wgsl'), join(dir, 'a.metal')], { stdio: ['ignore', 'ignore', 'pipe'] });
      const metal = readFileSync(join(dir, 'a.metal'), 'utf8').replace(/#include <[\w./]+>/g, '').replace(/^using metal::.*$/gm, '').replace(/\[\[[^\]]*\]\]/g, '')
        .replace(/(?<![\w:])uint2\(/g, 'metal::uint2(').replace(/metal::((?:float|u?int|bool)[234])\(/g, 'metal::make<$1>(').replace(/static_cast<metal::((?:float|u?int|bool)[234])>\(/g, 'metal::make<$1>(').replace(decimal, precision === 'float' ? (text => text + 'f') : referenceLiterals(code)), entry = /kernel void (\w+)\(([\s\S]*?)\)\s*\{/.exec(metal)!;
      const given = entry[2]!.split(/,(?![^<]*>)/).map(p => { const type = p.trim().replace(/\s+\w+$/, ''), name = /(\w+)$/.exec(p.trim())![1]!.replace(/_\d*$/, ''), k = new RegExp(`@binding\\((\\d+)\\)\\s+var<[^>]*>\\s+${name}\\b`).exec(code)?.[1]; return /uint3$/.test(type) ? 'metal::make<metal::uint3>(i, j, 0u)' : /_mslBufferSizes/.test(type) ? 'sizes' : `*(std::remove_reference_t<${type}>*)b[${k}].data()`; });
      // source: naga back/msl, a field is named after the place of its variable in naga's own list, which puts a variable where it is first needed and not where it is written, and holds bytes
      const fields = [...new Set(metal.match(/(?<=\buint size)\d+(?=;)/g) ?? [])], globals = fields.length ? bindings(join(dir, 'a.wgsl'), join(dir, 'a.txt')) : [];
      const sizes = /_mslBufferSizes/.test(entry[2]!) ? ', sizes = _mslBufferSizes{' + fields.map(k => `.size${k} = ::uint32_t(4 * b[${globals[Number(k)] ?? broken('No buffer stands at place ' + k)}].size())`).join(', ') + '}' : '';
      writeFileSync(join(dir, 'a.cpp'), `${precision === 'double' ? '#define REFERENCE\n' : ''}#include <atomic>
#include <thread>
#include "${HEAD}"
namespace shader {
namespace {
${metal}
}
static auto bindInvocation(::std::vector<::std::vector<::uint32_t>>& b) {
  return [&b${sizes}](::uint32_t i, ::uint32_t j) { ${entry[1]}(${given.join(', ')}); };
}
}
#undef thread
int main(int n, char** v) {
  std::vector<std::vector<uint32_t>> buffers;
  for (int i = 5; i < n; i++) buffers.push_back(words(v[i]));
  const auto invoke = shader::bindInvocation(buffers);
  const uint32_t across = atoi(v[1]), down = atoi(v[2]), threads = atoi(v[3]);
  std::atomic<uint32_t> next{0};
  auto rows = [&] {
    for (uint32_t j; (j = next++) < down;)
      for (uint32_t i = 0; i < across; i++) invoke(i, j);
  };
  std::vector<std::thread> pool;
  for (uint32_t t = 1; t < threads; t++) pool.emplace_back(rows);
  rows();
  for (auto& t : pool) t.join();
  const auto output = atoi(v[4]);
  FILE* f = fopen(v[5 + output], "wb");
  fwrite(buffers[output].data(), 4, buffers[output].size(), f);
  fclose(f);
}`);
      execFileSync(clang!, ['-std=c++17', '-fdeclspec', '-O2', '-pthread', '-ffp-contract=off', '-w', join(dir, 'a.cpp'), '-o', made], { stdio: ['ignore', 'ignore', 'pipe'] });
    });
    const files = buffers.map((b, i) => { const f = join(dir, `${i}`); writeFileSync(f, new Uint8Array(b.buffer, b.byteOffset, b.byteLength)); return f; });
    execFileSync(program, [String(across), String(down), String(threads), String(output), ...files]);
    const out = readFileSync(files[output]!); return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
  } catch (e) { const said = (e as { stderr?: Buffer }).stderr; throw said?.length ? new Error(String(said).slice(0, 9000)) : e; } finally { rmSync(dir, { recursive: true, force: true }); }
}
