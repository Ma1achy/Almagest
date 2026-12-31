import { NO_PAGE, normalOf, slopeAt, type GroundPicture } from './picture.dev';
import { dot } from '../../../../core/math/vec';
import { findSeams, LIGHT_STEP, type Seams } from './seams.dev';

export interface LitGroundPicture extends GroundPicture {
  readonly facet?: Int32Array;
  readonly light: Float32Array;
  readonly sunHidden: Uint8Array;
  readonly facesSun?: Float32Array;
  readonly shadedBy?: Int32Array;
  readonly open?: Float32Array;
  readonly returned?: Float32Array;
}
export type DotKind = 'shadow of the ground' | 'shadow of stones or grain' | 'turned from the sun' | 'light missing';
export interface DarkDot { readonly pixel: number; readonly kind: DotKind; readonly share: number; readonly widePx: number; readonly beside: readonly [number, number] }
export interface WrongLight { readonly pixel: number; readonly kind: 'not a number' | 'below nothing' }
export interface LightFaults { readonly dots: readonly DarkDot[]; readonly wrong: readonly WrongLight[]; readonly shade: Seams; readonly lit: Seams }

// source: ESTIMATE, less than half the light of both sides is told at a glance and is more than the grain of one soil
const DARK_SHARE = .5;
const WIDEST_PX = 2;
const LEAST_FACING = .05;
const WAYS = [[1, 0], [0, 1], [1, 1], [1, -1]] as const;

export function findLightFaults(picture: LitGroundPicture): LightFaults {
  const { widthPx, heightPx, page, light, sunHidden, facesSun, awayM } = picture, dots = new Map<number, DarkDot>(), wrong: WrongLight[] = [];
  for (let n = 0; n < page.length; n++) if (page[n] !== NO_PAGE) {
    if (!Number.isFinite(light[n]!)) wrong.push({ pixel: n, kind: 'not a number' });
    else if (light[n]! < 0) wrong.push({ pixel: n, kind: 'below nothing' });
  }
  for (let y = 0; y < heightPx; y++) for (let x = 0; x < widthPx; x++) {
    const a = y * widthPx + x;
    if (page[a] === NO_PAGE || sunHidden[a]) continue;
    for (const [dx, dy] of WAYS) for (let wide = 1; wide <= WIDEST_PX; wide++) {
      const u = x + (wide + 1) * dx, v = y + (wide + 1) * dy, b = v * widthPx + u;
      if (u < 0 || v < 0 || u >= widthPx || v >= heightPx || page[b] === NO_PAGE || sunHidden[b]) continue;
      const most = DARK_SHARE * Math.min(light[a]!, light[b]!), over = slopeAt(picture, a, b);
      // source: OURS, within some eight pixels of one slope both sides belong to one piece of land
      if (over.facing < LEAST_FACING || Math.abs(over.awayM - awayM[b]!) > 8 * over.pixelM) continue;
      const between = Array.from({ length: wide }, (_, k) => a + (k + 1) * (dy * widthPx + dx));
      if (between.some(p => page[p] === NO_PAGE || !(light[p]! < most))) continue;
      for (const pixel of between) if (!(dots.get(pixel)?.widePx! <= wide)) {
        const kind = !sunHidden[pixel] ? 'light missing' : facesSun && facesSun[pixel]! <= 0 ? 'turned from the sun' : sunHidden[pixel]! & 1 ? 'shadow of the ground' : 'shadow of stones or grain';
        dots.set(pixel, { pixel, kind, share: 2 * light[pixel]! / (light[a]! + light[b]!), widePx: wide, beside: [a, b] });
      }
    }
  }
  // source: OURS, a border of shadow is an edge of its own, so the ground in shade and the ground in the sun are each held against themselves
  const only = (hidden: number) => ({ ...picture, page: page.map((p, n) => !!sunHidden[n] === !!hidden && Number.isFinite(light[n]!) ? p : NO_PAGE) });
  const channel = { name: 'light', unit: 'share of the mean', values: light, shareOfMean: true as const, leastStep: LIGHT_STEP };
  const lightOf = (seams: Seams): Seams => ({ steps: { light: seams.steps.light! }, found: seams.found.filter(({ of }) => of === 'light') });
  return { dots: [...dots.values()], wrong, shade: lightOf(findSeams(only(1), [channel])), lit: lightOf(findSeams(only(0), [channel])) };
}

export function facing(picture: GroundPicture, sun: readonly [number, number, number]) {
  return Float32Array.from(picture.page, (p, n) => p === NO_PAGE ? 0 : dot(normalOf(picture, n), sun));
}
