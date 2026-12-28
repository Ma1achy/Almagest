import { STIR_N, stirFlowSteps, stirTileSteps } from '../../../makers/galaxy/physics/nebular/stir';
import { f32ToF16Bits } from '../../../makers/galaxy/types';
import { atOnce, inSlices } from '../../../makers/galaxy/slices';
import { recordBuild } from '../../../core/build';
import { hasWorkers, work } from '../../jobs/index';

// source: turbulence.ts (Alfven Mach 1.5 -> 1.33)
export const STIR_STRETCH = 1.33;
export const STIR_TEXELS = STIR_N + 1;
/** The tile, and beside it where its flow carries a point (hii_stir). */
export const STIR_TILES = 2;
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
  if (stir) return Promise.resolve(stir);
  const next = hasWorkers() ? work().request<Stir>(stirring, 'tile', STIR_STRETCH, 'screen') : inSlices(stirSteps());
  return making = next.then(s => stir = s).finally(() => { making = undefined; });
}
export function stirNow(): Float32Array { return (stir ??= atOnce(stirSteps())).tile; }

export const heldStir = () => stir;
