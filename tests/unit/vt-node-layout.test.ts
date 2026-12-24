// VolumeSampler v1 layouts: the WGSL structs and bindings match volume/layout.ts and volume/bindings.ts.
import { describe, expect, test } from 'vitest';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import traverse from '../../src/shaders/photometric/volume/vt-traverse.wgsl?raw';
import { SAMPLE_WGSL as sample } from '../../src/photometric/volume/sample-wgsl';
import flow from '../../src/shaders/photometric/volume/flow.wgsl?raw';
import field from '../../src/shaders/photometric/dust-field.wgsl?raw';
import neb from '../../src/shaders/photometric/volume/vt-neb.wgsl?raw';
import dustIr from '../../src/shaders/photometric/volume/dust-ir.wgsl?raw';
import { CLIPMAP_CELL } from '../../src/photometric/generated/config';
import { VT_COMP_ROWS, VT_FRAME_BYTES, VT_GROUP, VT_NEB_FRAME_BYTES, VT_NEB_ROWS, VT_STATS_BYTES, VT_BINDINGS } from '../../src/photometric/volume/bindings';
import { GAS_PARAM_VEC4, GAS_TABLE } from '../../src/photometric/physics/dust/gas-maps';
import { VT_ANCHOR_ROWS, VT_BAND_ROWS, VT_FRAME_ROWS, VT_FRAME_SIZES, VT_SYS_SIZES, VtFrameRow, VT_SYSTEM_ROWS, VT_COMP_ROWS_SYS, VT_GAS_BLOCK_ROWS, VT_MAX_COMP, VT_NODE_BYTES, VT_PRIM_BYTES, VT_SYSTEM_BYTES, VtNodeWord, VtPrimKind, VtSysRow, VtSystemFloat } from '../../src/photometric/volume/layout';
import { VT_LEVEL_BIAS } from '../../src/photometric/volume/lattice';

const code = [field, traverse, neb, dustIr, sample].map(s => s.replace(/^\/\/\s*#import.*$/gm, '')).join('\n');
const reflect = new WgslReflect(code);
const struct = (n: string) => reflect.structs.find(s => s.name === n)!;

describe('VolumeSampler v1 layout', () => {
  test('struct sizes', () => {
    expect(struct('VtNode').size).toBe(VT_NODE_BYTES);
    expect(VT_NODE_BYTES).toBe(80);
    expect(struct('VtSystem').size).toBe(VT_SYSTEM_BYTES);
    expect(struct('VtPrim').size).toBe(VT_PRIM_BYTES);
    expect(VT_PRIM_BYTES).toBe(96);
    expect(struct('VtFrame').size).toBe(VT_FRAME_BYTES);
    expect(struct('VtStats').size).toBe(VT_STATS_BYTES);
    expect(struct('NebFrame').size).toBe(VT_NEB_FRAME_BYTES);
    expect(struct('VtPrimHit').members.map(m => m.name)).toEqual(['t', 'tau_v', 'j_rec', 'kind', 'prim']);
  });
  test('member offsets match the CPU packing', () => {
    const node = struct('VtNode').members;
    const off = (m: { name: string; offset: number }[], n: string) => m.find(x => x.name === n)!.offset;
    expect(off(node, 'child') / 4).toBe(VtNodeWord.child);
    expect(off(node, 'dust') / 4).toBe(VtNodeWord.dust);
    expect(off(node, 'prims') / 4).toBe(VtNodeWord.prims);
    expect(off(node, 'scale_dust') / 4).toBe(VtNodeWord.scaleDust);
    expect(off(node, 'stars') / 4).toBe(VtNodeWord.stars);
    expect(off(node, 'sum') / 4).toBe(VtNodeWord.sum);
    const sys = struct('VtSystem').members;
    for (const [n, k] of [['local_from_view', 'localFromView'], ['view_from_local', 'viewFromLocal'], ['aabb_lo', 'aabbLo'],
      ['aabb_hi', 'aabbHi'], ['root', 'root'], ['root_lo', 'rootLo'], ['tables', 'tables'], ['key', 'key']] as const) {
      expect(off(sys, n) / 4, n).toBe(VtSystemFloat[k]);
    }
  });
  test('VtPhys carries the population amendments (A1: mh, 8 formed-mass bins)', () => {
    const phys = struct('VtPhys').members.map(m => m.name);
    expect(phys).toEqual(['p', 'sys', 'kappa', 'kappa_clumped', 'kappa_halo', 's2', 'phi', 'mass', 'mh', 'neb']);
  });
  test('every row of the system block has one owner', () => {
    // Rows each part takes. Two branches once both took row 169, and git merged them without a conflict.
    const owners = (first: Record<string, number>, size: Record<string, number>, rows: number) => {
      const owner = Array.from({ length: rows }, () => [] as string[]);
      for (const [name, at] of Object.entries(first)) for (let i = 0; i < size[name]!; i++) owner[at + i]!.push(name);
      expect(owner.flatMap((names, row) => names.length === 1 ? [] : [`${row}: ${names.join(' and ') || 'nobody'}`])).toEqual([]);
      return owner;
    };
    const owner = owners(VtSysRow, VT_SYS_SIZES, VT_SYSTEM_ROWS);
    owners(VtFrameRow, VT_FRAME_SIZES, VT_FRAME_ROWS);
    for (const [name, part] of [['REGIONS', 'regions'], ['PLACES', 'places'], ['SHELLS', 'shells']] as const)
      expect(Number(new RegExp(`const VT_FRAME_${name}: u32 = (\\d+)u;`).exec(traverse)![1]), name).toBe(VtFrameRow[part]);
    // Each constant names the first row of its part, but the cell, which lies inside the anchor.
    for (const [name, part] of [['NEB', 'neb'], ['GAS', 'gasRows'], ['COMP', 'comps'], ['BANDS', 'bands'], ['COLOUR', 'colours'], ['HII', 'hii'], ['ANCHOR', 'anchor']] as const)
      expect(Number(new RegExp(`const VT_SYS_${name}: u32 = (\\d+)u;`).exec(traverse)![1]), name).toBe(VtSysRow[part]);
    // The shader's constants for the same rows lie in the same parts.
    const parts = { NEB: 'neb', GAS: 'gasRows', COMP: 'comps', BANDS: 'bands', COLOUR: 'colours', HII: 'hii', ANCHOR: 'anchor', CELL: 'anchor' };
    const rows = [...traverse.matchAll(/const VT_SYS_(\w+): u32 = (\d+)u;/g)].map(m => [m[1]!, owner[Number(m[2])]![0]]);
    expect(Object.fromEntries(rows)).toEqual(parts);
  });
  test('bindings and constants', () => {
    const bound = new Map<string, number>();
    for (const v of [...reflect.storage, ...reflect.uniforms, ...reflect.textures, ...reflect.samplers]) {
      expect(v.group).toBe(VT_GROUP);
      bound.set(v.name, v.binding);
    }
    const names: Record<Exclude<keyof typeof VT_BINDINGS, 'hii' | 'shell'>, string> = {
      systems: 'vt_systems', nodes: 'vt_nodes', prims: 'vt_prims_buf', tables: 'vt_tables', ssp: 'vt_ssp',
      frame: 'vt_frame', c1: 't_c1', s0: 't_s0', s1: 't_s1', s2: 't_s2',
      sampler: 's_vt', gamerLut: 't_gamer_lut', stats: 'vt_stats', s3: 't_s3',
      comp: 'vt_comp', neb: 'vt_neb', nebFrame: 'u_neb', gas: 't_gas', gasSampler: 's_gas', dustIr: 'vt_dust_ir', tiles: 't_tiles',
    };
    for (const [k, n] of Object.entries(names)) expect(bound.get(n), n).toBe(VT_BINDINGS[k as keyof typeof VT_BINDINGS]);
    expect(Number(/const VT_CELL0: f32 = ([\d.]+);/.exec(traverse)![1])).toBe(CLIPMAP_CELL);
    expect(Number(/const VT_COMP_ROWS: u32 = (\d+)u;/.exec(traverse)![1])).toBe(VT_COMP_ROWS);
    expect(Number(/const VT_NEB_ROWS: u32 = (\d+)u;/.exec(traverse)![1])).toBe(VT_NEB_ROWS);
    expect(Number(/const VT_SYS_NEB: u32 = (\d+)u;/.exec(traverse)![1])).toBe(VtSysRow.neb);
    expect(Number(/const VT_SYS_GAS: u32 = (\d+)u;/.exec(traverse)![1])).toBe(VtSysRow.gasRows);
    expect(Number(/const VT_LEVEL_BIAS: i32 = (\d+);/.exec(traverse)![1])).toBe(VT_LEVEL_BIAS);
    expect(Number(/const VT_SYS_COMP: u32 = (\d+)u;/.exec(traverse)![1])).toBe(VtSysRow.comps);
    expect(Number(/const VT_SYS_BANDS: u32 = (\d+)u;/.exec(traverse)![1])).toBe(VtSysRow.bands);
    expect(VtSysRow.bands).toBe(VtSysRow.comps + VT_COMP_ROWS_SYS * VT_MAX_COMP);
    expect(VtSysRow.colours).toBe(VtSysRow.bands + VT_BAND_ROWS);
    for (const [name, kind] of Object.entries(VtPrimKind)) expect(Number(new RegExp(`const VT_PRIM_${name}: u32 = (\\d+)u;`).exec(name === 'FLOW' ? flow : sample)![1]), name).toBe(kind);
    expect(VT_SYSTEM_ROWS).toBe(VtSysRow.anchor + VT_ANCHOR_ROWS);
    expect(Number(/const VT_FRAME_ROWS: u32 = (\d+)u;/.exec(traverse)![1])).toBe(VT_FRAME_ROWS);
    expect(Number(/const VT_COMP_ROWS_SYS: u32 = (\d+)u;/.exec(traverse)![1])).toBe(VT_COMP_ROWS_SYS);
    expect(Number(/const VT_MAX_COMP: u32 = (\d+)u;/.exec(traverse)![1])).toBe(VT_MAX_COMP);
    expect(Number(/const VT_GAS_BLOCK: u32 = (\d+)u;/.exec(traverse)![1])).toBe(VT_GAS_BLOCK_ROWS);
    expect(Number(/const VT_GAS_HI: u32 = (\d+)u;/.exec(traverse)![1])).toBe(GAS_PARAM_VEC4);
    expect(VT_GAS_BLOCK_ROWS).toBe(GAS_PARAM_VEC4 + GAS_TABLE / 4);
  });
});
