import { NO_PAGE, slopeAt, type GroundPicture } from './picture.dev';

export type CrackKind = 'sky' | 'behind' | 'before';
export interface Crack {
  readonly kind: CrackKind;
  readonly pixel: number;
  readonly widePx: number;
  readonly gapM: number;
  readonly beside: readonly [number, number];
}
export type GroundSays = (pixel: number, kind: CrackKind) => boolean;
export interface Cracks { readonly found: readonly Crack[]; readonly judged: number; readonly aslant: number; readonly crests: number }

// source: OURS, a gap of a texel or less is one or two pixels wide, for a texel is drawn 1.2 to 2.4 pixels wide (engine/run/level/texels.ts)
const WIDEST_PX = 2;
// source: ESTIMATE, a slope that shows under a twentieth of its breadth moves by more than its pixel from ray to ray
const LEAST_FACING = .05;
// source: ESTIMATE, ground bends within a pixel or two by less than the length of two pixels along the ray; a gap opens onto ground much farther off
const AGREES_PX = 2, APART_PX = 6;
const WAYS = [[1, 0], [0, 1], [1, 1], [1, -1]] as const;

export function findCracks(picture: GroundPicture, says: GroundSays): Cracks {
  const { widthPx, heightPx, page, awayM } = picture, best = new Map<number, Crack>();
  let judged = 0, aslant = 0;
  for (let y = 0; y < heightPx; y++) for (let x = 0; x < widthPx; x++) {
    const a = y * widthPx + x;
    if (page[a] === NO_PAGE) continue;
    for (const [dx, dy] of WAYS) for (let wide = 1; wide <= WIDEST_PX; wide++) {
      const u = x + (wide + 1) * dx, v = y + (wide + 1) * dy;
      if (u < 0 || v < 0 || u >= widthPx || v >= heightPx) continue;
      const b = v * widthPx + u;
      if (page[b] === NO_PAGE) continue;
      const from = slopeAt(picture, a, b), back = slopeAt(picture, b, a);
      if (Math.min(from.facing, back.facing) < LEAST_FACING) { aslant++; continue; }
      judged++;
      if (Math.abs(from.awayM - awayM[b]!) > AGREES_PX * (wide + 1) * from.pixelM || Math.abs(back.awayM - awayM[a]!) > AGREES_PX * (wide + 1) * back.pixelM) continue;
      const between = Array.from({ length: wide }, (_, k) => a + (k + 1) * (dy * widthPx + dx)).map(pixel => {
        if (page[pixel] === NO_PAGE) return { pixel, kind: 'sky' as const, gapM: Infinity };
        const { awayM: slopeM, pixelM } = slopeAt(picture, a, pixel), offM = awayM[pixel]! - slopeM;
        return Math.abs(offM) <= APART_PX * pixelM ? undefined : { pixel, kind: offM > 0 ? 'behind' as const : 'before' as const, gapM: Math.abs(offM) };
      });
      if (between.includes(undefined)) continue;
      for (const odd of between) if (odd && !(best.get(odd.pixel)?.widePx! <= wide)) best.set(odd.pixel, { ...odd, widePx: wide, beside: [a, b] });
    }
  }
  const seen = [...best.values()], found = seen.filter(({ pixel, kind }) => says(pixel, kind));
  return { found, judged, aslant, crests: seen.length - found.length };
}
