/**
 * Runs a compute shader on the processor, whole and in the numbers a graphics chip has: naga turns it into Metal's C++, clang compiles that against a page of vector
 * functions (metal.h). For shaders that wgsl_reflect cannot follow (whole numbers in vectors, wrapping at 32 bits). Needs both programs: `able` says so.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const naga = [process.env.NAGA, join(homedir(), '.cargo/bin/naga')].find(p => p && existsSync(p)), clang = ['/usr/bin/clang++', '/usr/local/bin/clang++'].find(existsSync), HEAD = join(import.meta.dirname, 'metal.h');
export const able = !!naga && !!clang;
export function runNative(code: string, buffers: readonly (Uint32Array | Float32Array)[], n: number): Float32Array {
  return new Float32Array(execute(code, buffers, n, 'float'));
}

export function runReference(code: string, buffers: readonly (Uint32Array | Float64Array)[], n: number): Float64Array {
  return new Float64Array(execute(code, buffers, n, 'double'));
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

function execute(code: string, buffers: readonly (Uint32Array | Float32Array | Float64Array)[], n: number, precision: 'float' | 'double'): ArrayBuffer {
  const kept = join(tmpdir(), 'made-native'), key = createHash('sha256').update(code).update(precision).update(readFileSync(HEAD)).update(readFileSync(join(import.meta.dirname, 'packed.h'))).update(readFileSync(import.meta.filename)).digest('hex').slice(0, 16), program = join(kept, key), dir = mkdtempSync(join(tmpdir(), 'native-'));
  try {
    mkdirSync(kept, { recursive: true });
    if (!existsSync(program)) {
      writeFileSync(join(dir, 'a.wgsl'), code);
      execFileSync(naga!, [join(dir, 'a.wgsl'), join(dir, 'a.metal')], { stdio: ['ignore', 'ignore', 'pipe'] });
      const metal = readFileSync(join(dir, 'a.metal'), 'utf8').replace(/#include <[\w./]+>/g, '').replace(/^using metal::.*$/gm, '').replace(/\[\[[^\]]*\]\]/g, '')
        .replace(/(?<![\w:])uint2\(/g, 'metal::uint2(').replace(/metal::((?:float|u?int|bool)[234])\(/g, 'metal::make<$1>(').replace(/static_cast<metal::((?:float|u?int|bool)[234])>\(/g, 'metal::make<$1>(').replace(decimal, precision === 'float' ? (text => text + 'f') : referenceLiterals(code)), entry = /kernel void (\w+)\(([\s\S]*?)\)\s*\{/.exec(metal)!;
      const given = entry[2]!.split(/,(?![^<]*>)/).map(p => { const type = p.trim().replace(/\s+\w+$/, ''), name = /(\w+)$/.exec(p.trim())![1]!.replace(/_\d*$/, ''), k = new RegExp(`@binding\\((\\d+)\\)\\s+var<[^>]*>\\s+${name}\\b`).exec(code)?.[1]; return /uint3$/.test(type) ? 'metal::make<metal::uint3>(i, 0u, 0u)' : /_mslBufferSizes/.test(type) ? 'sizes' : `*(std::remove_reference_t<${type}>*)b[${k}].data()`; });
      writeFileSync(join(dir, 'a.cpp'), `${precision === 'double' ? '#define REFERENCE\n' : ''}#include "${HEAD}"\nnamespace shader {\n${metal}\n}\nint main(int n, char** v) { using namespace shader; std::vector<std::vector<uint32_t>> b; for (int i = 2; i < n; i++) b.push_back(words(v[i])); ${/_mslBufferSizes/.test(entry[2]!) ? '_mslBufferSizes sizes{};' : ''} uint32_t m = atoi(v[1]); for (uint32_t i = 0; i < m; i++) shader::${entry[1]}(${given.join(', ')}); FILE* f = fopen(v[n - 1], "wb"); fwrite(b.back().data(), 4, b.back().size(), f); fclose(f); }`);
      execFileSync(clang!, ['-std=c++17', '-fdeclspec', '-O2', '-ffp-contract=off', '-w', join(dir, 'a.cpp'), '-o', program], { stdio: ['ignore', 'ignore', 'pipe'] });
    }
    const files = buffers.map((b, i) => { const f = join(dir, `${i}`); writeFileSync(f, new Uint8Array(b.buffer, b.byteOffset, b.byteLength)); return f; });
    execFileSync(program, [String(n), ...files]);
    const out = readFileSync(files.at(-1)!); return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
  } catch (e) { const said = (e as { stderr?: Buffer }).stderr; throw said?.length ? new Error(String(said).slice(0, 9000)) : e; } finally { rmSync(dir, { recursive: true, force: true }); }
}
