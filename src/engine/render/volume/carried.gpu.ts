import { CARRY_GRID, CARRY_STORED, type CarriedField } from '../../../makers/cosmos/galaxy/scene/carried';
import { type VtTiles } from './tree/tiles.gpu';
import { SUM_AT } from './tree/stir';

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
