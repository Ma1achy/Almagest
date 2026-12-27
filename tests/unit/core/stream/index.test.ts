import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { seed32, stream, streamId, streamOf } from '../../../../src/core/stream/index';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url)), read = (f: string) => readFileSync(join(ROOT, f), 'utf8'), files = (dir: string, end: string) => readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith(end)).map(f => join(dir, f));
/** The shader's and the Rust text, run as they stand: whole numbers without a limit, cut to 32 bits wherever something is put away or handed back. */
function run(text: string, end: string): (seed: number, id: number, index: number) => number {
  const js = text.replace(/\/\/.*$/gm, '').replace(/\blet mut h = |\bvar h = /g, 'h = ').replace(/\.wrapping_mul\(/g, ' * (').replace(/\.wrapping_add\(/g, ' + (').replace(/index as u32/g, 'index')
    .replace(/(\d)u\b/g, '$1').replace(/0x([0-9a-f]+)u\b/g, '0x$1').replace(/\b(0x[0-9a-f]+|\d+)\b/g, '$1n').replace(/^\s*h = (.*);$/gm, 'h = BigInt.asUintN(32, $1);');
  const body = (name: string) => { const m = new RegExp(`fn ${name}\\([^)]*\\) -> u32 \\{([\\s\\S]*?)\\}`).exec(js); if (!m) throw new Error(`No ${name}`); const lines = m[1]!.trim().split('\n'), last = lines.pop()!.trim().replace(/^return /, '').replace(/;$/, ''); return `let h; ${lines.join('\n')}\nreturn BigInt.asUintN(32, ${last});`; };
  const of = new Function(`function ${end === 'rs' ? 'stir' : 'stream_stir'}(x) { x = BigInt.asUintN(32, x); ${body(end === 'rs' ? 'stir' : 'stream_stir')} }\nfunction seed32(s) { return s; }\nreturn function (seed, id, index) { ${body(end === 'rs' ? 'stream_of' : 'stream')} };`)() as (s: bigint, d: bigint, i: bigint) => bigint;
  return (s, d, i) => Number(of(BigInt(s >>> 0), BigInt(d >>> 0), BigInt(i >>> 0)));
}
const NAMES = ['land.basins', 'land.craters', 'star.lanes', 'ring.fine', 'galaxy.discs', 'nebula.threads'], SEEDS = [1, 2, 3, 100, 101, 1000, 1001, 2001, 65536, 2 ** 31 - 1, 2 ** 32 - 1];

describe('a seed for each use of a seed', () => {
  it('has these answers, now and always: what is made from them is kept in links and pictures', () => {
    expect([stream(1, 'land.basins'), stream(2, 'land.basins'), stream(1, 'land.basins', 1), stream(1, 'star.lanes'), stream(1, 'land.basins', -1), stream(2 ** 40 + 5, 'galaxy.discs', 3)]).toMatchInlineSnapshot(`
      [
        1176238440,
        26893438,
        121766414,
        769933926,
        88208536,
        1464430157,
      ]
    `);
    expect(streamId('land.basins')).toMatchInlineSnapshot(`3685325888`);
  });
  it('is the same in the shader and in Rust, from their own text', () => {
    const wgsl = run(read('src/core/stream/seed.wgsl'), 'wgsl'), rust = run(read('src/core/stream/seed.rs'), 'rs');
    for (const s of SEEDS) for (const n of NAMES) for (const i of [0, 1, 2, 77, -1, 2 ** 31 - 1, -(2 ** 31)]) { const own = streamOf(s, streamId(n), i); expect(wgsl(s, streamId(n), i)).toBe(own); expect(rust(s, streamId(n), i)).toBe(own); }
  });
  it('leads one to one from each of seed, name and index: what was stirred can be stirred back', () => {
    const inverse = (a: number) => { let x = a; for (let i = 0; i < 5; i++) x = Math.imul(x, 2 - Math.imul(a, x)); return x; }, shift = (h: number, n: number) => { let x = h; for (let i = n; i < 32; i += n) x = h ^ x >>> n; return x; };
    const back = (h: number) => { let x = shift(h, 15); x = shift(Math.imul(x, inverse(0x735a2d97)), 15); return shift(Math.imul(x, inverse(0x21f0aaad)), 16) >>> 0; };
    for (let k = 0; k < 20000; k++) { const s = Math.imul(k, 0x9e3779b1) >>> 0, id = streamId(NAMES[k % 6]!), i = k * 31 - 9000; const a = back(streamOf(s, id, i)), b = back(a - i >>> 0), c = back(b - id >>> 0); expect(c).toBe(s); }
  });
  it('lets no two neighbouring seeds share a run of draws, at any step of index or name', () => {
    const table = (s: number) => NAMES.map(n => Array.from({ length: 600 }, (_, i) => stream(s, n, i)));
    for (const [a, b] of [[1, 2], [1, 3], [100, 101], [1, 1001], [1001, 2001], [7, 7 + 131], [65535, 65536]] as const) {
      const A = table(a), B = table(b), all = new Set(A.flat()); let met = 0; for (const x of B.flat()) if (all.has(x)) met++;
      expect(met, `${a} and ${b}`).toBeLessThan(2);   // by chance one in 330 pairs of tables meets once
    }
    const seen = new Set<number>(); for (let s = 0; s < 200000; s++) seen.add(stream(s, 'land.basins')); expect(seen.size).toBe(200000);
  });
  it('is even, and one bit put in turns half of those that come out', () => {
    const count = new Array<number>(16).fill(0); let turned = 0, n = 0; const bits = (v: number) => { let c = 0; for (v >>>= 0; v; v &= v - 1) c++; return c; };
    for (let s = 0; s < 4000; s++) { const v = stream(s, 'ring.fine', s % 7); count[v >>> 28]!++; for (let b = 0; b < 32; b += 5) { turned += bits(v ^ stream((s ^ 1 << b) >>> 0, 'ring.fine', s % 7)); n += 32; } }
    for (const c of count) expect(Math.abs(c / 250 - 1)).toBeLessThan(.25);
    expect(turned / n).toBeGreaterThan(.49); expect(turned / n).toBeLessThan(.51);
  });
  it('takes seeds up to 2^53 whole, and those of 32 bits as they are', () => { expect(seed32(4294967295)).toBe(4294967295); expect(new Set([5, 2 ** 32 + 5, 2 ** 40 + 5, 2 ** 53 - 1].map(s => stream(s, 'star.lanes'))).size).toBe(4); expect(() => streamId('Lanes')).toThrow(); expect(() => streamId('lanes')).toThrow(); });
});
it('every stream has one name and one number: in shaders the constant is that of the name behind it', () => {
  const by = new Map<number, string>(), put = (name: string) => { const id = streamId(name), had = by.get(id); expect(had ?? name, 'two names with one number').toBe(name); by.set(id, name); };
  for (const f of files('src', '.wgsl')) for (const m of read(f).matchAll(/^const (STREAM_\w+) = (0x[0-9a-f]{8})u;\s*\/\/ stream (\S+)$/gm)) { put(m[3]!); expect(Number(m[2]), `${f}: ${m[1]} is not the number of ${m[3]}; it is 0x${streamId(m[3]!).toString(16).padStart(8, '0')}u`).toBe(streamId(m[3]!)); }
  for (const f of [...files('src', '.ts'), ...files('src', '.rs')]) for (const m of read(f).matchAll(/\bstream(?:Id|_id)?\((?:[^'"()]*, )?['"]([a-z][a-z0-9.-]+)['"]/g)) if (m[1]!.includes('.')) put(m[1]!);
});
