import { expect, it } from 'vitest';
import { mathPlaces } from './math.mjs';

const plants = [
  ['core/random/mulberry.ts', 'word = (word + 0x6D2B_79F5) >>> 0'],
  ['core/random/dice.ts', 'let state = 0x43b0d7e5'],
  ['core/math/smooth.ts', 'function smooth(a,b,x) { const t = (x-a)/(b-a); return t*t*(3-2*t); }'],
  ['makers/land/terrain/rand.ts', 'h = Math.imul(h ^ (h >>> 15), 0x4cf5ad43)'],
  ['makers/land/terrain/noise.ts', 'noise(x + 0.37 * o, y + 0.71 * o, z + 0.13 * o, seed + o * 131)'],
  ['core/math/det.ts', 'function dexp(x: number) { return 1 + x; }'],
  ['core/math/vec.ts', 'function quatSlerp(a, b, t) { return a; }'],
  ['core/math/vec.ts', 'function dot3(a: Vector3, b: Vector3) { return a[0]*b[0]; }'],
  ['core/math/vec.ts', 'export const add = (a: Vector3, b: Vector3) => [a[0]+b[0],a[1]+b[1],a[2]+b[2]]'],
  ['core/math/fourier/fft.ts', 'while (j & bit) { j ^= bit; bit >>= 1; }'],
  ['core/math/fourier/mixed-radix.ts', 'class Fft { }'],
  ['core/math/fourier/fft.rs', 'let j = i.reverse_bits() >> (usize::BITS - bits);'],
  ['core/random/lattice.twin.ts', 'let h = x * 0x8da6_b343 ^ y * 0xd8163841;'],
  ['core/random/lattice.wgsl', 'let h = x * 0x8da6_b343 ^ y * 0xd8163841;'],
  ['core/random/lattice.twin.rs', 'let h = x * 0x8da6_b343 ^ y * 0xd8163841;'],
  ['makers/cosmos/magnetism/star/noise.twin.ts', 'let at = [31.7, 5.1, 0], other = [0, 47.3, 11.9];'],
  ['kinds/cosmos/primordial/shaders/early-noise.wgsl', 'let h = k * 2147483647u + s * 1274126177u; return (h ^ (h >> 16u)) * 2246822519u;'],
  ['kinds/cosmos/primordial/gas/young/noise.twin.ts', 'let h = k * 2147483647u + s * 1274126177u; return (h ^ (h >> 16u)) * 2246822519u;'],
  ['kinds/cosmos/primordial/rust/src/noise.twin.rs', 'let h = k * 2147483647u + s * 1274126177u; return (h ^ (h >> 16u)) * 2246822519u;'],
  ['kinds/cosmos/birth-disc/noise.wgsl', 'fn hsh(i: i32) { let a = i * 1664525; let b = i * 7919; }'],
  ['kinds/cosmos/birth-disc/rust/src/noise.twin.rs', 'fn hsh(i: i32) { let a = i * 1664525; let b = i * 7919; }'],
  ['kinds/cosmos/birth-disc/noise.wgsl', 'fn hash1(i: i32) { let a = u32(i) * 1664525u; let b = i * 7919; }'],
  ['kinds/cosmos/birth-disc/rust/src/noise.twin.rs', 'fn hash1(i: i64) { let m = |v| v.wrapping_mul(1664525); let k = m(i * 7919); }'],
];

for (const [path, source] of plants) {
  it('directs a repeated calculation to ' + path, () => {
    const home = 'src/' + path;
    const file = 'src/makers/another.' + path.split('.').at(-1);
    expect(mathPlaces(new Map([[home, source], [file, '// ' + source + '\n' + source]])))
      .toEqual([expect.objectContaining({ file, line: 2, what: 'Use ' + home })]);
  });
}
