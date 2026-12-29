import { DIR_AXES, DIR_ROWS } from '../../src/photometric/volume/dust-ir';
// A small synthetic tree for the VolumeSampler v1 unit tests: one tilted,
// scaled system with full, flat, inherited and missing bricks, light bricks,
// a cavity and named clouds. Atlas values are smooth functions, f16-rounded.
import { f32ToF16Bits } from '../../src/photometric/types';
import { vtRootLevel } from '../../src/photometric/volume/lattice';
import {
  VT_FRAME_ROWS, VT_GAS_BLOCK_ROWS, VT_LIGHT_ROWS, VT_NO_SLOT, VT_PRIM_FLOATS, VT_SYSTEM_ROWS, VtNodeWord, VtPrimKind, packSlotWord,
} from '../../src/photometric/volume/layout';
import { VtTree, floatBits, packPrim } from '../../src/photometric/volume/tree';
import { VT_FILL_COMP_FLOATS, vtFillComp, vtSystemComps } from '../../src/photometric/volume/fill-tables';
import type { VtTwinTree, V3 } from '../../src/photometric/volume/sample-twin';

export function f16(x: number) {
  const h = f32ToF16Bits(x), s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  return e === 0 ? s * m * 2 ** -24 : s * (1 + m / 1024) * 2 ** (e - 15);
}

/** Synthetic gas maps (closed form, so the WGSL test host can mirror it): vt-sample-twin.test.ts GAS_TEXEL_WGSL. */
export const GAS_LEVELS = 7;
/** Map texels per side (the fixture's gas block geometry: 64 x 64). */
export const GAS_N = 64;
export function gasTexel(layer: number, lod: number, i: number, j: number): [number, number, number, number] {
  const f = (x: number) => Math.fround(x);
  if (layer % 2 === 0) return [f(1 + 0.3 * Math.sin(0.2 * i + 0.1 * j + lod)), f(0.6 + 0.2 * Math.cos(0.15 * j)), f(0.9 + 0.1 * Math.sin(0.05 * i * j)), f(0.25 + 0.01 * i)];
  return [f(0.004 * Math.sin(0.3 * j) + 0.001 * lod), f(0.1), f(0.35), f(0.2 + 0.05 * Math.cos(0.25 * i))];
}
export const GAS_TEXEL_WGSL = `fn vt_gas_texel(layer: u32, lod: i32, i: vec2i) -> vec4f {
  let x = f32(i.x); let y = f32(i.y); let l = f32(lod);
  if (layer % 2u == 0u) { return vec4f(1.0 + 0.3 * sin(0.2 * x + 0.1 * y + l), 0.6 + 0.2 * cos(0.15 * y), 0.9 + 0.1 * sin(0.05 * x * y), 0.25 + 0.01 * x); }
  return vec4f(0.004 * sin(0.3 * y) + 0.001 * l, 0.1, 0.35, 0.2 + 0.05 * cos(0.25 * x));
}
fn vt_gas_levels() -> u32 { return ${GAS_LEVELS}u; }
fn vt_gas_bilinear(layer: u32, lod: i32, n: vec2i, u: f32, v: f32) -> vec4f {
  let x = clamp(u * f32(n.x) - 0.5, 0.0, f32(n.x - 1));
  let y = v * f32(n.y) - 0.5;
  let i = min(i32(floor(x)), max(n.x - 2, 0));
  let jf = floor(y);
  let fx = x - f32(i);
  let fy = y - jf;
  let j0 = ((i32(jf) % n.y) + n.y) % n.y;
  let j1 = (j0 + 1) % n.y;
  let i1 = min(i + 1, n.x - 1);
  let a = mix(vt_gas_texel(layer, lod, vec2i(i, j0)), vt_gas_texel(layer, lod, vec2i(i, j1)), fy);
  let b = mix(vt_gas_texel(layer, lod, vec2i(i1, j0)), vt_gas_texel(layer, lod, vec2i(i1, j1)), fy);
  return mix(a, b, fx);
}
// Hardware trilinear (sample-twin.ts gasDirect): two box mips, bilinear each.
fn vt_gas_sample(layer: u32, u: f32, v: f32, lod: f32) -> vec4f {
  let levels = vt_gas_levels();
  let l0 = u32(floor(lod));
  let l1 = min(l0 + 1u, levels - 1u);
  let f = lod - f32(l0);
  var r = vec4f(0.0);
  for (var k = 0u; k < 2u; k++) {
    let l = select(l0, l1, k == 1u);
    let w = select(1.0 - f, f, k == 1u);
    if (w <= 0.0) { continue; }
    let n = vec2i(i32(max(1.0, floor(${GAS_N}.0 / exp2(f32(l))))), i32(max(1.0, floor(${GAS_N}.0 / exp2(f32(l))))));
    r += vt_gas_bilinear(layer, i32(l), n, u, v) * w;
  }
  return r;
}`;

/** A synthetic dust IR table on the SED grid (dust-ir.ts layout). */
export function dustIrFixture(): Float32Array {
  const t = new Float32Array(4 * DIR_ROWS);
  const q = [0.0047, 0.0112, 0.0177, 0.0319, 0.0458], u = [-1, -0.69897, -0.39794, -0.1549, 0, 0.30103, 0.60206, 0.90309, 1.17609, 1.39794];
  for (let iu = 0; iu < u.length; iu++) for (let iq = 0; iq < q.length; iq++) t.set([0.1 + 0.01 * iu, 0.2 + 0.03 * iq, 0.3 + 0.002 * iu * iq, 0], 4 * (iu * q.length + iq));
  q.forEach((x, k) => { t[4 * DIR_AXES + k] = x; });
  u.forEach((x, k) => { t[4 * (DIR_AXES + 2) + k] = x; });
  t.set([4.47e-24, q.length, u.length, 0], 4 * (DIR_AXES + 5));
  return t;
}

export function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

export interface Fixture { tree: VtTree; twin: VtTwinTree; prims: Float32Array; tables: Float32Array; missNode: number }

/** pose: where the galaxy stands; structure: strength of the dust pattern (off by default: GAMER hashing is GPU-only). */
export function buildFixture(pose?: { rotation: number[]; scale: number; translation: V3 }, structure = 0): Fixture {
  const tree = new VtTree();
  const half = 3.2;
  const root = vtRootLevel(half);
  const th = 0.3, c = Math.cos(th), s = Math.sin(th);
  const sys = tree.addSystem({
    // R = Rx(asin 0.28) Rz(0.3), orthonormal.
    rotation: [c, -s, 0, s * 0.96, c * 0.96, -0.28, s * 0.28, c * 0.28, 0.96],
    scale: 1.25, translation: [0.4, -0.3, 0.05], ...pose,
    aabbLo: [-half, -half, -0.8], aabbHi: [half, half, 0.8], rootLevel: root, maxLevel: root + 4, kpcPerUnit: 4.7,
    tableRow: VT_FRAME_ROWS, lightRow: VT_FRAME_ROWS + VT_SYSTEM_ROWS,
  });
  void sys;
  const { first, dims } = tree.roots[0]!;
  const nRoot = dims[0] * dims[1] * dims[2];
  // Full bricks on every root node; split two roots; children: flat, inherited, missing, full.
  let slot = 0;
  for (let i = 0; i < nRoot; i++) tree.setWord(first + i, VtNodeWord.dust, packSlotWord(slot++, { resident: true }));
  const splitA = first + 5, splitB = first + 6;
  const ca = tree.split(splitA), cb = tree.split(splitB);
  const flatSlot = slot++;
  for (let o = 0; o < 8; o++) {
    const n = ca + o;
    if (o < 3) tree.setWord(n, VtNodeWord.dust, packSlotWord(flatSlot, { sub: o, flat: true, resident: true }));
    else if (o === 3) tree.setWord(n, VtNodeWord.dust, packSlotWord(slot++, { resident: false })); // content miss
    else if (o === 4) tree.setWord(n, VtNodeWord.dust, packSlotWord(slot++, { resident: true }));
    else tree.setWord(n, VtNodeWord.dust, packSlotWord(VT_NO_SLOT));
  }
  const cc = tree.split(cb + 2);
  for (let o = 0; o < 8; o++) tree.setWord(cc + o, VtNodeWord.dust, packSlotWord(o % 2 ? VT_NO_SLOT : slot++, { resident: true }));
  // Light bricks: roots full, splitA's children flat pairs.
  for (let i = 0; i < nRoot; i++) tree.setWord(first + i, VtNodeWord.light, packSlotWord(i, { resident: true }));
  for (let o = 0; o < 2; o++) tree.setWord(ca + o, VtNodeWord.light, packSlotWord(nRoot, { sub: o, flat: true, resident: true }));
  // Scales and prims on some nodes.
  for (let n = 0; n < tree.count; n++) tree.setWord(n, VtNodeWord.scaleDust, floatBits(0.5 + (n % 7) * 0.25));
  const prims = new Float32Array(4 * VT_PRIM_FLOATS);
  packPrim(prims, 0, { centre: [0.3, 0.2, 0.01], kind: VtPrimKind.CAVITY, params: [0.25, 0.3, 0.2, 0.05], params2: [0.1, 0.04, 0, 0],
    rows: [[0.8, 1.6, 0.9], [0.3, 0.012, 0], [0.02, 0.05, 0.12]] });  // solar layer: amplitudes, plane z, heights
  packPrim(prims, 1, { centre: [-1.2, -0.9, -0.01], kind: VtPrimKind.CAVITY, params: [0.3, 0.2, 0.2, 0], params2: [0.2, 0.05, 0, 0],
    rows: [[0.5, 1.1, 0.7], [0.2, -0.008, 0], [0.025, 0.06, 0.1]] });
  packPrim(prims, 2, { centre: [-0.5, 0.6, 0.0], kind: VtPrimKind.CLOUD, rows: [[20, 0, 0], [0, 30, 0], [0, 0, 50]], params: [3.0, 0.1, 0, 0] });
  packPrim(prims, 3, { centre: [0.9, -0.4, 0.02], kind: VtPrimKind.CLOUD, rows: [[14, 3, 0], [-2, 18, 1], [0, 0, 40]], params: [1.5, 0.08, 0, 0] });
  for (let n = 0; n < tree.count; n++) tree.setWord(n, VtNodeWord.prims, (0 | (4 << 20)) >>> 0);
  // Tables: frame block, system block, light groups.
  const gasBlock = VT_FRAME_ROWS + VT_SYSTEM_ROWS + VT_LIGHT_ROWS;
  const rows = gasBlock + VT_GAS_BLOCK_ROWS;
  const tables = new Float32Array(4 * rows);
  const setRow = (r: number, v: number[]) => tables.set(v, 4 * r);
  setRow(0, [1.3, 1.0, 0.75, 1.0]);
  setRow(1, [0.62, 0.6, 0.57, 1.4]);
  setRow(2, [0.55, 0.5, 0.45, 8]);
  // A_bol, c_F (absorbed power per gram per unit light-group flux), q_PAH, IR on; multiple-scatter boost.
  setRow(3, [1.0, 600, 0.025, 1]);
  setRow(4, [1.1, 0, 0, 0]);
  const S = VT_FRAME_ROWS;
  // DustFieldParams with structure off (shape.x = 0): GAMER hashing is GPU-only.
  setRow(S + 0, [0.075, 2, 0.8, 1]); setRow(S + 1, [structure, 0.2, 0, 0]); setRow(S + 2, [0.137, 0.611, 0.293, 0]);
  setRow(S + 7, [2, 0.27, 0.7, 0]);
  for (let i = 0; i < 16; i++) tables[4 * (S + 8) + i] = 0.1 * Math.log(1 + i);
  setRow(S + 12, [1, 3, 4.7, 0.8]);
  setRow(S + 13, [0.01, Math.log(4 / 0.01), 64, 0.06]);
  setRow(S + 14, [0.12, 2.5, root, root + 4]);
  setRow(S + 16, [-3, 3e6, -3.5, 1e7]);
  for (let k = 0; k < 64; k++) {
    setRow(S + 17 + 2 * k, [0.012 + 0.0002 * k, 0.025 + 0.0003 * k, 0.05 + 0.0004 * k, 0.1 * k]);
    setRow(S + 18 + 2 * k, [1.2, 1.0, 0.3, 0.5]);
  }
  // Gas block (GasMapParams): 64 x 64 maps, arm-phase rows; one rigid component.
  setRow(gasBlock, [0.01, Math.log(4 / 0.01), 64, 64]);
  for (let k = 0; k < 64; k++) {
    setRow(gasBlock + 4 + 2 * k, [0.012 + 0.0002 * k, 0.025 + 0.0003 * k, 0.05 + 0.0004 * k, 0.05 * k]);
    setRow(gasBlock + 5 + 2 * k, [1.2, 1.0, 0.3, 0.5]);
  }
  const comps = new Float32Array(VT_FILL_COMP_FLOATS);
  vtFillComp(comps, 0, { rotation: [Math.cos(0.1), -Math.sin(0.1), 0, Math.sin(0.1), Math.cos(0.1), 0, 0, 0, 1], scale: 1, centre: [0.05, -0.02, 0.003], layer: 0, primary: true });
  vtSystemComps(tables.subarray(4 * S, 4 * (S + VT_SYSTEM_ROWS)), comps, () => gasBlock);
  const L = VT_FRAME_ROWS + VT_SYSTEM_ROWS;
  for (let g = 0; g < 8; g++) {
    setRow(L + 2 * g, [Math.cos(g) * 1.5, Math.sin(g) * 1.5, 0.02 * g, 0.2 + 0.05 * g]);
    setRow(L + 2 * g + 1, [1 + g, 1.5 + 0.5 * g, 2 - 0.1 * g, 4 + g]);
  }
  const atlas = (sd: V3, stored: number, fn: (x: number, y: number, z: number) => number[]) => {
    const dims = sd.map(d => d * stored) as V3;
    const data = new Float32Array(4 * dims[0] * dims[1] * dims[2]);
    for (let z = 0; z < dims[2]; z++) for (let y = 0; y < dims[1]; y++) for (let x = 0; x < dims[0]; x++) {
      const v = fn(x, y, z), b = 4 * (x + dims[0] * (y + dims[1] * z));
      for (let ch = 0; ch < 4; ch++) data[b + ch] = f16(v[ch]!);
    }
    return { dims, data };
  };
  const sd: V3 = [6, 6, 2];
  const twin: VtTwinTree = {
    systems: tree.systemBuffer(), nodes: tree.nodeBuffer().slice(), prims, tables,
    frame: { pix: [1e-3, 1e-5, 0, 0], systems: 1 },
    atlas: {
      c0: atlas(sd, 18, (x, y, z) => [1 + Math.sin(0.3 * x), 0.5 + 0.4 * Math.cos(0.2 * y), 0.8 + 0.1 * Math.sin(0.5 * z + x), 0.2 + 0.01 * y]),
      c1: atlas(sd, 18, (x, y, z) => [0.3 + 0.2 * Math.sin(0.1 * x * y), 0.01 + 0.001 * z, 0.5 + 0.3 * Math.cos(0.4 * x), 0.05 + 0.02 * Math.sin(y)]),
      c2: atlas(sd, 18, (x, y, z) => [0.06 * (z % 18 - 9) / 9 + 0.003 * Math.sin(x), 1 + 0.1 * Math.sin(0.2 * y), 8.5 + 0.01 * x, 0.1 + 0.002 * y]),
      l0: atlas([4, 4, 2], 10, (x, y, z) => [0.1 * x, 0.05 * y, 0.2 + 0.01 * z, 0.3]),
      l1: atlas([4, 4, 2], 10, (x, y, z) => [0.02 * (x + y), 0.4, 0.1 * Math.sin(z), 0.05 * x]),
    },
    gas: { levels: GAS_LEVELS, texel: gasTexel },
    dustIr: dustIrFixture(),
  };
  return { tree, twin, prims, tables, missNode: ca + 3 };
}
