import { onSite, type KindScene } from '../../engine/scene';
import type { V3 } from '../../core/matter-types';
import { PIECE, aboutPlace, piecesIn, type Maker } from '../../makers/ground/core';
import { lumpOf, patch, type Lump, type Patch } from './index';

/** The maker's own pieces of one class in a square round the middle of its place, on level ground. */
function square(n: number, maker: Maker, l: number, wide: number) {
  const w = piecesIn(maker, l, [-wide / 2, -wide / 2, wide / 2, wide / 2]), f = new Float32Array(w.buffer), a = aboutPlace(maker), sizes = new Map<number, Lump[]>();
  for (let o = 0; o < w.length; o += PIECE) { const size = Math.floor(w[o + 13]! % 48 / 12); sizes.set(size, [...sizes.get(size) ?? [], lumpOf(maker, w, f, o, [f[o]!, f[o + 1]!, f[o + 2]!] as V3)]); }
  return [...sizes].map(([size, all], i) => patch(n + i, onSite(n + i, [0, 0, 0], 0).place, { maker, size, shape: -1, widthM: 8 * 0.5 ** l, seenM: 3600 * 0.5 ** l, dust: [...a.dustSent, a.dust] }, [all])!);
}
/** Asked when a scene is opened, once: on a page the maker may not be there yet when the list is read (makers/ground/core.ts groundSoon). */
const once = <T>(make: () => T): (() => T) => { let made: { it: T } | undefined; return () => (made ??= { it: make() }).it; };
const mars = once(() => [...square(0, 'mars', 3, 30), ...square(4, 'mars', 4, 16)]), moon = once(() => [...square(0, 'moon', 3, 30), ...square(4, 'moon', 4, 16)]);
export const scenes: readonly KindScene<Patch, Lump>[] = [
  // The camera and the sun of the old picture. In the engine the place itself is wanted for it (tools/kinds/site.ts, `site`).
  { name: 'mars', get items() { return mars(); }, eye: [0, 0, 1.7], to: [-2.5, 12, 0.15], fovDeg: 40, sun: { heightDeg: 31, azimuthDeg: 205 }, like: ['ground-close-images/views/mars'] },
  { name: 'moon', get items() { return moon(); }, eye: [0, 0, 1.65], to: [3, 14, 0.4], fovDeg: 40, sun: { heightDeg: 17, azimuthDeg: 332 }, like: ['ground-close-images/views/moon'] },
];
