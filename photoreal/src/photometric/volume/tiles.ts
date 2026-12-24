/**
 * Small 3d tiles in one rgba16float texture, so that the march spends one of its textures on them (docs/modules.md, "Texture
 * budget"; vt-traverse.wgsl t_tiles). In front the stirring of ionised gas, two tiles side by side; NEBULAE_AT rows on the maps
 * of planetary nebulae (pn-gpu.ts); SUM_AT slices on the stored sum of regions (hii-sum.ts). Each asks for room when a scene needs it.
 */
import { STIR_N, stirFlow, stirTile } from '../physics/nebular/stir';
import { f32ToF16Bits } from '../types';

/** The field's own Alfven Mach number (turbulence.ts, 1.33 at 1.5) sets how far eddies are drawn out. */
export const STIR_STRETCH = 1.33;
let stirTexels: Uint16Array<ArrayBuffer> | undefined;
/** One texel more than the tile each way, a copy of the first, so that a clamping sampler reads it as periodic. */
const STIR_TEXELS = STIR_N + 1;
/** The tile, and beside it where its flow carries a point (hii_stir). */
const STIR_TILES = 2;
export const NEBULAE_AT = STIR_TEXELS, SUM_AT = STIR_TEXELS;
function stirHalf() {
  if (stirTexels) return stirTexels;
  const tile = stirTile(STIR_STRETCH), n = STIR_TEXELS, out = new Uint16Array(4 * n ** 3 * STIR_TILES), flow = stirFlow(tile);
  for (let i = 0; i < n ** 3; i++) {
    const o = i % n % STIR_N + STIR_N * (Math.floor(i / n) % n % STIR_N + STIR_N * (Math.floor(i / n / n) % STIR_N));
    const to = i % n + n * STIR_TILES * Math.floor(i / n);
    for (let c = 0; c < 4; c++) out[4 * to + c] = f32ToF16Bits(tile[4 * o + c]!);
    for (let c = 0; c < 3; c++) out[4 * (to + n) + c] = f32ToF16Bits(flow[3 * o + c]!);
  }
  return stirTexels = out;
}

type Size = readonly [number, number, number];
export class VtTiles {
  texture: GPUTexture;
  /** Goes up with every new texture: bind groups hold the old one. */
  version = 0;
  private size: Size = [STIR_TEXELS * STIR_TILES, STIR_TEXELS, STIR_TEXELS];
  constructor(private device: GPUDevice) { this.texture = this.make(); }
  /** Makes the texture at least this large. A larger one is new: whatever else it held must be written again. */
  room(size: Size) {
    if (size.every((x, i) => x <= this.size[i]!)) return;
    this.size = [Math.max(size[0], this.size[0]), Math.max(size[1], this.size[1]), Math.max(size[2], this.size[2])];
    this.texture.destroy();
    this.texture = this.make();
    this.version++;
  }
  private make() {
    const n = STIR_TEXELS, t = this.device.createTexture({ label: 'small 3d tiles', size: [...this.size], dimension: '3d', format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.device.queue.writeTexture({ texture: t }, stirHalf(), { bytesPerRow: 8 * n * STIR_TILES, rowsPerImage: n }, [n * STIR_TILES, n, n]);
    return t;
  }
  destroy() { this.texture.destroy(); }
}
