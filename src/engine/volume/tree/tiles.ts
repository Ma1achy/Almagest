/**
 * Small 3d tiles in one rgba16float texture, so that the march spends one of its textures on them (docs/modules.md, "Texture
 * budget"; vt-traverse.wgsl t_tiles). In front the stirring of ionised gas, two tiles side by side; NEBULAE_AT rows on the maps
 * of planetary nebulae (pn-gpu.ts); SUM_AT slices on the stored sum of regions (hii-sum.ts). Each asks for room when a scene needs it.
 */
import { STIR_N, stirFlowSteps, stirTileSteps } from '../../../makers/galaxy/physics/nebular/stir';
import { f32ToF16Bits } from '../../../makers/galaxy/types';
import { atOnce, inSlices } from '../../../makers/galaxy/slices';
import { recordBuild } from '../../../core/build';
import { hasWorkers, work } from '../../jobs/index';
import { retire } from '../../gpu/memory/retired';

/** The field's own Alfven Mach number (turbulence.ts, 1.33 at 1.5) sets how far eddies are drawn out. */
export const STIR_STRETCH = 1.33;
/** One texel more than the tile each way, a copy of the first, so that a clamping sampler reads it as periodic. */
const STIR_TEXELS = STIR_N + 1;
/** The tile, and beside it where its flow carries a point (hii_stir). */
const STIR_TILES = 2;
export const NEBULAE_AT = STIR_TEXELS, SUM_AT = STIR_TEXELS;
export interface Stir { tile: Float32Array; texels: Uint16Array<ArrayBuffer> }
export function* stirSteps(): Generator<void, Stir> {
  const tile = yield* stirTileSteps(STIR_STRETCH), n = STIR_TEXELS, out = new Uint16Array(4 * n ** 3 * STIR_TILES), flow = yield* stirFlowSteps(tile);
  for (let i = 0; i < n ** 3; i++) {
    if (!(i & 16383)) yield;
    const o = i % n % STIR_N + STIR_N * (Math.floor(i / n) % n % STIR_N + STIR_N * (Math.floor(i / n / n) % STIR_N));
    const to = i % n + n * STIR_TILES * Math.floor(i / n);
    for (let c = 0; c < 4; c++) out[4 * to + c] = f32ToF16Bits(tile[4 * o + c]!);
    for (let c = 0; c < 3; c++) out[4 * (to + n) + c] = f32ToF16Bits(flow[3 * o + c]!);
  }
  return { tile, texels: out };
}
// source: the 0.5 s measured for stirSteps at stirReady.
export const stirring = { id: 'stir', jobs: { tile: {
  estimateMs: 500, keep: recordBuild(), run: () => atOnce(stirSteps()),
} } };

let stir: Stir | undefined, making: Promise<Stir> | undefined;
export function stirReady() {
  if (making) return making;
  const next = hasWorkers() ? work().request<Stir>(stirring, 'tile', STIR_STRETCH, 'screen') : inSlices(stirSteps());
  return making = next.then(s => stir = s, error => { making = undefined; throw error; });
}
/** Its tile, for what is worked out here once a scene stands. */
export function stirNow(): Float32Array { return (stir ??= atOnce(stirSteps())).tile; }

type Size = readonly [number, number, number];
export class VtTiles {
  texture: GPUTexture;
  /** Goes up with every new texture: bind groups hold the old one. */
  version = 0;
  private size: Size = [STIR_TEXELS * STIR_TILES, STIR_TEXELS, STIR_TEXELS];
  /** The stirring is in the texture. */
  readonly ready: Promise<void>;
  private gone = false;
  constructor(private device: GPUDevice) {
    this.texture = this.make();
    this.ready = stir ? Promise.resolve() : stirReady().then(() => { if (!this.gone) this.write(); });
  }
  /** Makes the texture at least this large. A larger one is new, with what the old one held. Not while a frame is being recorded that writes to it. */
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
    if (stir && fill) this.write(t);
    return t;
  }
  private write(texture = this.texture) {
    const n = STIR_TEXELS;
    this.device.queue.writeTexture({ texture }, stir!.texels, { bytesPerRow: 8 * n * STIR_TILES, rowsPerImage: n }, [n * STIR_TILES, n, n]);
  }
  destroy() { this.gone = true; this.texture.destroy(); }
}
