import latticeWgsl from '../../../../../src/core/random/lattice.wgsl?raw';
import { expect, it } from 'vitest';
import noise from '../../../../../src/kinds/built/noise.wgsl?raw';
import skin from '../../../../../src/kinds/built/models/skin.wgsl?raw';
import { able, runNative } from '../../../helpers/native';

const M = (1n << 64n) - 1n, hash = (a: bigint) => { let z = a + 0x9e3779b97f4a7c15n & M; z = (z ^ z >> 30n) * 0xbf58476d1ce4e5b9n & M; z = (z ^ z >> 27n) * 0x94d049bb133111ebn & M; return z ^ z >> 31n; };
const hash2 = (a: bigint, b: bigint) => hash(hash(a) ^ b * 0xd6e8feb86659fd93n & M), grad = (i: number, j: number, k: number, s: number) => { let h = Math.imul(i, 0x8da6b343) ^ Math.imul(j, 0xd8163841) ^ Math.imul(k, 0xcb1ab31f) ^ Math.imul(s, 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return (h ^ h >>> 16) >>> 0; };
it.skipIf(!able)('makes the same numbers', () => {
  const code = latticeWgsl + noise + skin.slice(0, skin.indexOf('// A line of half width')).replace(/^struct Own[\s\S]*?^}$/m, '').replace(/^struct MadeSkin.*$/m, '');
  const text = `${code}
@group(0) @binding(0) var<storage, read> asked: array<u32>;
@group(0) @binding(1) var<storage, read_write> out: array<u32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let o = 4u * id.x; let h = made_hash2(vec2u(asked[o], asked[o + 1u]), vec2u(asked[o + 2u], asked[o + 3u]));
  out[o] = h.x; out[o + 1u] = h.y; out[o + 2u] = made_grad(asked[o], asked[o + 1u], asked[o + 2u], asked[o + 3u]);
}`;
  const n = 40, asked = Uint32Array.from({ length: 4 * n }, (_, i) => i < 8 ? i : Number(hash(BigInt(i)) & 0xffffffffn)), wide = (i: number) => BigInt(asked[i]!) | BigInt(asked[i + 1]!) << 32n;
  const out = new Uint32Array(runNative(text, [asked, new Uint32Array(4 * n)], n).buffer);
  for (let i = 0; i < n; i++) { const h = hash2(wide(4 * i), wide(4 * i + 2)); expect([out[4 * i], out[4 * i + 1], out[4 * i + 2]]).toEqual([Number(h & 0xffffffffn), Number(h >> 32n), grad(asked[4 * i]!, asked[4 * i + 1]!, asked[4 * i + 2]!, asked[4 * i + 3]!)]); }
});
