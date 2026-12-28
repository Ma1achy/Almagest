import { retire } from '../../gpu/memory/retired.gpu';
import { STIR_TEXELS, STIR_TILES, stirReady, heldStir } from './stir';

type Size = readonly [number, number, number];
export class VtTiles {
  texture: GPUTexture;
  version = 0;
  private size: Size = [STIR_TEXELS * STIR_TILES, STIR_TEXELS, STIR_TEXELS];
  readonly ready: Promise<void>;
  private gone = false;
  constructor(private device: GPUDevice) {
    this.texture = this.make();
    this.ready = heldStir() ? Promise.resolve() : stirReady().then(() => { if (!this.gone) this.write(); });
  }
  room(size: Size) {
    if (size.every((x, i) => x <= this.size[i]!)) return;
    this.size = [Math.max(size[0], this.size[0]), Math.max(size[1], this.size[1]), Math.max(size[2], this.size[2])];
    const old = this.texture, d = this.device, enc = d.createCommandEncoder({ label: 'small 3d tiles' });
    this.texture = this.make(false);
    enc.copyTextureToTexture({ texture: old }, { texture: this.texture }, [old.width, old.height, old.depthOrArrayLayers]);
    d.queue.submit([enc.finish()]);
    retire(d, old);
    this.version++;
  }
  private make(fill = true) {
    const t = this.device.createTexture({ label: 'small 3d tiles', size: [...this.size], dimension: '3d', format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC });
    if (heldStir() && fill) this.write(t);
    return t;
  }
  private write(texture = this.texture) {
    const n = STIR_TEXELS;
    this.device.queue.writeTexture({ texture }, heldStir()!.texels, { bytesPerRow: 8 * n * STIR_TILES, rowsPerImage: n }, [n * STIR_TILES, n, n]);
  }
  destroy() { this.gone = true; this.texture.destroy(); }
}
