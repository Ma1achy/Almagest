import type { PaintedGround } from '../ground/painted.dev';
import { ORIGINS, SEEN_WORDS, type WatchedLight } from './watch.gpu';

export type LightPaint = 'light-age' | 'light-origin';
export interface PixelLight { readonly origin: typeof ORIGINS[number]; readonly ageS: number; readonly older: boolean; readonly before: number; readonly now: number }

export function lightAt({ widthPx, seen, atMs }: WatchedLight, x: number, y: number, nowMs: number): PixelLight {
  const at = SEEN_WORDS * (y * widthPx + x), floats = new Float32Array(seen.buffer, seen.byteOffset, seen.length), turn = seen[at + 1]!;
  return { origin: ORIGINS[seen[at + 2]!]!, ageS: (nowMs - atMs[turn]!) / 1000, older: turn === 0, before: floats[at + 3]!, now: floats[at + 4]! };
}

export function paintLight(watched: WatchedLight, what: LightPaint, nowMs: number): PaintedGround {
  const { widthPx, heightPx } = watched, pixels = new Float32Array(4 * widthPx * heightPx);
  for (let y = 0, n = 0; y < heightPx; y++) for (let x = 0; x < widthPx; x++, n++) {
    const { origin, ageS } = lightAt(watched, x, y, nowMs);
    pixels.set([-1, 0, 0, what === 'light-age' ? ageS : ORIGINS.indexOf(origin)], 4 * n);
  }
  return { widthPx, heightPx, pixels };
}

export function lightAges(watched: WatchedLight, nowMs: number) {
  const origins: Record<string, number> = {}, turns = new Map<number, number>(), { seen } = watched;
  for (let at = 0; at < seen.length; at += SEEN_WORDS) {
    const origin = ORIGINS[seen[at + 2]!]!, turn = seen[at + 1]!;
    origins[origin] = (origins[origin] ?? 0) + 1;
    turns.set(turn, (turns.get(turn) ?? 0) + 1);
  }
  const ages = [...turns].sort(([a], [b]) => b - a).map(([turn, pixels]) => ({ ageS: (nowMs - watched.atMs[turn]!) / 1000, older: turn === 0, pixels }));
  return { origins, ages };
}
