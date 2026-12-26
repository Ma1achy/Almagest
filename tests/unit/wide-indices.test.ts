import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { encodeNodeKey32 } from '../../src/engine/points/lod-cache';
import { MAX_BRIGHT_SPIKES, TILE_PRIM_INDEX_BITS } from '../../src/generated/abi';
import { checkPrimitiveCapacity } from '../../src/engine/gpu/primitive-capacity';
import abi from '../../src/generated/shaders/abi.wgsl?raw';
import types from '../../src/engine/points/shaders/splat-types.wgsl?raw';
import sort from '../../src/engine/points/shaders/tile-sort.wgsl?raw';
import spikes from './wide-spikes.wgsl?raw';

/** Each bank has a separate set of atomic winner keys, followed by one shared payload array. */
function brightSpikeBytes(slots: number): number {
  const banks = Math.max(1, Math.ceil(slots / 2 ** TILE_PRIM_INDEX_BITS));
  return (banks * MAX_BRIGHT_SPIKES + slots * 4) * Uint32Array.BYTES_PER_ELEMENT;
}

const indices = [65535, 65536, 524279, 524280, 524287, 524288, 524289, 1048575];
const bank = 1 << 19;
const pad = 0xffffffff;

// Execute the production WGSL helpers on the CPU. Avoid dispatching a multi-lane
// workgroup because the interpreter does not synchronise workgroup barriers.
function shaderFunction(source: string, name: string): string {
  const fn = source.match(new RegExp(`fn ${name}\\([\\s\\S]*?\\n}`));
  if (!fn) throw new Error(`Missing shader function ${name}`);
  return fn[0];
}

function execute(body: string, bindings: Uint32Array[], count: number): void {
  const code = `
    ${abi}
    ${types.match(/const TILE_PRIM_INDEX_MASK:.*;/)?.[0] ?? ''}
    ${shaderFunction(types, 'wide_tile_indices')}
    ${shaderFunction(spikes, 'spike_bank_count')}
    ${shaderFunction(spikes, 'spike_payload_offset')}
    ${shaderFunction(types, 'pack_tile_entry')}
    ${body}
  `;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', count, { 0: bindings });
}

describe('wide splat indexing', () => {
  it('keeps legacy keys, extends roots to 22 bits and reserves the empty key', () => {
    const keys = new Set<number>();
    for (const root of [...indices, 0, 4194303]) {
      for (let level = 0; level <= 3; level++) {
        for (let path = 0; path < 4 ** level; path++) {
          const key = encodeNodeKey32(root, level, path);
          expect(key).not.toBe(pad);
          expect(keys.has(key)).toBe(false);
          keys.add(key);
          if (root < bank) {
            expect(key).toBe((((root & 65535) << 8) | ((root >>> 16) << 29) | (level << 6) | path) >>> 0);
          }
        }
      }
    }
    for (const root of [-1, 0.5, 4194304]) expect(() => encodeNodeKey32(root, 0, 0)).toThrow();
    expect(() => encodeNodeKey32(0, 4, 0)).toThrow();
    expect(() => encodeNodeKey32(0, 3, 64)).toThrow();
  });

  it('checks per-binding, buffer and dispatch limits before allocation', () => {
    const limits = {
      maxBufferSize: 1 << 28,
      maxStorageBufferBindingSize: 1 << 27,
      maxComputeWorkgroupsPerDimension: 65535,
    };
    const maxSlots = Math.floor(limits.maxStorageBufferBindingSize / 80);
    checkPrimitiveCapacity(maxSlots, limits);
    expect(() => checkPrimitiveCapacity(maxSlots + 1, limits)).toThrow(/Cannot bind/);
    expect(() => checkPrimitiveCapacity(4096, { ...limits, maxBufferSize: 1024 })).toThrow(/Cannot bind/);
    expect(() => checkPrimitiveCapacity(65, { ...limits, maxComputeWorkgroupsPerDimension: 1 })).toThrow(/workgroup/);
  });

  it('reduces spike banks by 13-bit flux then full index and keeps payloads beyond all winners', () => {
    const winners = new Uint32Array(512);
    winners[0] = pad; // flux 8191, last index in bank zero
    winners[256] = 8191 << 19;
    winners[1] = (8191 << 19) | 1;
    winners[257] = (8190 << 19) | 0x7ffff;
    winners[258] = (1 << 19) | 0x7ffff;
    const result = new Uint32Array(8);
    execute(`
      @group(0) @binding(0) var<storage,read_write> bright_spikes: array<atomic<u32>>;
      @group(0) @binding(1) var<storage,read_write> out_words: array<u32>;
      ${shaderFunction(spikes, 'spike_winner')}
      @compute @workgroup_size(1) fn main() {
        out_words[0] = spike_winner(0u, 524288u);
        out_words[1] = spike_winner(0u, 524289u);
        out_words[2] = spike_winner(1u, 1048576u);
        out_words[3] = spike_winner(2u, 1048576u);
        out_words[4] = spike_winner(3u, 1048576u);
        out_words[5] = spike_payload_offset(524288u, 0u);
        out_words[6] = spike_payload_offset(524289u, 0u);
        out_words[7] = spike_payload_offset(1048576u, 1048575u);
      }
    `, [winners, result], 1);
    expect(Array.from(result)).toEqual([524287, 524288, 1, 1048575, pad, 256, 512, 512 + 4 * 1048575]);
    expect(brightSpikeBytes(1048576)).toBe((result[7]! + 4) * 4);
    expect(brightSpikeBytes(524288)).toBe((256 + 4 * 524288) * 4);
  });

  it.each([5, 4096])('keeps the exact packed order in a %i-entry tile, including padding', (count) => {
    const ids = Array.from({ length: count }, (_, i) => indices[i] ?? i);
    const bounds = new Uint32Array(4 * 1048576);
    // Include both saturated depths, identical depths and unrelated rank bits.
    const depth = (id: number) => bounds[4 * id + 2]! & 0x1fff;
    ids.forEach((id, i) => { bounds[4 * id + 2] = (i << 13) | ([8191, 8190, 0, 0][i % 7] ?? (id % 8192)); });
    const legacy = ids.filter((id) => id < bank);
    const packed = legacy.map((id) => Math.min(depth(id), 8190) * bank + id).sort((a, b) => a - b);
    const expected = packed.map((word) => word & (bank - 1));
    const wide = ids.sort((a, b) => Math.min(depth(a), 8190) - Math.min(depth(b), 8190) || a - b);
    const pairs = new Uint32Array(2 * (expected.length + wide.length));
    let offset = 0;
    for (const sorted of [expected, wide]) {
      sorted.forEach((id, i) => {
        pairs[offset++] = id;
        pairs[offset++] = sorted[i + 1] ?? pad;
      });
    }
    // Compare every adjacent pair both ways. Strict ordering proves the same
    // unique permutation, independently of the scheduling of compare-exchanges.
    const checks = new Uint32Array(pairs.length / 2);
    execute(`
      @group(0) @binding(0) var<storage,read> tile_bounds: array<vec4<u32>>;
      @group(0) @binding(1) var<storage,read> pairs: array<vec2<u32>>;
      @group(0) @binding(2) var<storage,read_write> checks: array<u32>;
      ${shaderFunction(sort, 'tile_entry_after')}
      @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
        let left = pairs[gid.x].x;
        let right = pairs[gid.x].y;
        var ok = tile_entry_after(right, left, wide_tile_indices(524289u)) && !tile_entry_after(left, right, true);
        if (gid.x < ${expected.length}u) {
          let pa = pack_tile_entry(tile_bounds[left].z & 0x1fffu, left);
          var pb = 0xffffffffu;
          if (right != 0xffffffffu) { pb = pack_tile_entry(tile_bounds[right].z & 0x1fffu, right); }
          ok = ok && tile_entry_after(pb, pa, wide_tile_indices(524288u));
        }
        checks[gid.x] = select(0u, 1u, ok);
      }
    `, [bounds, pairs, checks], checks.length);
    expect(checks.indexOf(0)).toBe(-1);
  });
});
