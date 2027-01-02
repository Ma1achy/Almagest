import { add, dot, scale, type Vector3 } from '../../../../core/math/vec';
import { PRIM_KIND } from '../../picture/pack';
import { SLOT_TEXELS, TILE_TEXELS, tileView, type SkyTile } from './faces';

// source: compose.wgsl PictureView, in numbers from the start of a row
export const VIEW_FLOATS = 24;
const AT = { origin: 0, pixelX: 3, pixelY: 7, right: 8, focalPx: 11, down: 12, back: 16, shift: 19 } as const;
// source: compose.wgsl, a list of the picture is as wide as one of its groups, so that a tile can be made in small pieces
export const LIST_PX = 8, LISTS_ACROSS = Math.ceil(SLOT_TEXELS / LIST_PX), LISTS = LISTS_ACROSS * LISTS_ACROSS;
const HEAD_WORDS = 4, TEXELS = SLOT_TEXELS * SLOT_TEXELS, LEAST_SLOT_WORDS = 8;

const three = (rows: Float32Array, at: number): Vector3 => [rows[at]!, rows[at + 1]!, rows[at + 2]!];

// source: OURS, each space of the picture is turned as the camera sees it; a tile's axes go from the sky's space through the camera's into every other
export function tileViews(views: Float32Array, sky: number, tile: SkyTile): Float32Array<ArrayBuffer> {
  const out = new Float32Array(views), { right, down, forward, focalPx } = tileView(tile), own = VIEW_FLOATS * sky;
  const axes = [AT.right, AT.down, AT.back].map(at => three(views, own + at));
  for (let first = 0; first + VIEW_FLOATS <= out.length; first += VIEW_FLOATS) {
    const to = [AT.right, AT.down, AT.back].map(at => three(views, first + at));
    const turned = (way: Vector3): Vector3 => first === own ? way : add(add(scale(to[0]!, dot(way, axes[0]!)), scale(to[1]!, dot(way, axes[1]!))), scale(to[2]!, dot(way, axes[2]!)));
    const shift = views[first + AT.shift]!;
    out.set(add(three(views, first + AT.origin), scale(to[2]!, shift)), first + AT.origin);
    out[first + AT.shift] = 0;
    out[first + AT.pixelX] = 2 / SLOT_TEXELS;
    out[first + AT.pixelY] = -2 / SLOT_TEXELS;
    out[first + AT.focalPx] = focalPx;
    out.set(turned(right), first + AT.right);
    out.set(turned(down), first + AT.down);
    out.set(turned(scale(forward, -1)), first + AT.back);
  }
  return out;
}

export interface TileList { readonly words: Uint32Array<ArrayBuffer>; readonly pxInfoOffset: number; readonly ptSlotsOffset: number }
export function tileList(volumes: readonly number[]): TileList {
  const entriesAt = HEAD_WORDS * LISTS, pxInfoOffset = entriesAt + volumes.length, ptSlotsOffset = pxInfoOffset + TEXELS, words = new Uint32Array(ptSlotsOffset + LEAST_SLOT_WORDS);
  for (let i = 0; i < LISTS; i++) words.set([i % LISTS_ACROSS * LIST_PX | Math.floor(i / LISTS_ACROSS) * LIST_PX << 16, entriesAt, 0, volumes.length], HEAD_WORDS * i);
  words.set(volumes.map(row => ((PRIM_KIND.customVolume & 15) << 28 | row & 0x0fffffff) >>> 0), entriesAt);
  return { words, pxInfoOffset, ptSlotsOffset };
}

export const tileFrame = (tile: SkyTile, { pxInfoOffset, ptSlotsOffset }: TileList) => ({
  width: SLOT_TEXELS, height: SLOT_TEXELS, tilePx: LIST_PX, lampCount: 0, hasSurfaceHits: false, hasOpaque: false,
  focalPx: TILE_TEXELS / 2 * 2 ** tile.level, farRadianceWm2Sr: [0, 0, 0] as const, pxInfoOffset, ptSlotsOffset, customFirst: 0, customCount: 0,
});
export const READ_DUST = 5;
