import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { summariseTiles } from '../../src/engine/gpu/tile-diagnostics';
import abi from '../../src/generated/shaders/abi.wgsl?raw';
import types from '../../src/engine/points/shaders/splat-types.wgsl?raw';
import slots from '../../src/engine/points/shaders/tile-slot.wgsl?raw';
import prefix from '../../src/engine/points/shaders/tile-prefix-scatter.wgsl?raw';
import sort from '../../src/engine/points/shaders/tile-sort.wgsl?raw';
import raster from '../../src/engine/points/shaders/tile-radiative-raster.wgsl?raw';

// As in wide-indices, exercise the shader functions directly without emulating barriers.
function fn(source: string, name: string) {
  const match = source.match(new RegExp(`fn ${name}\\([\\s\\S]*?\\n}`));
  if (!match) throw new Error(name);
  return match[0];
}

function execute(code: string, buffers: Uint32Array[], lanes = 1) {
  new WgslExec(new WgslParser().parse(abi + '\n' + code)).dispatchWorkgroups('main', lanes, {
    0: buffers,
  });
}

const deferred = 0xffffffff;
function plan(counts: number[], pool: number, words = pool) {
  const result = new Uint32Array(counts.length + 1);
  execute(
    `
    ${types.match(/const DEFERRED_TILE:.*;/)![0]}
    ${fn(prefix, 'advance_prefix')}
    ${fn(prefix, 'batch_offset')}
    ${fn(prefix, 'spill_workers')}
    @group(0) @binding(0) var<storage,read> counts: array<u32>;
    @group(0) @binding(1) var<storage,read_write> result: array<u32>;
    @compute @workgroup_size(1) fn main() {
      var p = vec2<u32>(0u);
      var peak = 0u;
      for (var i = 0u; i < ${counts.length}u; i++) {
        let n = counts[i];
        result[i] = batch_offset(p, n, ${pool}u);
        p = advance_prefix(p, n, ${pool}u);
        peak = max(peak, n);
      }
      if (p.x + p.y > ${pool}u) {
        result[${counts.length}] = spill_workers(peak, ${words}u, ${counts.length}u);
      }
    }
  `,
    [new Uint32Array(counts), result],
  );
  return Array.from(result);
}

describe('lossless tile lists', () => {
  it('reserves scratch only for merged tiles and fits the last word exactly', () => {
    expect(plan([0, 4096, 4097, 8192, 1], 28675)).toEqual([0, 0, 4096, 12290, 28674, 0]);
  });

  it('defers whole tiles, reusing disjoint slices even after a huge first tile', () => {
    expect(plan([4, 3, 3, 3, 2, 2, 1], 16)).toEqual([0, 4, 7, 10, 13, deferred, deferred, 2]);
    expect(plan([9001, 10, 0, 2], 128, 18002)).toEqual([deferred, deferred, 0, deferred, 1]);
    const large = plan(Array(3000).fill(1500000), 33554432);
    expect(large.slice(11, -1).every((x) => x === deferred)).toBe(true);
    expect(large.at(-1)).toBe(11);
  });

  it('checks spill membership against clipped star and oriented conic bounds', () => {
    const result = new Uint32Array(5);
    execute(
      `
      ${fn(types, 'unpack_tile_i16')}
      ${fn(types, 'conic_row_tile_span_i32')}
      ${fn(raster, 'covers_tile')}
      @group(0) @binding(0) var<storage,read_write> result: array<u32>;
      @group(0) @binding(1) var<storage,read> bounds: array<vec4<u32>>;
      @compute @workgroup_size(1) fn main() {
        let star = bounds[0];
        let cloud = bounds[1];
        result[0] = u32(covers_tile(star, vec2<u32>(0u), 16u));
        result[1] = u32(covers_tile(star, vec2<u32>(2u,3u), 16u));
        result[2] = u32(covers_tile(cloud, vec2<u32>(8u), 16u));
        result[3] = u32(covers_tile(cloud, vec2<u32>(15u,0u), 16u));
        result[4] = u32(covers_tile(vec4<u32>(0u), vec2<u32>(0u), 16u));
      }
    `,
      [result, new Uint32Array([0x7fff7fff, 0x80028002, 0, 2, 0x80008000, 0x800f800f, 0, 0xf0005])],
    );
    expect(Array.from(result)).toEqual([1, 0, 1, 0, 0]);
  });

  it.each([false, true])('merges ragged runs into the unbounded order (wide=%s)', (wide) => {
    const bank = 1 << 19;
    const n = wide ? 137 : 8193;
    const run = wide ? 32 : 4096;
    const depth = (i: number) => [8191, 8190, 17, 0, 17][i % 5]!;
    const bounds = new Uint32Array(wide ? (bank + n) * 4 : 4);
    const entries = Array.from({ length: n }, (_, i) => {
      const id = wide && i % 2 ? i + bank : i;
      if (wide) bounds[4 * id + 2] = depth(id);
      return wide ? id : Math.min(8190, depth(id)) * bank + id;
    }).reverse();
    const compare = (a: number, b: number) =>
      wide ? Math.min(8190, depth(a)) - Math.min(8190, depth(b)) || a - b : a - b;
    const expected = entries.slice().sort(compare);
    const data = new Uint32Array(2 * n + 3);
    for (let i = 0; i < n; i += run) data.set(entries.slice(i, i + run).sort(compare), 3 + i);
    let src = 3;
    for (let width = run; width < n; width *= 2) {
      const dst = src === 3 ? 3 + n : 3;
      execute(
        `
        @group(0) @binding(0) var<storage,read> tile_bounds: array<vec4<u32>>;
        @group(0) @binding(1) var<storage,read_write> tile_entries: array<u32>;
        ${fn(sort, 'tile_entry_after')}
        ${fn(sort, 'merge_rank')}
        ${fn(sort, 'merge_position')}
        @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
          let key = tile_entries[${src}u + gid.x];
          let pos = merge_position(${src}u, ${n}u, ${width}u, gid.x, key, ${wide});
          tile_entries[${dst}u + pos] = key;
        }
      `,
        [bounds, data],
        n,
      );
      src = dst;
    }
    expect(Array.from(data.slice(src, src + n))).toEqual(expected);
  });

  it('reports full demand and measures missing writes independently of excess writes', () => {
    const counts = new Uint32Array([4096, 0, 4000, 97, 65536, 1025]);
    const offsets = new Uint32Array([0, 4096, deferred]);
    expect(summariseTiles(counts, new Uint32Array([4096, 4097, 66561]), offsets)).toMatchObject({
      maxTileDemand: 66561,
      overflowTiles: 2,
      rejectedPairs: 0,
      excessPairs: 0,
      spillTiles: 1,
      mergePasses: 7,
    });
    expect(summariseTiles(counts, new Uint32Array([4098, 4095, 66561]), offsets)).toMatchObject({
      rejectedPairs: 2,
      excessPairs: 2,
    });
  });
});

it('assigns point flux conservatively across tile boundaries', () => {
  const weights = new Float32Array(65);
  const code = fn(raster, 'stellar_weight') + `
    @group(0) @binding(0) var<storage, read_write> result: array<f32>;
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) gid: vec3u) {
      let x = f32(gid.x)/64.;
      result[gid.x] = stellar_weight(-1.-x) + stellar_weight(-x)
                    + stellar_weight(1.-x) + stellar_weight(2.-x);
    }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 65, { 0: [weights] });
  for (const weight of weights) expect(weight).toBeCloseTo(1, 6);
});

it('scatters each clipped row once across lane, group and slot boundaries', () => {
  // One more column than lanes, one more primitive than a dispatch block.
  // Exercise the real index arithmetic and atomic cursors without assuming
  // anything about the order in which invocations reserve slots.
  const count = 65, width = 17;
  const obs = new Uint32Array(64);
  new Float32Array(obs.buffer).set([width, 1, width, width * count], 32);
  obs[60] = count;
  const bounds = new Uint32Array(count * 4);
  for (let i = 0; i < count; i++) bounds.set([0x80007fff, 0x80008011, 0, 1], i * 4);
  const offsets = Uint32Array.from({length: width}, (_, i) => i * count);
  offsets[7] = deferred;
  const cursors = new Uint32Array(width);
  const entries = new Uint32Array(width * count + 1).fill(deferred);
  const unused = new Uint32Array(1);
  // wgsl_reflect iterates the characters of a single size ('64' becomes
  // 6 by 4). Spell out the two default dimensions for the interpreter.
  const code = [abi, types, slots, prefix.replace('@workgroup_size(64)', '@workgroup_size(64,1,1)')].join('\n');
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('scatter_tiles', [2,16,1], {
    0: [obs, bounds, unused, offsets, unused, cursors, entries, unused, unused, new Float32Array(3)],
  });
  for (let i = 0; i < width; i++) {
    expect(cursors[i]).toBe(i === 7 ? 0 : count);
    const row = entries.slice(i * count, (i+1) * count).sort();
    expect(row).toEqual(Uint32Array.from({length: count}, (_, j) => i === 7 ? deferred : j));
  }
  expect(entries.at(-1)).toBe(deferred);
});

it('scatters Gaussian axes once across clipped tiles without touching the counts', () => {
  // A 2 by 1 grid. X spans the second tile only, Y crosses both image edges.
  // Five count/counter words precede the two sixteen-sample axis ranges.
  const obs = new Uint32Array(64);
  new Float32Array(obs.buffer).set([2, 1, 2, 1], 32);
  obs[60] = 1;
  const bounds = new Uint32Array([0x7fff8001, 0x80018003, 0, 2 | 8]);
  const prim = new Float32Array(20);
  prim.set([23.5, 7.5, -4]);
  prim.set([5-16, 21], 12);
  const cache = new Uint32Array(38).fill(deferred);
  const unused = new Uint32Array(1);
  const code = [abi, types, slots, prefix.replace('@workgroup_size(64)', '@workgroup_size(64,1,1)')].join('\n');
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('scatter_tiles', [1, 32, 1], {
    0: [obs, bounds, cache, new Uint32Array(2), unused, new Uint32Array(2), new Uint32Array(1), unused, prim, new Float32Array(3)],
  });
  const weights = new Float32Array(cache.buffer);
  expect(cache.slice(0, 5).every(x => x === deferred)).toBe(true);
  expect(cache[37]).toBe(deferred);
  expect(weights.slice(5, 21)).toEqual(weights.slice(21, 37));
  expect(weights[12]).toBeCloseTo(.198953, 5); // 2 erf(0.5 / (4 sqrt(2)))
  expect(weights[5]).toBeLessThan(weights[12]!);
});

it('keeps spill scratch off every list retained for a later march', () => {
  const out = new Uint32Array(4);
  execute(`
    ${fn(prefix, 'retained_words')}
    ${fn(prefix, 'spill_workers')}
    @group(0) @binding(0) var<storage,read_write> out: array<u32>;
    @compute @workgroup_size(1) fn main() {
      out[0] = retained_words(16u, 16u, 4u);
      out[1] = spill_workers(4u, 16u-out[0], 20u);
      out[2] = retained_words(128u, 18002u, 9001u);
      out[3] = retained_words(128u, 20000u, 100u);
    }`, [out]);
  expect([...out]).toEqual([8, 1, 0, 128]);
  expect(raster).toContain('let off = start + wid.x');
});
