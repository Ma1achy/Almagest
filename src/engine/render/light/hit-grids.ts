import type { LightScene, SurfaceHitGrid } from '../picture/contract';

const f32Word = new Float32Array(1);
const u32Word = new Uint32Array(f32Word.buffer);
function u32Bits(value: number): number {
  u32Word[0] = value >>> 0;
  return f32Word[0]!;
}

export function mergeHitGrid(
  scene: LightScene,
  grid: SurfaceHitGrid,
  slotAddresses?: readonly string[],
): void {
  const { width, height, data } = grid;
  const remapSlot = (rawFloat: number): number => {
    if (!slotAddresses) return rawFloat;
    f32Word[0] = rawFloat;
    const slot = u32Word[0]!;
    if (slot === 0 || slot > slotAddresses.length) return rawFloat;
    return u32Bits(scene.emitterId(slotAddresses[slot - 1]!));
  };
  if (!scene.surfaceHits || scene.surfaceHits.width !== width || scene.surfaceHits.height !== height) {
    const out = new Float32Array(data);
    if (slotAddresses) {
      const pixels = width * height;
      for (let i = 0; i < pixels; i++) {
        const o = i * 16;
        if (out[o]! > 0 && out[o]! < 1e37) out[o + 3] = remapSlot(out[o + 3]!);
      }
    }
    scene.surfaceHits = { width, height, data: out };
    return;
  }
  const merged = new Float32Array(scene.surfaceHits.data);
  const pixels = width * height;
  for (let i = 0; i < pixels; i++) {
    const o = i * 16;
    const dist = data[o]!;
    if (!(dist > 0 && dist < 1e37)) continue;
    const prevDist = merged[o]!;
    const prevValid = prevDist > 0 && prevDist < 1e37;
    if (!prevValid || dist < prevDist) {
      if (prevValid && (data[o + 12]! > 0 || data[o + 13]! > 0 || data[o + 14]! > 0)) {
        for (let c = 0; c < 3; c++) {
          const t = data[o + 12 + c]!;
          merged[o + 4 + c] = data[o + 4 + c]! + t * (merged[o + 4 + c]! + merged[o + 8 + c]!);
          merged[o + 8 + c] = 0;
          merged[o + 12 + c] = t * merged[o + 12 + c]!;
        }
        merged[o] = dist;
        merged[o + 3] = remapSlot(data[o + 3]!);
      } else {
        for (let k = 0; k < 16; k++) merged[o + k] = data[o + k]!;
        merged[o + 3] = remapSlot(data[o + 3]!);
      }
    } else if (merged[o + 12]! > 0 || merged[o + 13]! > 0 || merged[o + 14]! > 0) {
      for (let c = 0; c < 3; c++) {
        const t = merged[o + 12 + c]!;
        merged[o + 4 + c] = merged[o + 4 + c]! + t * data[o + 4 + c]!;
        merged[o + 12 + c] = t * data[o + 12 + c]!;
      }
    }
  }
  scene.surfaceHits = { width, height, data: merged };
}

export interface GridSight { readonly width: number; readonly height: number; readonly focalPx: number; readonly ways: readonly number[]; readonly distancesM: readonly number[] }

// source: OURS, less than a quarter of a pixel and a tenth of a per mille nearer is the same picture, in whatever frame the eye stands
const MOVED_PX = .25, MOVED_SHARE = 1e-4;
export function sameSight(a: GridSight, b: GridSight): boolean {
  return a.width === b.width && a.height === b.height && a.focalPx === b.focalPx && a.ways.length === b.ways.length && a.distancesM.length === b.distancesM.length
    && a.ways.every((way, i) => Math.abs(way - b.ways[i]!) * a.focalPx < MOVED_PX)
    && a.distancesM.every((distanceM, i) => Math.abs(distanceM - b.distancesM[i]!) < MOVED_SHARE * distanceM);
}
