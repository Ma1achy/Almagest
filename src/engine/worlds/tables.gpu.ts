import { retire } from '../gpu/memory/retired.gpu';
import { COLUMNS, ROWS, LAYER_TEXELS, type TableRoom } from './layers';

export class BodyTables {
  texture!: GPUTexture;
  private laid = ''; private places = new Map<string, number>(); private moved = false;
  constructor(private readonly device: GPUDevice) {}
  lay(asked: readonly (readonly [name: string, layers: number])[]): boolean {
    const key = JSON.stringify(asked);
    this.moved = key !== this.laid;
    if (!this.moved) return false;
    this.laid = key; this.places.clear();
    let layers = 0;
    for (const [name, n] of asked) {
      if (this.places.has(name)) throw new Error(`Two parts keep tables under the name "${name}"`);
      this.places.set(name, layers); layers += n;
    }
    if (layers > 256) throw new RangeError(`The tables of the body trace take ${layers} layers of 256`);
    retire(this.device, this.texture);
    this.texture = this.device.createTexture({ label: 'heat of spheres', format: 'rgba32float', size: [COLUMNS, ROWS, layers], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    return true;
  }
  room(name: string): TableRoom {
    const first = this.places.get(name);
    if (first === undefined) throw new Error(`No tables were asked for under the name "${name}"`);
    return { first, fresh: this.moved, put: (layer, data) => {
      const n = data.length / 4 / LAYER_TEXELS;
      if (!Number.isInteger(n)) throw new RangeError('Tables are written in whole layers');
      this.device.queue.writeTexture({ texture: this.texture, origin: [0, 0, first + layer] }, data, n > 1 ? { bytesPerRow: COLUMNS * 16, rowsPerImage: ROWS } : { bytesPerRow: COLUMNS * 16 }, n > 1 ? [COLUMNS, ROWS, n] : [COLUMNS, ROWS]);
    }, few: (layer, data) => {
      const n = data.length / 4;
      if (!Number.isInteger(n) || n > COLUMNS) throw new RangeError('A few texels are at most one row');
      this.device.queue.writeTexture({ texture: this.texture, origin: [0, 0, first + layer] }, data, {}, [n, 1]);
    } };
  }
  destroy(): void { this.texture?.destroy(); }
}
