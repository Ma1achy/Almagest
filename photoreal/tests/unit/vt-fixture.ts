// A small synthetic tree for the VolumeSampler v1 unit tests: one tilted,
// scaled system with full, flat, inherited and missing bricks, light bricks,
// a cavity and named clouds. Atlas values are smooth functions, f16-rounded.
import { f32ToF16Bits } from '../../src/photometric/types';
import { vtRootLevel } from '../../src/photometric/volume/lattice';
import {
  VT_FRAME_ROWS, VT_LIGHT_ROWS, VT_NO_SLOT, VT_PRIM_FLOATS, VT_SYSTEM_ROWS, VtNodeWord, VtPrimKind, packSlotWord,
} from '../../src/photometric/volume/layout';
import { VtTree, floatBits, packPrim } from '../../src/photometric/volume/tree';
import type { VtTwinTree, V3 } from '../../src/photometric/volume/sample-twin';

export function f16(x: number) {
  const h = f32ToF16Bits(x), s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  return e === 0 ? s * m * 2 ** -24 : s * (1 + m / 1024) * 2 ** (e - 15);
}

export function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

export interface Fixture { tree: VtTree; twin: VtTwinTree; prims: Float32Array; tables: Float32Array; missNode: number }

export function buildFixture(): Fixture {
  const tree = new VtTree();
  const half = 3.2;
  const root = vtRootLevel(half);
  const th = 0.3, c = Math.cos(th), s = Math.sin(th);
  const sys = tree.addSystem({
    // R = Rx(asin 0.28) Rz(0.3), orthonormal.
    rotation: [c, -s, 0, s * 0.96, c * 0.96, -0.28, s * 0.28, c * 0.28, 0.96],
    scale: 1.25, translation: [0.4, -0.3, 0.05],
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
  const rows = VT_FRAME_ROWS + VT_SYSTEM_ROWS + VT_LIGHT_ROWS;
  const tables = new Float32Array(4 * rows);
  const setRow = (r: number, v: number[]) => tables.set(v, 4 * r);
  setRow(0, [1.3, 1.0, 0.75, 1.0]);
  setRow(1, [0.62, 0.6, 0.57, 1.4]);
  setRow(2, [0.55, 0.5, 0.45, 8]);
  setRow(3, [0.01, 0.02, 0.05, 0]);
  const S = VT_FRAME_ROWS;
  // DustFieldParams with structure off (shape.x = 0): GAMER hashing is GPU-only.
  setRow(S + 0, [0.075, 2, 0.8, 1]); setRow(S + 1, [0, 0.2, 0, 0]); setRow(S + 2, [0.137, 0.611, 0.293, 0]);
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
  };
  return { tree, twin, prims, tables, missNode: ca + 3 };
}
