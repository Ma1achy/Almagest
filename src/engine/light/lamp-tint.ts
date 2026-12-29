/** The small colour pictures of the lamps that have a view: what the things in their light send back (tint.wgsl). A layer is drawn anew when the lamp's depth picture was, or when more kinds have their shader. */
import { LAMP_BACK_BYTES, LAMP_VIEWS } from './lamp-view';
import { SQUARES, TEXELS } from './view';

/** Texels a side: a quarter of the depth picture's, so that the same places in it are the same places here. */
export const TINT_TEXELS = TEXELS / 4;
export const TINT_FORMAT = 'rgba8unorm';

export class LampTint {
  readonly colour: GPUTexture; readonly depth: GPUTexture;
  /** Where the lamps' light lands, as the shader writes it (lamp-lands.wgsl); it goes to the end of the sun view's uniform. */
  readonly backs: GPUBuffer;
  private readonly drawn: string[] = [];
  constructor(device: GPUDevice) {
    const size = TINT_TEXELS;
    this.colour = device.createTexture({ label: 'lamps, colours', format: TINT_FORMAT, size: [size, size, LAMP_VIEWS], usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    this.depth = device.createTexture({ label: 'lamps, colours, depth', format: 'depth32float', size: [size, size], usage: GPUTextureUsage.RENDER_ATTACHMENT });
    this.backs = device.createBuffer({ label: 'light of lamps, landed', size: LAMP_BACK_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  }
  /** Which lamps' pictures are not as these keys say; they count as drawn from now on. */
  stale(keys: readonly string[]): number[] { return keys.flatMap((k, i) => k === this.drawn[i] ? [] : (this.drawn[i] = k, [i])); }
  forget(): void { this.drawn.length = 0; }
  /** A part of a layer of the depth pictures, on this one. */
  static part(p: { x: number; y: number; size: number }): { x: number; y: number; size: number; box: [number, number, number, number] } {
    const k = TINT_TEXELS / TEXELS, x = p.x * k, y = p.y * k, size = p.size * k, a = Math.floor(x), b = Math.floor(y);
    return { x, y, size, box: [a, b, Math.min(TINT_TEXELS, Math.ceil(x + size)) - a, Math.min(TINT_TEXELS, Math.ceil(y + size)) - b] };
  }
  destroy(): void { this.colour.destroy(); this.depth.destroy(); this.backs.destroy(); }
}
/** Layer of the depth array that a lamp has. */
export const layerOf = (lamp: number): number => SQUARES.length + lamp;
