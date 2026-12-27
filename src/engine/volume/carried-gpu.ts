/** Carried gas (carried.ts) in the scene's octree and in the texture of small 3d tiles (carried.wgsl reads both). */
import { CARRY_GRID, CARRY_STORED, type CarriedField } from './carried';
import { VT_LEVEL_BIAS } from '../../universe/web/lattice';
import { packSlotWord, VT_NO_SLOT, VtKey, VtNodeWord } from './layout';
import type { V3, VtContent } from './tree/residency';
import { SUM_AT, type VtTiles } from './tree/tiles';
import { floatBits, type VtTree } from './tree';

export interface HaloBound { c: V3; r: number; z: number }
const inHalo = (halo: HaloBound, lo: V3, e: number) => {
  const d = [0, 1, 2].map(k => Math.max(lo[k]! - halo.c[k]!, 0, halo.c[k]! - lo[k]! - e));
  return (d[0]! ** 2 + d[1]! ** 2) / halo.r ** 2 + d[2]! ** 2 / halo.z ** 2 < 1;
};
/** The cells that hold bricks, at their own level and at every coarser one. */
function pyramid(f: CarriedField) {
  const levels = new Map<number, Set<string>>();
  let cells = [...new Set(Array.from({ length: f.cells.length / 3 }, (_, i) => f.cells.subarray(3 * i, 3 * i + 3).join()))];
  for (let l = f.level; l >= f.level - 16; l--) {
    levels.set(l, new Set(cells));
    cells = [...new Set(cells.map(c => c.split(',').map(x => Math.floor(+x / 2)).join()))];
  }
  return levels;
}

export function carriedContent(f: CarriedField, halo: HaloBound): VtContent {
  const levels = pyramid(f);
  const brick = (lo: V3, e: number) => {
    // The level of a box from its edge: an edge halves with each.
    const level = f.level - Math.round(Math.log2(e / f.edge));
    return !!levels.get(level)?.has(lo.map(x => Math.round(x / e)).join());
  };
  return {
    holds: (lo, e) => brick(lo, e) || inHalo(halo, lo, e),
    level: (lo, e) => brick(lo, e) ? f.level : -1,
    full: () => true,
  };
}

/** VtSystem.key of a galaxy with carried gas: whether its young need no weight, one over all its gas (negative where the old stars stay), how far it reaches from the core, and the level of its bricks. */
export function carriedKey(f: CarriedField): [number, number, number, number] {
  const key: [number, number, number, number] = [0, 0, 0, 0];
  key[VtKey.born] = f.born ? 1 : 0; key[VtKey.gas] = floatBits((f.starsStay ? -1 : 1) / Math.max(f.given, 1e-30)); key[VtKey.level] = f.level + VT_LEVEL_BIAS;
  key[VtKey.reach] = floatBits(Math.hypot(...[0, 1, 2].map(k => Math.max(Math.abs(f.lo[k]!), Math.abs(f.hi[k]!)))));
  return key;
}

/** Split the galaxy's nodes down to its bricks and write each brick's place into its node. */
export function hangBricks(tree: VtTree, system: number, f: CarriedField, first: number, halo: HaloBound): void {
  const at = new Map<string, number>();
  for (let i = 0; i < f.cells.length / 3; i++) at.set(f.cells.subarray(3 * i, 3 * i + 3).join(), i);
  const levels = pyramid(f), { first: root, dims } = tree.roots[system]!;
  const visit = (n: number) => {
    const level = tree.level(n), key = tree.cell(n).join();
    if (!levels.get(level)?.has(key)) {
      const { lo, edge } = tree.box(n);
      if (!inHalo(halo, lo, edge)) tree.setWord(n, VtNodeWord.dust, packSlotWord(VT_NO_SLOT, { empty: true }));
      return;
    }
    if (level === f.level) { tree.setWord(n, VtNodeWord.carried, 1 + first + at.get(key)!); return; }
    const c = tree.split(n);
    if (!c) return;
    for (let o = 0; o < 8; o++) visit(c + o);
  };
  for (let i = 0; i < dims[0] * dims[1] * dims[2]; i++) visit(root + i);
}

/** All bricks of a scene in one upload, written again whenever the tiles get a new texture. */
export class CarriedBricks {
  private at = -1;
  private constructor(readonly first: number[], private data: Uint16Array<ArrayBuffer>, private layers: number) {}
  static of(fields: (CarriedField | undefined)[]): CarriedBricks | null {
    let n = 0;
    const first = fields.map(f => { const at = n; n += (f?.cells.length ?? 0) / 3; return at; });
    if (!n) return null;
    const S = CARRY_STORED, [gx, gy] = CARRY_GRID, wide = 2 * S * gx, deep = S * gy, layers = Math.ceil(n / (gx * gy));
    const data = new Uint16Array(4 * wide * deep * S * layers), row = 4 * S;
    fields.forEach((f, g) => {
      for (let i = 0; f && i < f.cells.length / 3; i++) {
        const s = first[g]! + i, x = s % gx * 2 * S, y = Math.floor(s / gx) % gy * S, z = Math.floor(s / (gx * gy)) * S;
        for (let k = 0; k < 2; k++) for (let c = 0; c < S; c++) for (let b = 0; b < S; b++) {
          const from = 4 * S * S * S * (2 * i + k) + row * (b + S * c);
          data.set(f.texels.subarray(from, from + row), 4 * (x + k * S + wide * (y + b + deep * (z + c))));
        }
      }
    });
    return new CarriedBricks(first, data, layers);
  }
  get bytes(): number { return this.data.byteLength; }
  keep(device: GPUDevice, tiles: VtTiles): void {
    const S = CARRY_STORED, size = [2 * S * CARRY_GRID[0], S * CARRY_GRID[1], S * this.layers] as const;
    tiles.room([size[0], size[1], SUM_AT + size[2]]);
    if (this.at === tiles.version) return;
    this.at = tiles.version;
    device.queue.writeTexture({ texture: tiles.texture, origin: [0, 0, SUM_AT] }, this.data, { bytesPerRow: 8 * size[0], rowsPerImage: size[1] }, [...size]);
  }
}
