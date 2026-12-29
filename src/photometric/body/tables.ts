/**
 * The one texture of small tables that the body trace reads: light by heat of its spheres first, then what its parts ask for (TracePart.tables), such as the
 * depth of rings. A part gets a run of layers and reads texels by number with `table_texel` (body/tables.wgsl); it never brings a texture of its own
 * (docs/modules.md 1.2; tests/unit/body-budget.test.ts). A layer has the size of one sphere's heat.
 */
import { retire } from '../gpu/retired';
import { COLUMNS, ROWS } from './land/heat';

/** Texels of a layer: four 32-bit numbers each, read whole and not between. */
export const LAYER_TEXELS = COLUMNS * ROWS;
/** Numbers in whole layers, the rest zero. */
export const layers = (data: Float32Array, n: number): Float32Array<ArrayBuffer> => { const out = new Float32Array(4 * LAYER_TEXELS * n); out.set(data); return out; };
/** A part's run of layers. `fresh`: nothing of what was put there before is there any more. */
export interface TableRoom { readonly first: number; readonly fresh: boolean; put(layer: number, data: Float32Array<ArrayBuffer>): void; /** The first few texels of a layer, at most a row, for numbers that change with every picture. */ few(layer: number, data: Float32Array<ArrayBuffer>): void;
  /** `n` layers made on the card, the buffer's from `first` on: rows of 80 texels, of which the last 7 are left over, as a copy wants them. */ copy(enc: GPUCommandEncoder, from: GPUBuffer, first: number, layer: number, n: number): void }

export class BodyTables {
  texture!: GPUTexture;
  private laid = ''; private places = new Map<string, number>(); private moved = false;
  constructor(private readonly device: GPUDevice) {}
  /** Lays out the runs asked for, in this order. True: the texture is another one, empty, and must be bound again. */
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
    }, copy: (enc, from, begin, layer, n) => enc.copyBufferToTexture({ buffer: from, offset: 16 * 80 * ROWS * begin, bytesPerRow: 16 * 80, rowsPerImage: ROWS }, { texture: this.texture, origin: [0, 0, first + layer] }, [COLUMNS, ROWS, n]) };
  }
  destroy(): void { this.texture?.destroy(); }
}
