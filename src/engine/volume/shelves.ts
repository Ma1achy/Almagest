/** An atlas of maps that is as high as the maps in it: boxes of one size stand in rows, a row is given a place when its first box is used, and the texture grows then. */
import { retire } from '../gpu/retired';

export class Shelves {
  texture: GPUTexture | null = null;
  /** Goes up with every new texture: bind groups hold the old one. */
  version = 0;
  private readonly rows = new Map<string, number>(); private height = 0;
  constructor(private readonly device: GPUDevice, private readonly label: string, private readonly width: number, private readonly layers = 1) {}
  /** Where box `i` of a kind stands. The texture has room for it after the next fit(). */
  at(kind: string, w: number, h: number, i: number): { x: number; y: number } {
    const across = Math.floor(this.width / w), row = `${kind}/${Math.floor(i / across)}`;
    let y = this.rows.get(row);
    if (y === undefined) { this.rows.set(row, y = this.height); this.height += h; }
    return { x: w * (i % across), y };
  }
  /** The texture as high as the rows named so far, in the commands of `enc`: what comes after them there reads and writes the new one. */
  fit(enc: GPUCommandEncoder): GPUTexture {
    const old = this.texture;
    if (old && old.height >= this.height) return old;
    const next = this.texture = this.device.createTexture({ label: this.label, size: [this.width, Math.max(this.height, 1), this.layers], format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC });
    this.version++;
    if (old) { enc.copyTextureToTexture({ texture: old }, { texture: next }, [old.width, old.height, this.layers]); retire(this.device, old); }
    return next;
  }
  /** Nothing in it is used any more. */
  clear(): void { this.rows.clear(); this.height = 0; if (this.texture) this.version++; retire(this.device, this.texture); this.texture = null; }
  destroy(): void { this.texture?.destroy(); this.texture = null; }
}
